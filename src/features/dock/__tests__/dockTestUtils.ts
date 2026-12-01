// Shared mounting helpers for the Dock race suites.
import { mount, type VueWrapper } from "@vue/test-utils";
import { nextTick } from "vue";
import { vi } from "vitest";
import { gsap } from "gsap";

import type { NoteRecord } from "../../../contracts/note";
import DockPanelView from "../DockPanelView.vue";
import DockView from "../DockView.vue";
import { DOCK_BRIDGE, type DockPanelOpenPayload, type Note } from "../bridge";
import { bridge, timerStats } from "./dockBridge";

/** Length of one frame of fake time. */
export const FRAME_MS = 16;

/** `setImmediate` is left real by the suite, so this is a cheap macrotask yield. */
const realYield = () => new Promise<void>((resolve) => setImmediate(resolve));

async function microtasks(turns = 4) {
  for (let index = 0; index < turns; index++) {
    await Promise.resolve();
    await nextTick();
  }
}

/**
 * Run everything scheduled between now and the end of the current IPC chain.
 * With latency L every round trip takes L ms, so a timer that is not due
 * within L ms belongs to a genuine delay (the 180ms blur grace, the 900ms
 * autosave...) and is left pending on purpose.
 */
export async function settle() {
  await microtasks();
  for (let iteration = 0; iteration < 200; iteration++) {
    const due = timerStats.nextDueAt();
    if (due > Date.now() + bridge.latency + 3) {
      // No fake-timer work is pending. Let real-async work (the views' dynamic
      // imports) land before deciding the chain is quiet.
      for (let turn = 0; turn < 3; turn++) {
        await realYield();
        await microtasks();
      }
      if (timerStats.nextDueAt() > Date.now() + bridge.latency + 3) return;
      continue;
    }
    // A zero-delay timer registered while another timer was firing is due at
    // `now + 1`, hence the 1ms floor.
    await vi.advanceTimersByTimeAsync(Math.max(1, Math.min(due - Date.now(), Math.max(1, bridge.latency))));
    await microtasks();
  }
}

/** Wait (on the real event loop) until a view has registered its bridge listeners. */
async function waitForListeners(label: string, events: string[]) {
  for (let turn = 0; turn < 200; turn++) {
    if (events.every((event) => bridge.hasListener(label, event))) return;
    await realYield();
    await microtasks();
  }
  throw new Error(`${label} did not register ${events.join(", ")}`);
}

/**
 * Advance fake time frame by frame. Timers, the requestAnimationFrame-based
 * observers and GSAP all read the same clock, so animations complete in exactly
 * as many frames as they would on a 60 Hz display.
 */
export async function advance(milliseconds: number) {
  const frames = Math.max(1, Math.round(milliseconds / FRAME_MS));
  for (let frame = 0; frame < frames; frame++) {
    await vi.advanceTimersByTimeAsync(FRAME_MS);
    await microtasks(2);
    gsap.updateRoot(gsap.globalTimeline.time() + FRAME_MS / 1000);
    await microtasks(2);
  }
  await settle();
}

/** Drive the system until every coordinated timeout has expired. */
export async function quiesce(milliseconds = 1500) {
  await advance(milliseconds);
}

/**
 * Take over GSAP's clock. Its ticker latches `Date.now` and `requestAnimationFrame`
 * at module load, so fake timers alone cannot drive it; the suite renders the
 * root timeline itself inside `advance`.
 */
export function ownGsapClock() {
  gsap.ticker.wake();
  gsap.ticker.sleep();
  const wake = gsap.ticker.wake;
  gsap.ticker.wake = () => undefined;
  return () => {
    gsap.ticker.wake = wake;
  };
}

export function resetAnimations() {
  gsap.globalTimeline.clear();
}

export { microtasks };
export function note(id: string, title = id, extra: Partial<NoteRecord> = {}): Note {
  return {
    id,
    title,
    body: `body of ${title}`,
    color: "lemon",
    createdAtMs: 1,
    updatedAtMs: 1,
    archivedAtMs: null,
    deletedAtMs: null,
    sortKey: id,
    textDirection: "automatic",
    revision: 1,
    ...extra,
  };
}

export function seed(notes: NoteRecord[]) {
  bridge.notes = notes.map((entry) => ({ ...entry }));
}

export async function mountRail() {
  bridge.as("dock");
  const wrapper = mount(DockView, { attachTo: document.body });
  await settle();
  await waitForListeners("dock", [DOCK_BRIDGE.save, DOCK_BRIDGE.blurred, DOCK_BRIDGE.requestClose, DOCK_BRIDGE.hidden, DOCK_BRIDGE.createNote]);
  await settle();
  return wrapper;
}

export async function mountPanel() {
  bridge.as("dock-panel");
  const wrapper = mount(DockPanelView, { attachTo: document.body });
  await settle();
  await waitForListeners("dock-panel", [DOCK_BRIDGE.open, DOCK_BRIDGE.close, DOCK_BRIDGE.discard]);
  await settle();
  return wrapper;
}

export function tabs(wrapper: VueWrapper) {
  return wrapper.findAll(".note-list .note-tab:not(.guide)");
}

export function tab(wrapper: VueWrapper, id: string) {
  return tabs(wrapper).find((candidate) => candidate.attributes("data-id") === id);
}

/** The rail's `openNote` path, triggered the way a user click would be. */
export async function clickTab(wrapper: VueWrapper, id: string) {
  await fireClick(wrapper, id);
  await settle();
}

/** Click without waiting for IPC: the next click lands while this one is in flight. */
export async function fireClick(wrapper: VueWrapper, id: string) {
  const element = tab(wrapper, id);
  if (!element) throw new Error(`tab ${id} is not rendered`);
  await element.trigger("click");
  await microtasks(1);
}

export function activeTabId(wrapper: VueWrapper) {
  const active = wrapper.find(".note-tab.active");
  return active.exists() ? active.attributes("data-id") : null;
}

export function addButton(wrapper: VueWrapper) {
  return wrapper.find('[data-control="add"]');
}

export function collapseButton(wrapper: VueWrapper) {
  return wrapper.find('[data-control="collapse"]');
}

export function launcher(wrapper: VueWrapper) {
  return wrapper.find(".collapsed-launcher");
}

/** Visual state of the panel DOM, independent of how it got there. */
export function panelView(wrapper: VueWrapper) {
  const panel = wrapper.find(".note-panel");
  if (!panel.exists()) return { open: false } as const;
  const style = panel.attributes("style") ?? "";
  const opacity = Number(/opacity:\s*([\d.]+)/.exec(style)?.[1] ?? 1);
  const visibility = /visibility:\s*(\w+)/.exec(style)?.[1];
  const classes = panel.classes();
  return {
    open: true,
    mode: classes.includes("edit") ? ("edit" as const) : ("preview" as const),
    title: classes.includes("edit") ? (panel.find(".editor-title").element as HTMLInputElement).value : panel.find("h1").text(),
    visible: visibility !== "hidden" && opacity > 0,
  };
}

export function openPayload(target: Note, sameNote = false): DockPanelOpenPayload {
  return { note: target, anchorSide: "right", isNew: false, sameNote, isPlaceholder: false, dockRailWidth: 104 };
}

/** Push an `open` payload into the panel the way the rail's emit would. */
export async function panelReceivesOpen(target: Note | null, sameNote = false, isNew = false) {
  bridge.deliver("dock-panel", DOCK_BRIDGE.open, target ? openPayload(target, sameNote) : { note: null, anchorSide: "right", isNew, sameNote: false, isPlaceholder: false, dockRailWidth: 104 });
  await microtasks(2);
}

// --- rail-side emissions, with the real IPC latency ----------------------------
// None of these return the IPC promise: it only settles once fake time moves,
// so tests fire them and then `advance()`.

/** The rail opened (or re-clicked) a note. Mirrors `show_dock_panel`: the native window is shown and focused first. */
export function railOpens(target: Note, sameNote = false) {
  panelBecomesFocused();
  void bridge.emitTo("dock-panel", DOCK_BRIDGE.open, openPayload(target, sameNote));
}

/** The rail pressed "+" for a brand-new note. */
export function railCreates() {
  panelBecomesFocused();
  void bridge.emitTo("dock-panel", DOCK_BRIDGE.open, { note: null, anchorSide: "right", isNew: true, sameNote: false, isPlaceholder: false, dockRailWidth: 104 });
}

/** `show_dock_panel` on the native side: visible, focused, full region. */
export function panelBecomesFocused() {
  const window = bridge.window("dock-panel");
  window.visible = true;
  window.region = "full";
  bridge.focusWindow("dock-panel");
}

/** The rail closed the panel (outside click, Escape, toggle, archive...). */
export function railCloses() {
  void bridge.emitTo("dock-panel", DOCK_BRIDGE.close, null);
}

/** Another window changed a note; every webview reloads. */
export function notesChanged(command = "update_note") {
  void bridge.emit("notes:changed", { command });
}

/** The rail is about to archive or delete the note the panel is editing. */
export function railDiscards(noteId: string, requestId = "r1") {
  void bridge.emitTo("dock-panel", DOCK_BRIDGE.discard, { noteId, requestId });
}

/** The user clicked another application: the panel loses OS focus and tells the rail. */
export function userClicksAway() {
  bridge.focusWindow(null);
  // Rail-only suites have no panel view to report the blur; stand in for it.
  if (!bridge.hasListener("dock-panel", DOCK_BRIDGE.open)) {
    void bridge.emitTo("dock", DOCK_BRIDGE.blurred, null);
  }
}

/** Focus came back to the panel (a quick Alt-Tab) before the rail's grace period ended. */
export function focusReturnsToPanel() {
  bridge.window("dock-panel").blurTo("dock-panel");
  if (!bridge.hasListener("dock-panel", DOCK_BRIDGE.open)) bridge.deliver("dock", DOCK_BRIDGE.focused, null);
}

/** What the panel pushed to the native hit region, in order. */
export function panelRegionArgs() {
  return bridge.callsTo("set_dock_panel_hit_region").map((call) => (call.args as { regions: Array<Record<string, number>> }).regions);
}

export function railRegionArgs() {
  return bridge.callsTo("set_dock_hit_region").map((call) => (call.args as { regions: Array<Record<string, number>> }).regions);
}

// --- Windows webview emulation --------------------------------------------------

/**
 * jsdom reports no layout. Give the views a Windows user agent (the hit-region
 * observers only install there), a viewport, and optional element rectangles.
 */
export function emulateWindows(options: { width: number; height: number; scale?: number; rects?: Record<string, [left: number, top: number, right: number, bottom: number]> }) {
  const { width, height, scale = 1, rects = {} } = options;
  Object.defineProperty(window.navigator, "userAgent", { value: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36", configurable: true });
  for (const [name, value] of [["innerWidth", width], ["innerHeight", height], ["outerWidth", width], ["outerHeight", height]] as const) {
    Object.defineProperty(window, name, { value, configurable: true });
  }
  Object.defineProperty(window, "devicePixelRatio", { value: scale, configurable: true });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const entry = Object.entries(rects).find(([selector]) => this.matches(selector));
    if (!entry) return new DOMRect(0, 0, 0, 0);
    const [left, top, right, bottom] = entry[1];
    return new DOMRect(left, top, right - left, bottom - top);
  });
}

const parseTranslateX = (transform: string) => {
  const match = /translate(?:3d)?\(\s*(-?[\d.]+)px/.exec(transform);
  return match ? Number(match[1]) : 0;
};

/**
 * Stack the given selectors vertically inside a rail of `width` and make every
 * rectangle follow the element's inline GSAP translate, like a real layout does.
 */
export function emulateRailLayout(tabs: number, options: { rail?: number; height?: number; screen?: number } = {}) {
  const rail = options.rail ?? 104;
  const height = options.height ?? 126;
  const screen = options.screen ?? 1080;
  emulateWindows({
    width: rail,
    height: screen,
    rects: {
      ".dock-window": [0, 0, rail, screen],
      ".note-list": [0, 100, rail, 100 + height + (tabs - 1) * 10],
      // Tabs overhang the screen edge; only the leading strip (60..104) is visible.
      ".note-tab:nth-of-type(1)": [60, 100, 146, 226],
      ".note-tab:nth-of-type(2)": [60, 110, 146, 236],
      ".note-tab:nth-of-type(3)": [60, 120, 146, 246],
      ".note-tab:nth-of-type(4)": [60, 130, 146, 256],
      ".note-tab:nth-of-type(5)": [60, 140, 146, 266],
      ".rail-controls > button": [40, 560, 80, 600],
      ".collapsed-launcher": [0, 0, 40, 40],
    },
  });
  const base = vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const rect = base.call(this);
    if (!this.classList.contains("note-tab")) return rect;
    // Right-side rail: negative x travels inward (left).
    const dx = -parseTranslateX(this.style.transform);
    return new DOMRect(rect.left + dx, rect.top, rect.width, rect.height);
  });

  // Layout boxes (offset*) are what the hit region is computed from. Like a real
  // layout they ignore GSAP transforms and are relative to the positioned shell.
  const tab = (element: HTMLElement) => base.call(element);
  const offsets = {
    offsetParent: { get(this: HTMLElement) { return this.classList.contains("note-tab") ? this.closest(".note-list-shell") : null; } },
    offsetLeft: { get(this: HTMLElement) { return this.classList.contains("note-tab") ? tab(this).left : 0; } },
    offsetTop: { get(this: HTMLElement) { return this.classList.contains("note-tab") ? tab(this).top : 0; } },
    offsetWidth: { get(this: HTMLElement) { return this.classList.contains("note-tab") ? tab(this).width : 0; } },
    offsetHeight: { get(this: HTMLElement) { return this.classList.contains("note-tab") ? tab(this).height : 0; } },
  };
  for (const [name, descriptor] of Object.entries(offsets)) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: descriptor.get });
  }
}

/** Standard viewport of the panel window: 536x720 with a 380px paper beside the rail. */
export function emulatePanelLayout(scale = 1) {
  emulateWindows({
    width: 536,
    height: 720,
    scale,
    rects: {
      ".dock-panel-window": [0, 0, 536, 720],
      ".note-panel": [52, 130, 432, 620],
    },
  });
}

export const FULL_PANEL_REGION = [{ left: 0, top: 32, right: 536, bottom: 720, ellipse: false }];
export const TIGHT_PANEL_REGION = [{ left: 50, top: 128, right: 434, bottom: 622, ellipse: false }];
