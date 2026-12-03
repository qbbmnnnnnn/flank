import { invoke } from "@tauri-apps/api/core";

import { MAX_PEEK } from "./layout";

type Bounds = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
type Region = Bounds & { ellipse: boolean };

/** Room for the cards' static tilt (±1.8°) and anti-aliased rounded corners. */
const TILT_GUARD = 4;
/** Extra scale (`1 + 0.14`) applied around the outer card edge by `flushRailMove`. */
const HOVER_SCALE_EXTRA = 0.14;
/** Outlasts GSAP `quickTo` (340ms) so retracting cards are never clipped mid-flight. */
const RETRACT_HOLD_MS = 380;
/** Rail width (px) that the card travel in `layout.ts` is expressed for. */
const BASE_RAIL_WIDTH = 104;

function physicalRegion(rect: Bounds, scale: number, ellipse: boolean): Region {
  return {
    left: Math.floor(rect.left * scale),
    top: Math.floor(rect.top * scale),
    right: Math.ceil(rect.right * scale),
    bottom: Math.ceil(rect.bottom * scale),
    ellipse,
  };
}

export function visibleNoteRegion(note: Bounds, list: Bounds, scale: number): Region | null {
  const visible = {
    left: Math.max(note.left, list.left, 0),
    top: Math.max(note.top, list.top, 0),
    right: Math.min(note.right, list.right, window.innerWidth),
    bottom: Math.min(note.bottom, list.bottom, window.innerHeight),
  };
  if (visible.left >= visible.right || visible.top >= visible.bottom) return null;
  return physicalRegion(visible, scale, false);
}

/**
 * Compute a card's layout bounds in viewport CSS pixels, expanded when the card
 * is interactive (or still sliding back to rest) to cover its full inward travel,
 * `1.14x` outer-origin scale, and static tilt.
 */
export function noteCardBounds(
  base: Pick<Bounds, "left" | "top">,
  card: { offsetLeft: number; offsetTop: number; offsetWidth: number; offsetHeight: number },
  towardLeft: boolean,
  cardScale: number,
  expanded: boolean,
): Bounds {
  const reachX = expanded ? Math.ceil(MAX_PEEK * cardScale + card.offsetWidth * HOVER_SCALE_EXTRA) : 0;
  const reachY = expanded ? Math.ceil(card.offsetHeight * (HOVER_SCALE_EXTRA / 2)) : 0;
  return {
    left: base.left + card.offsetLeft - TILT_GUARD - (towardLeft ? reachX : 0),
    top: base.top + card.offsetTop - TILT_GUARD - reachY,
    right: base.left + card.offsetLeft + card.offsetWidth + TILT_GUARD + (towardLeft ? 0 : reachX),
    bottom: base.top + card.offsetTop + card.offsetHeight + TILT_GUARD + reachY,
  };
}

/** The rail's size setting as the multiplier the card metrics are scaled by. */
function railScale(root: HTMLElement) {
  const rail = Number.parseFloat(getComputedStyle(root).getPropertyValue("--rail"));
  return Number.isFinite(rail) && rail > 0 ? rail / BASE_RAIL_WIDTH : 1;
}

/** Re-arm a `resolution` media query on every DPI change so physical hit regions
 *  update even when CSS box dimensions stay identical (e.g. 40x40 collapsed icon). */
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

export interface DockHitRegionController {
  /** Re-measure now, e.g. once an entrance animation the observer ignores has finished. */
  refresh(): void;
  /** Hold a full-window region until the returned callback is invoked (e.g. rail entrance/expand). */
  hold(): () => void;
  /** Hold a full-window region while a control timeline slides buttons into/out of place. */
  setControlsAnimating(active: boolean): void;
  dispose(): void;
}

/**
 * Keep the native window region equal to what is visible and interactive.
 *
 * The region comes from layout boxes and interaction state, never from the
 * cards' animated transforms: GSAP rewrites inline transforms every frame, and
 * chasing them with one `SetWindowRgn` per frame lags the card, forces a full
 * repaint of the window each time and makes the Dock stutter. Style writes on
 * the animated nodes are therefore ignored; everything else (classes, list
 * changes, hover, scrolling, window resizes) re-measures, and a result that has
 * not changed is not sent again.
 */
export function observeDockHitRegion(root: HTMLElement): DockHitRegionController {
  let frame = 0;
  let retractTimer = 0;
  let busy = false;
  let dirty = false;
  let stopped = false;
  let fullWindowHolds = 0;
  let controlsAnimating = false;
  let railHovered = false;
  let applied = "";
  /** Cards directly under the pointer (`pointerenter` on `.note-tab` itself). */
  const hovered = new Set<HTMLElement>();
  /** `Infinity` while expanded; a finite timestamp while holding for the 340ms retract tween. */
  let expandedUntil = new WeakMap<HTMLElement, number>();

  function scheduleRetractCheck(delayMs: number) {
    if (stopped || retractTimer) return;
    retractTimer = window.setTimeout(() => {
      retractTimer = 0;
      schedule();
    }, Math.max(16, Math.ceil(delayMs)));
  }

  function isExpandedCard(element: HTMLElement, pointerOnRail: boolean, now: number): boolean {
    const activeNow = pointerOnRail || hovered.has(element) || element.matches(".active, .actions, .nearest, .pinned");
    if (activeNow) {
      expandedUntil.set(element, Number.POSITIVE_INFINITY);
      return true;
    }
    const until = expandedUntil.get(element);
    if (until === undefined) return false;
    if (until === Number.POSITIVE_INFINITY) {
      expandedUntil.set(element, now + RETRACT_HOLD_MS);
      scheduleRetractCheck(RETRACT_HOLD_MS);
      return true;
    }
    if (now < until) {
      scheduleRetractCheck(until - now);
      return true;
    }
    expandedUntil.delete(element);
    return false;
  }

  function fullWindow(scale: number): Region {
    return {
      left: 0,
      top: 0,
      right: Math.ceil(window.innerWidth * scale),
      bottom: Math.ceil(window.innerHeight * scale),
      ellipse: false,
    };
  }

  function measure(): Region[] {
    const scale = window.devicePixelRatio;
    if (fullWindowHolds > 0) return [fullWindow(scale)];

    const list = root.querySelector<HTMLElement>(".note-list");
    if (!list) return [fullWindow(scale)];
    // Sortable needs continuous input across the gaps until the drag ends.
    if (list.classList.contains("sorting")) return [physicalRegion(root.getBoundingClientRect(), scale, false)];

    const regions: Region[] = [];
    const clip = list.getBoundingClientRect();
    const pointerOnRail = railHovered || hovered.size > 0;
    const now = Date.now();
    if (clip.height > 0) {
      // A card's `offsetParent` is the positioned list shell; its bounding box is
      // the shell's real on-screen position (the rail centres itself with a transform).
      const shell = (list.querySelector<HTMLElement>(".note-tab")?.offsetParent ?? list) as HTMLElement;
      const base = shell.getBoundingClientRect();
      const towardLeft = root.classList.contains("dock-right");
      const cardScale = railScale(root);
      for (const tab of list.children) {
        const element = tab as HTMLElement;
        if (getComputedStyle(element).visibility !== "visible") continue;
        // While the pointer is on the rail, `flushRailMove` magnetically pulls and
        // scales neighbouring cards too, so every visible card opens its envelope.
        const expanded = isExpandedCard(element, pointerOnRail, now);
        const resting = noteCardBounds(base, element, towardLeft, cardScale, expanded);
        const region = visibleNoteRegion(resting, clip, scale);
        if (region) regions.push(region);
      }
    }

    const rail = root.querySelector<HTMLElement>(".dock-rail");
    const railRect = rail?.getBoundingClientRect();
    for (const button of root.querySelectorAll<HTMLElement>(".rail-controls > button, .collapsed-launcher")) {
      const isControl = button.parentElement?.classList.contains("rail-controls") ?? false;
      if (isControl && controlsAnimating && railRect && button.offsetWidth > 0) {
        const group = button.parentElement as HTMLElement;
        const left = railRect.left + group.offsetLeft + button.offsetLeft;
        const top = railRect.top + group.offsetTop + button.offsetTop;
        const travelBounds = {
          left: Math.max(0, left - 20),
          top: Math.max(0, top - 34),
          right: Math.min(window.innerWidth, left + button.offsetWidth + 20),
          bottom: Math.min(window.innerHeight, top + button.offsetHeight + 34),
        };
        if (travelBounds.left < travelBounds.right && travelBounds.top < travelBounds.bottom) {
          regions.push(physicalRegion(travelBounds, scale, false));
        }
        continue;
      }
      const rect = button.getBoundingClientRect();
      if (rect.width && rect.height && getComputedStyle(button).visibility === "visible") {
        regions.push(physicalRegion(rect, scale, true));
      }
    }
    return regions;
  }

  function schedule() {
    dirty = true;
    if (!busy && !frame && !stopped) frame = requestAnimationFrame(sync);
  }

  async function sync() {
    frame = 0;
    dirty = false;
    const regions = measure();
    // Avoid an empty HWND during entrance / collapse transitions. An occluded
    // WebView can throttle the very animation that would restore its region.
    if (!regions.length) regions.push(fullWindow(window.devicePixelRatio));
    const key = JSON.stringify(regions);
    if (key === applied) return;
    busy = true;
    try {
      await invoke("set_dock_hit_region", { regions });
      applied = key;
    } catch (error) {
      console.error("Unable to update Windows Dock hit region", error);
    } finally {
      busy = false;
      if (dirty) schedule();
    }
  }

  const animated = new Set(["note-tab", "dock-rail", "rail-controls", "adaptive-control", "collapsed-launcher"]);
  const mutations = new MutationObserver((records) => {
    for (const record of records) {
      const target = record.target as HTMLElement;
      const isTweenWrite = record.type === "attributes" && record.attributeName === "style" && [...animated].some((name) => target.classList?.contains(name));
      if (!isTweenWrite) {
        schedule();
        return;
      }
    }
  });
  mutations.observe(root, { attributes: true, attributeFilter: ["style", "class"], childList: true, subtree: true });
  const sizes = new ResizeObserver(schedule);
  sizes.observe(root);
  const onScroll = () => schedule();
  const onPointerEnter = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.classList.contains("dock-rail") && !railHovered) {
      railHovered = true;
      schedule();
      return;
    }
    if (target.classList.contains("note-tab") && !hovered.has(target)) {
      hovered.add(target);
      schedule();
    }
  };
  const onPointerLeave = (event: Event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const related = (event as PointerEvent).relatedTarget;
    if (related instanceof Node && target.contains(related)) return;
    if (target.classList.contains("dock-rail") && (railHovered || hovered.size > 0)) {
      railHovered = false;
      hovered.clear();
      schedule();
      return;
    }
    if (target.classList.contains("note-tab") && hovered.has(target)) {
      hovered.delete(target);
      schedule();
    }
  };
  const onResize = () => schedule();
  const stopDpr = watchDevicePixelRatio(schedule);
  root.addEventListener("scroll", onScroll, true);
  root.addEventListener("pointerenter", onPointerEnter, true);
  root.addEventListener("pointerleave", onPointerLeave, true);
  window.addEventListener("resize", onResize);
  schedule();
  return {
    refresh: schedule,
    hold() {
      let active = true;
      fullWindowHolds += 1;
      schedule();
      return () => {
        if (!active) return;
        active = false;
        fullWindowHolds = Math.max(0, fullWindowHolds - 1);
        schedule();
      };
    },
    setControlsAnimating(active: boolean) {
      if (controlsAnimating === active) return;
      controlsAnimating = active;
      schedule();
    },
    dispose() {
      stopped = true;
      railHovered = false;
      hovered.clear();
      expandedUntil = new WeakMap();
      mutations.disconnect();
      sizes.disconnect();
      stopDpr();
      root.removeEventListener("scroll", onScroll, true);
      root.removeEventListener("pointerenter", onPointerEnter, true);
      root.removeEventListener("pointerleave", onPointerLeave, true);
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frame);
      clearTimeout(retractTimer);
    },
  };
}
