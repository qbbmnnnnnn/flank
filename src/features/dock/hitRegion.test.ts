import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import { noteCardBounds, observeDockHitRegion, visibleNoteRegion } from "./hitRegion";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));

class ResizeObserverStub implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("Windows Dock note hit region", () => {
  const list = { left: 0, top: 60, right: 104, bottom: 300 };

  it("keeps only the exposed paper, in physical pixels at fractional DPI", () => {
    expect(visibleNoteRegion({ left: 66.5, top: 45, right: 152, bottom: 158 }, list, 1.25))
      .toEqual({ left: 83, top: 75, right: 130, bottom: 198, ellipse: false });
  });

  it("follows a left-side hover and excludes scrolled-out notes", () => {
    expect(visibleNoteRegion({ left: -10, top: 210, right: 72, bottom: 336 }, list, 1))
      .toEqual({ left: 0, top: 210, right: 72, bottom: 300, ellipse: false });
    expect(visibleNoteRegion({ left: 0, top: 301, right: 40, bottom: 427 }, list, 1)).toBeNull();
  });

  it("accounts for 1.14x outer-origin scale and vertical expansion when active", () => {
    // Medium card: width 86, height 126, resting at offsetLeft=66 inside a 104px right rail.
    // At full peek (-46px) + 1.14x scale around right center (-12.04px), painted left reaches ~8px.
    const bounds = noteCardBounds({ left: 0, top: 100 }, { offsetLeft: 66, offsetTop: 14, offsetWidth: 86, offsetHeight: 126 }, true, 1, true);
    expect(bounds.left).toBeLessThanOrEqual(5);
    expect(bounds.top).toBeLessThanOrEqual(100 + 14 - 12);
    expect(bounds.bottom).toBeGreaterThanOrEqual(100 + 14 + 126 + 12);
  });
});

describe("observeDockHitRegion interaction & retract lifecycle", () => {
  let root: HTMLElement;
  let rail: HTMLElement;
  let shell: HTMLElement;
  let list: HTMLElement;
  let tabA: HTMLElement;
  let tabB: HTMLElement;
  let titleSpan: HTMLElement;
  let controller: ReturnType<typeof observeDockHitRegion>;

  const lastRegions = () => invokeMock.mock.calls.at(-1)?.[1].regions as Array<Record<string, number>>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("ResizeObserver", ResizeObserverStub);
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
    Object.defineProperty(window, "innerWidth", { value: 104, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 720, configurable: true });
    Object.defineProperty(window, "devicePixelRatio", { value: 1, configurable: true });

    root = document.createElement("main");
    root.className = "dock-window dock-right";
    root.style.setProperty("--rail", "104px");
    rail = document.createElement("aside");
    rail.className = "dock-rail";
    shell = document.createElement("div");
    shell.className = "note-list-shell";
    list = document.createElement("div");
    list.className = "note-list";

    const makeTab = (offsetTop: number) => {
      const tab = document.createElement("div");
      tab.className = "note-tab";
      Object.defineProperty(tab, "offsetParent", { value: shell, configurable: true });
      Object.defineProperty(tab, "offsetLeft", { value: 66, configurable: true });
      Object.defineProperty(tab, "offsetTop", { value: offsetTop, configurable: true });
      Object.defineProperty(tab, "offsetWidth", { value: 86, configurable: true });
      Object.defineProperty(tab, "offsetHeight", { value: 126, configurable: true });
      return tab;
    };

    tabA = makeTab(14);
    titleSpan = document.createElement("span");
    titleSpan.className = "title";
    tabA.appendChild(titleSpan);
    tabB = makeTab(126);
    list.append(tabA, tabB);
    shell.appendChild(list);
    rail.appendChild(shell);
    root.appendChild(rail);
    document.body.appendChild(root);

    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 80, 104, 320));
    vi.spyOn(shell, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 80, 104, 320));
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 104, 720));
  });

  afterEach(() => {
    controller?.dispose();
    root.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("widens neighbour cards during hover, ignores child pointerleave, and holds across the 340ms retract tween", async () => {
    controller = observeDockHitRegion(root);
    await vi.advanceTimersByTimeAsync(20);
    await flushPromises();
    const idle = lastRegions();
    expect(idle[0].left).toBe(62);
    expect(idle[1].left).toBe(62);

    // Hovering tabA also opens neighbour tabB's envelope for magnetic pull.
    tabA.dispatchEvent(new Event("pointerenter", { bubbles: false }));
    await vi.advanceTimersByTimeAsync(20);
    await flushPromises();
    expect(lastRegions()[0].left).toBeLessThanOrEqual(5);
    expect(lastRegions()[1].left).toBeLessThanOrEqual(5);

    // Moving across child spans (`.title` -> `.quick-actions`) inside tabA must NOT drop hover.
    titleSpan.dispatchEvent(new Event("pointerleave", { bubbles: false }));
    await vi.advanceTimersByTimeAsync(450);
    await flushPromises();
    expect(lastRegions()[0].left).toBeLessThanOrEqual(5);

    // Leaving tabA keeps the region open at 200ms (mid 340ms tween) and tightens after 380ms.
    tabA.dispatchEvent(new Event("pointerleave", { bubbles: false }));
    await vi.advanceTimersByTimeAsync(200);
    await flushPromises();
    expect(lastRegions()[0].left).toBeLessThanOrEqual(5);

    await vi.advanceTimersByTimeAsync(250);
    await flushPromises();
    expect(lastRegions()).toEqual(idle);
  });

  it("re-measures physical regions immediately when devicePixelRatio changes across monitors", async () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_event: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_event: string, cb: () => void) => listeners.delete(cb),
    }));

    controller = observeDockHitRegion(root);
    await vi.advanceTimersByTimeAsync(20);
    await flushPromises();
    expect(lastRegions()[0]).toMatchObject({ left: 62, right: 104 });

    // Cross from 100% monitor to 150% monitor while CSS box stays 104px wide.
    Object.defineProperty(window, "devicePixelRatio", { value: 1.5, configurable: true });
    for (const notify of [...listeners]) notify();
    await vi.advanceTimersByTimeAsync(20);
    await flushPromises();
    expect(lastRegions()[0]).toMatchObject({ left: 93, right: 156 });
  });

  it("keeps multiple pinned tabs expanded in the hit region after the pointer leaves", async () => {
    controller = observeDockHitRegion(root);
    await vi.advanceTimersByTimeAsync(20);
    await flushPromises();
    expect(lastRegions()[0].left).toBe(62);
    expect(lastRegions()[1].left).toBe(62);

    tabA.classList.add("pinned");
    tabB.classList.add("pinned");
    await vi.advanceTimersByTimeAsync(20);
    await flushPromises();
    expect(lastRegions()[0].left).toBeLessThanOrEqual(5);
    expect(lastRegions()[1].left).toBeLessThanOrEqual(5);

    // Even well past the 380ms retract window with no hover, pinned cards stay unclipped.
    await vi.advanceTimersByTimeAsync(600);
    await flushPromises();
    expect(lastRegions()[0].left).toBeLessThanOrEqual(5);
    expect(lastRegions()[1].left).toBeLessThanOrEqual(5);

    // Unpinning tabA lets it retract while tabB remains expanded.
    tabA.classList.remove("pinned");
    await vi.advanceTimersByTimeAsync(450);
    await flushPromises();
    expect(lastRegions()[0].left).toBe(62);
    expect(lastRegions()[1].left).toBeLessThanOrEqual(5);
  });
});
