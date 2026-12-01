// Environment shared by every Dock race suite: fake clock, desktop runtime
// markers, browser APIs jsdom lacks, and a fresh bridge per test.
import { afterEach, beforeEach, vi } from "vitest";

import { bridge, timerStats } from "./dockBridge";
import { ownGsapClock, resetAnimations } from "./dockTestUtils";

export const runtime = {
  /** Everything the views pushed to `console.error`. */
  errors: [] as string[],
};

let releaseClock: (() => void) | undefined;
const mounts: { unmount: () => void }[] = [];

/** Register a mounted wrapper so the shared teardown releases it. */
export function track<T extends { unmount: () => void }>(wrapper: T): T {
  mounts.push(wrapper);
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({
    // `setImmediate` stays real so fake-timer yields are cheap on Windows.
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  // Track callbacks that actually ran and when the pending ones are due: a
  // chain is quiet once nothing fired and nothing is due within one latency.
  const fakeSetTimeout = globalThis.setTimeout;
  const fakeClearTimeout = globalThis.clearTimeout;
  globalThis.setTimeout = ((callback: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) => {
    const id = fakeSetTimeout(() => {
      timerStats.pending.delete(id);
      timerStats.fired += 1;
      timerStats.lastFiredAt = Date.now();
      callback(...args);
    }, delay);
    timerStats.pending.set(id, Date.now() + (Number(delay) || 0));
    return id;
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((id?: unknown) => {
    timerStats.pending.delete(id);
    return fakeClearTimeout(id as never);
  }) as unknown as typeof clearTimeout;
  timerStats.fired = 0;
  timerStats.pending.clear();
  timerStats.lastFiredAt = Date.now();
  releaseClock = ownGsapClock();
  runtime.errors.length = 0;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    runtime.errors.push(args.map(String).join(" "));
  });
  // Vue reports render / patch failures through `console.warn`; keep them visible.
  vi.spyOn(console, "warn").mockImplementation((...args: unknown[]) => {
    runtime.errors.push(`[warn] ${args.map(String).join(" ")}`);
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  (window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__ = {};
  bridge.reset();
});

afterEach(() => {
  for (const wrapper of mounts.splice(0).reverse()) wrapper.unmount();
  document.body.replaceChildren();
  delete (window as unknown as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetAnimations();
  releaseClock?.();
  releaseClock = undefined;
  vi.useRealTimers();
});
