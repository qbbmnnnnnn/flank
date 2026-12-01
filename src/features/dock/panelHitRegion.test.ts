import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { fullWindowRegion, observePanelHitRegion, panelRegion } from "./panelHitRegion";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));

// jsdom has no ResizeObserver; the panel observer only needs it to be callable.
class ResizeObserverStub implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

const viewport = { left: 0, top: 0, right: 536, bottom: 720 };

describe("panelRegion", () => {
  it("tracks the settled paper with a 2px edge guard", () => {
    expect(panelRegion({ left: 52, top: 130, right: 432, bottom: 620 }, viewport, 1))
      .toEqual({ left: 50, top: 128, right: 434, bottom: 622, ellipse: false });
  });

  it("clips to the viewport while the paper enters from the screen edge", () => {
    expect(panelRegion({ left: -300, top: 130, right: 80, bottom: 620 }, viewport, 1))
      .toEqual({ left: 0, top: 128, right: 82, bottom: 622, ellipse: false });
    expect(panelRegion({ left: 52, top: -40, right: 432, bottom: 30 }, viewport, 1))
      .toEqual({ left: 50, top: 0, right: 434, bottom: 32, ellipse: false });
  });

  it("never extends past the right or bottom viewport edge", () => {
    expect(panelRegion({ left: 52, top: 130, right: 536, bottom: 720 }, viewport, 1))
      .toEqual({ left: 50, top: 128, right: 536, bottom: 720, ellipse: false });
  });

  it("rounds outward at fractional DPI", () => {
    expect(panelRegion({ left: 52, top: 130, right: 432, bottom: 620 }, viewport, 1.25))
      .toEqual({ left: 62, top: 160, right: 543, bottom: 778, ellipse: false });
  });

  it("reports no region when the paper is fully outside the window", () => {
    expect(panelRegion({ left: -600, top: 130, right: -520, bottom: 620 }, viewport, 1)).toBeNull();
  });

  it("scales fullWindowRegion to physical pixels and excludes the top 32px caption guard", () => {
    Object.defineProperty(window, "innerWidth", { value: 536, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 720, configurable: true });
    expect(fullWindowRegion(1)).toEqual({ left: 0, top: 32, right: 536, bottom: 720, ellipse: false });
    expect(fullWindowRegion(1.5)).toEqual({ left: 0, top: 48, right: 804, bottom: 1080, ellipse: false });
  });
});

describe("observePanelHitRegion", () => {
  let root: HTMLElement;
  let paper: HTMLElement;
  let controller: ReturnType<typeof observePanelHitRegion>;

  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
    Object.defineProperty(window, "innerWidth", { value: 536, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 720, configurable: true });
    Object.defineProperty(window, "devicePixelRatio", { value: 1, configurable: true });
    root = document.createElement("main");
    paper = document.createElement("article");
    paper.className = "note-panel";
    root.appendChild(paper);
    document.body.appendChild(root);
  });

  afterEach(() => {
    controller.dispose();
    root.remove();
  });

  const lastRegions = () => invokeMock.mock.calls.at(-1)?.[1].regions as Array<Record<string, number>>;

  it("tightens to the paper at rest and widens to the whole window (below top guard) while animating", async () => {
    controller = observePanelHitRegion(root);
    await flushPromises();
    expect(invokeMock.mock.calls.at(-1)?.[0]).toBe("set_dock_panel_hit_region");
    // jsdom lays out at 0x0, so the rest region collapses to the guard.
    expect(lastRegions()).toEqual([{ left: 0, top: 0, right: 2, bottom: 2, ellipse: false }]);

    let release!: () => void;
    const animation = controller.run(new Promise<void>((resolve) => { release = resolve; }));
    await flushPromises();
    // Mid-animation: full window below the 32px caption guard so the moving card is never clipped.
    expect(lastRegions()).toEqual([{ left: 0, top: 32, right: 536, bottom: 720, ellipse: false }]);

    release();
    await animation;
    await flushPromises();
    // Settled: back to the precise paper bounds.
    expect(lastRegions()).toEqual([{ left: 0, top: 0, right: 2, bottom: 2, ellipse: false }]);
  });

  it("uses physical pixels for the full-window animation region at 150% DPI", async () => {
    Object.defineProperty(window, "devicePixelRatio", { value: 1.5, configurable: true });
    controller = observePanelHitRegion(root);
    await flushPromises();

    let release!: () => void;
    const animation = controller.run(new Promise<void>((resolve) => { release = resolve; }));
    await flushPromises();
    expect(lastRegions()).toEqual([{ left: 0, top: 48, right: 804, bottom: 1080, ellipse: false }]);

    release();
    await animation;
    await flushPromises();
    expect(lastRegions()).toEqual([{ left: 0, top: 0, right: 3, bottom: 3, ellipse: false }]);
  });

  it("keeps the window wide while a second animation starts before the first ends", async () => {
    controller = observePanelHitRegion(root);
    await flushPromises();
    let releaseA!: () => void;
    let releaseB!: () => void;
    const a = controller.run(new Promise<void>((resolve) => { releaseA = resolve; }));
    const b = controller.run(new Promise<void>((resolve) => { releaseB = resolve; }));
    await flushPromises();
    releaseA();
    await a;
    await flushPromises();
    // Still animating B: must remain wide.
    expect(lastRegions()).toEqual([{ left: 0, top: 32, right: 536, bottom: 720, ellipse: false }]);
    releaseB();
    await b;
    await flushPromises();
    expect(lastRegions()).toEqual([{ left: 0, top: 0, right: 2, bottom: 2, ellipse: false }]);
  });

  it("tightens even when the animation rejects", async () => {
    controller = observePanelHitRegion(root);
    await flushPromises();
    await expect(controller.run(Promise.reject(new Error("killed")))).rejects.toThrow("killed");
    await flushPromises();
    expect(lastRegions()).toEqual([{ left: 0, top: 0, right: 2, bottom: 2, ellipse: false }]);
  });
});
