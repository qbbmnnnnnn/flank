import { invoke } from "@tauri-apps/api/core";

type Bounds = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
type Region = Bounds & { ellipse: boolean };

/** Paper plus a 2px guard so the anti-aliased edge and border stay clickable. */
const EDGE_GUARD = 2;
/**
 * Logical height excluded from the top of the panel window during animations.
 * The paper is vertically centred (`y >= 65px`), so this blank strip never clips
 * UI content while making it impossible for Win32 `WM_NCACTIVATE` / `WM_NCPAINT`
 * to flash a native caption bar during focus or region transitions.
 */
export const TOP_CHROME_GUARD = 32;

/**
 * Intersect the paper's axis-aligned bounds with the viewport. During
 * entrance the paper is partly off-screen; the region only needs its visible
 * part, and Windows clips negative coordinates anyway.
 */
export function panelRegion(paper: Bounds, viewport: Bounds, scale: number): Region | null {
  // Apply the guard first so the viewport clips it; it never leaks outside.
  const visible = {
    left: Math.max(Math.floor((paper.left - EDGE_GUARD) * scale), Math.floor(viewport.left * scale)),
    top: Math.max(Math.floor((paper.top - EDGE_GUARD) * scale), Math.floor(viewport.top * scale)),
    right: Math.min(Math.ceil((paper.right + EDGE_GUARD) * scale), Math.ceil(viewport.right * scale)),
    bottom: Math.min(Math.ceil((paper.bottom + EDGE_GUARD) * scale), Math.ceil(viewport.bottom * scale)),
  };
  // Fully off-screen while entering or leaving: Win32 rejects inverted rects.
  if (visible.left >= visible.right || visible.top >= visible.bottom) return null;
  return { ...visible, ellipse: false };
}

/**
 * Whole drawable viewport in physical pixels (excluding the top 32px caption
 * guard strip). Used while the paper is animating so its full path stays
 * unclipped at every Windows DPI scale factor.
 */
export function fullWindowRegion(scale = window.devicePixelRatio): Region {
  const right = Math.ceil(window.innerWidth * scale);
  const bottom = Math.ceil(window.innerHeight * scale);
  const top = Math.min(Math.round(TOP_CHROME_GUARD * scale), Math.max(0, bottom - 1));
  return { left: 0, top, right, bottom, ellipse: false };
}

function measureRegions(root: HTMLElement): Region[] {
  const paper = root.querySelector<HTMLElement>(".note-panel");
  if (!paper) return [];
  const style = getComputedStyle(paper);
  // Fade-in keeps the paper interactive; only a fully hidden element releases its area.
  if (style.visibility === "hidden" || style.opacity === "0" || style.display === "none") return [];
  const viewport = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const region = panelRegion(paper.getBoundingClientRect(), viewport, window.devicePixelRatio);
  return region ? [region] : [];
}

export interface PanelHitRegionController {
  /** Hold the full-window animation region until the returned callback is called. */
  hold(): () => void;
  /** Widen to the whole window while a GSAP tween runs; tighten once it settles. */
  run<T>(animation: Promise<T> | T): Promise<T>;
  dispose(): void;
}

/**
 * Mirrors `observeDockHitRegion`: push the paper's live bounds to the native
 * window region while the panel is at rest.
 *
 * The region is NOT chased frame by frame. A GSAP tween mutates the paper's
 * inline transform every frame, but each `invoke` round trip takes tens of
 * milliseconds, so per-frame updates lag behind the card and clip it mid-flight.
 * Instead `run()` / `hold()` widen the region to the whole window (in physical
 * pixels, below `TOP_CHROME_GUARD`) for the animation's duration and the
 * observer tightens it once the paper settles.
 */
function watchDevicePixelRatio(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  let media: MediaQueryList | null = null;
  let disposed = false;
  const handle = () => {
    if (disposed) return;
    arm();
    onChange();
  };
  const arm = () => {
    media?.removeEventListener?.("change", handle);
    media = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    media?.addEventListener?.("change", handle);
  };
  arm();
  return () => {
    disposed = true;
    media?.removeEventListener?.("change", handle);
    media = null;
  };
}

export function observePanelHitRegion(root: HTMLElement): PanelHitRegionController {
  let busy = false;
  let dirty = false;
  let stopped = false;
  let animating = 0;
  let applied = "";

  function schedule() {
    dirty = true;
    if (!busy && !stopped) void sync();
  }

  async function sync() {
    if (busy) return;
    busy = true;
    try {
      for (;;) {
        dirty = false;
        const regions = animating > 0 ? [fullWindowRegion()] : measureRegions(root);
        // A closed or fully faded panel must not collapse its window to nothing:
        // an occluded WebView can throttle the exit animation. Keep the previous
        // region until the native window is hidden by `hide_dock_panel`.
        if (!regions.length) return;
        const key = JSON.stringify(regions);
        if (key === applied) return;
        await invoke("set_dock_panel_hit_region", { regions });
        applied = key;
        if (!dirty) return;
      }
    } catch (error) {
      console.error("Unable to update Windows Dock panel hit region", error);
    } finally {
      busy = false;
      if (dirty && !stopped) void sync();
    }
  }

  function hold() {
    let active = true;
    animating += 1;
    schedule();
    return () => {
      if (!active) return;
      active = false;
      animating = Math.max(0, animating - 1);
      schedule();
    };
  }

  async function run<T>(animation: Promise<T> | T): Promise<T> {
    const release = hold();
    try {
      return await animation;
    } finally {
      release();
    }
  }

  const mutations = new MutationObserver(schedule);
  mutations.observe(root, { attributes: true, attributeFilter: ["style", "class"], childList: true, subtree: true });
  const sizes = new ResizeObserver(schedule);
  sizes.observe(root);
  const stopDpr = watchDevicePixelRatio(schedule);
  window.addEventListener("resize", schedule);
  schedule();
  return {
    hold,
    run,
    dispose() {
      stopped = true;
      mutations.disconnect();
      sizes.disconnect();
      stopDpr();
      window.removeEventListener("resize", schedule);
    },
  };
}
