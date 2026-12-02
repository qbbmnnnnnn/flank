// @vitest-environment jsdom
// Dock rail controller under rapid input, with the native side faked.
import { describe, expect, it, vi } from "vitest";
import type { VueWrapper } from "@vue/test-utils";
import Sortable from "sortablejs";

vi.mock("@tauri-apps/api/core", async () => (await import("./dockBridge")).tauriCore());
vi.mock("@tauri-apps/api/event", async () => (await import("./dockBridge")).tauriEvent());
vi.mock("../bridge", async (importOriginal) => ({ ...(await importOriginal<typeof import("../bridge")>()), ...(await import("./dockBridge")).bridgeOverrides() }));

vi.mock("@tauri-apps/api/window", async () => (await import("./dockBridge")).tauriWindow());
vi.mock("@tauri-apps/api/dpi", async () => (await import("./dockBridge")).tauriDpi());
vi.mock("@tauri-apps/api/webviewWindow", async () => (await import("./dockBridge")).tauriWebviewWindow());
vi.mock("../../../services/settingsService", async () => {
  const { ref } = await import("vue");
  return { savedSettings: ref({ language: "zh-CN", noteColors: [] }) };
});
vi.mock("../../../services/notificationService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../services/notificationService")>()),
  showNotification: vi.fn(),
}));
vi.mock("../../../services/i18n", () => ({
  t: (text: string, params?: Record<string, unknown>) => (params ? text.replace(/\{(\w+)\}/g, (_match, key: string) => String(params[key] ?? "")) : text),
}));

import { showNotification } from "../../../services/notificationService";
import type { AppSettings } from "../../../contracts/app";
import { DOCK_BRIDGE, type Note } from "../bridge";
import { dockLayout } from "../layout";
import { bridge } from "./dockBridge";
import { runtime, track } from "./dockTestSetup";
import {
  activeTabId,
  addButton,
  advance,
  collapseButton,
  emulateRailLayout,
  fireClick,
  focusReturnsToPanel,
  launcher,
  microtasks,
  mountRail,
  note,
  notesChanged,
  quiesce,
  railRegionArgs,
  seed,
  settle,
  tab,
  tabs,
  userClicksAway,
} from "./dockTestUtils";

const toasts = () => vi.mocked(showNotification).mock.calls.map(([message, kind]) => ({ message, kind: kind ?? "info" }));
const errorToasts = () => toasts().filter((toast) => toast.kind === "error");
const openIds = () => bridge.emitted(DOCK_BRIDGE.open).map((event) => (event.payload as { note: Note | null }).note?.id ?? null);
const tabIds = (rail: VueWrapper) => tabs(rail).map((candidate) => candidate.attributes("data-id") ?? "");

/** Mount with the live Sortable instance captured; reloads no longer rebuild it. */
async function mountSortable(...ids: string[]) {
  const original = Sortable.create;
  const instances: Sortable[] = [];
  const spy = vi.spyOn(Sortable, "create").mockImplementation((element, options) => {
    const instance = original(element, options);
    instances.push(instance);
    return instance;
  });
  const rail = await mountWithNotes(...ids);
  spy.mockRestore();
  expect(instances.length).toBeGreaterThan(0);
  return { rail, instance: instances.at(-1)! };
}
async function mountWithNotes(...ids: string[]) {
  seed(ids.map((id) => note(id, id.toUpperCase())));
  const rail = track(await mountRail());
  return rail;
}

function pressEscape(rail: Awaited<ReturnType<typeof mountRail>>) {
  return rail.trigger("keydown", { key: "Escape" });
}

async function quickAction(rail: Awaited<ReturnType<typeof mountRail>>, id: string, name: "归档" | "删除") {
  const button = tab(rail, id)!.findAll(".quick-actions button").find((candidate) => candidate.attributes("aria-label") === name)!;
  await button.trigger("click");
  await microtasks(1);
}

/** Settings changed in the main window; every webview is told. */
function settingsChange(patch: Partial<AppSettings>) {
  bridge.settings = { ...bridge.settings, ...patch };
  void bridge.emit("settings-updated", { ...bridge.settings });
}

describe("Dock rail: opening notes quickly", () => {
  it("emits one open per click, in click order, and lands on the last note", async () => {
    bridge.latency = 40;
    const rail = await mountWithNotes("a", "b", "c", "d");

    await fireClick(rail, "a");
    await advance(20);
    await fireClick(rail, "b");
    await advance(20);
    await fireClick(rail, "c");
    await advance(20);
    await fireClick(rail, "d");
    await quiesce(1200);

    expect(openIds()).toEqual(["a", "b", "c", "d"]);
    expect(bridge.callsTo("show_dock_panel")).toHaveLength(4);
    expect(activeTabId(rail)).toBe("d");
    expect(bridge.steps("dock-panel:hide")).toHaveLength(0);
    expect(bridge.window("dock-panel").visible).toBe(true);
    expect(bridge.emitted(DOCK_BRIDGE.close)).toHaveLength(0);
  });

  it("cancels the pending native hide when a note is re-opened inside the 240ms window", async () => {
    bridge.latency = 5;
    const rail = await mountWithNotes("a", "b");
    await fireClick(rail, "a");
    await quiesce(600);
    expect(bridge.window("dock-panel").visible).toBe(true);

    // Outside click: blur -> 180ms -> close -> 240ms -> native hide.
    userClicksAway();
    await advance(190);
    expect(bridge.emitted(DOCK_BRIDGE.close)).toHaveLength(1);
    await advance(60);
    await fireClick(rail, "b");
    await quiesce(600);

    expect(bridge.steps("dock-panel:hide")).toHaveLength(0);
    expect(bridge.window("dock-panel").visible).toBe(true);
    expect(activeTabId(rail)).toBe("b");
  });

  it("hides the native window 240ms after the close and only once", async () => {
    bridge.latency = 5;
    const rail = await mountWithNotes("a", "b");
    await fireClick(rail, "a");
    await quiesce(600);

    await pressEscape(rail);
    await microtasks();
    await pressEscape(rail);
    await advance(6);
    const closeAt = bridge.emitted(DOCK_BRIDGE.close)[0].at;
    await advance(200);
    expect(bridge.steps("dock-panel:hide")).toHaveLength(0);
    await advance(60);
    expect(bridge.steps("dock-panel:hide")).toHaveLength(1);
    expect(bridge.steps("dock-panel:hide")[0].at - closeAt).toBeGreaterThanOrEqual(230);
    expect(activeTabId(rail)).toBeNull();
    expect(bridge.window("dock-panel").visible).toBe(false);
  });

  it("keeps the panel open when the rail itself takes focus and a note is clicked right away", async () => {
    bridge.latency = 5;
    const rail = await mountWithNotes("a", "b");
    await fireClick(rail, "a");
    await quiesce(900);

    // Pressing the rail activates its window: the panel blurs for real.
    bridge.focusWindow("dock");
    await advance(100);
    await fireClick(rail, "b");
    await quiesce(600);

    expect(bridge.emitted(DOCK_BRIDGE.close)).toHaveLength(0);
    expect(activeTabId(rail)).toBe("b");
    expect(bridge.window("dock-panel").focused).toBe(true);
  });

  it("closes when focus leaves for another window and nothing is clicked in time", async () => {
    bridge.latency = 5;
    const rail = await mountWithNotes("a", "b");
    await fireClick(rail, "a");
    await quiesce(900);
    userClicksAway();
    await quiesce(600);
    expect(bridge.emitted(DOCK_BRIDGE.close)).toHaveLength(1);
    expect(bridge.window("dock-panel").visible).toBe(false);
    expect(activeTabId(rail)).toBeNull();
  });

  it("keeps the panel open when focus returns to it before the blur grace period ends", async () => {
    bridge.latency = 5;
    const rail = await mountWithNotes("a");
    await fireClick(rail, "a");
    await quiesce(900);
    // Alt-Tab away and straight back.
    userClicksAway();
    await advance(120);
    focusReturnsToPanel();
    await quiesce(600);
    expect(bridge.emitted(DOCK_BRIDGE.close)).toHaveLength(0);
    expect(activeTabId(rail)).toBe("a");
  });
});

describe("Dock rail: quick actions under rapid clicks", () => {
  it("archives a note once even when the button is clicked twice", async () => {
    bridge.latency = 30;
    const rail = await mountWithNotes("a", "b", "c");
    await quickAction(rail, "a", "归档");
    await quickAction(rail, "a", "归档");
    await quiesce(800);

    expect(tabIds(rail)).toEqual(["b", "c"]);
    expect(bridge.callsTo("archive_note")).toHaveLength(1);
    expect(toasts().filter((toast) => toast.kind === "success")).toHaveLength(1);
    expect(errorToasts()).toEqual([]);
  });

  it("archives several notes in quick succession", async () => {
    bridge.latency = 30;
    const rail = await mountWithNotes("a", "b", "c", "d");
    await quickAction(rail, "a", "归档");
    await quickAction(rail, "c", "归档");
    await quickAction(rail, "d", "归档");
    await quiesce(800);

    expect(tabIds(rail)).toEqual(["b"]);
    expect(bridge.callsTo("archive_note")).toHaveLength(3);
    expect(errorToasts()).toEqual([]);
  });

  it("lets a delete click win over an archive click on the same note", async () => {
    bridge.latency = 30;
    const rail = await mountWithNotes("a", "b");
    await quickAction(rail, "a", "归档");
    await quickAction(rail, "a", "删除");
    await quiesce(800);

    expect(tabIds(rail)).toEqual(["b"]);
    expect(errorToasts()).toEqual([]);
    const archived = bridge.notes.find((entry) => entry.id === "a")?.archivedAtMs;
    const deleted = bridge.notes.find((entry) => entry.id === "a")?.deletedAtMs;
    expect(Number(Boolean(archived)) + Number(Boolean(deleted))).toBe(1);
  });

  it("shows the guide when the last note is archived and keeps the controls working", async () => {
    bridge.latency = 5;
    const rail = await mountWithNotes("a");
    await quickAction(rail, "a", "归档");
    await quiesce(600);
    expect(tabs(rail)).toHaveLength(0);
    expect(rail.find(".note-tab.guide").exists()).toBe(true);
    expect(addButton(rail).exists()).toBe(true);
  });
});

describe("Dock rail: sorting", () => {

  it("does not rebuild Sortable while a drag is in progress", async () => {
    bridge.latency = 5;
    const { rail, instance } = await mountSortable("a", "b", "c", "d");
    const destroy = vi.spyOn(instance, "destroy");
    const create = vi.spyOn(Sortable, "create");

    instance.options.onStart!({} as never);
    // An autosave or another window changes notes mid-drag.
    notesChanged();
    await quiesce(300);
    expect(destroy).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();

    // Drop "a" at the third position.
    const item = tab(rail, "a")!.element;
    instance.options.onEnd!({ oldIndex: 0, newIndex: 2, item, from: item.parentElement! } as never);
    await quiesce(600);
    expect(tabIds(rail)).toEqual(["b", "c", "a", "d"]);
    expect(bridge.notes.map((entry) => entry.id)).toEqual(["b", "c", "a", "d"]);
    expect(rail.find(".note-list").classes()).not.toContain("sorting");
  });

  it("swallows the click that ends a drag and accepts the next one", async () => {
    bridge.latency = 5;
    const { rail, instance } = await mountSortable("a", "b", "c");
    const item = tab(rail, "a")!.element;
    instance.options.onStart!({} as never);
    instance.options.onEnd!({ oldIndex: 0, newIndex: 1, item, from: item.parentElement! } as never);
    await settle();

    await fireClick(rail, "b");
    expect(bridge.callsTo("show_dock_panel")).toHaveLength(0);
    await advance(170);
    await fireClick(rail, "b");
    await quiesce(400);
    expect(bridge.callsTo("show_dock_panel")).toHaveLength(1);
    expect(activeTabId(rail)).toBe("b");
  });

  it("cancels a drag that ends where it started and restores hover motion", async () => {
    bridge.latency = 5;
    const { rail, instance } = await mountSortable("a", "b", "c");
    instance.options.onStart!({} as never);
    await microtasks();
    expect(rail.find(".note-list").classes()).toContain("sorting");
    instance.options.onEnd!({ oldIndex: 1, newIndex: 1, item: tab(rail, "b")!.element, from: rail.find(".note-list").element } as never);
    await settle();
    expect(rail.find(".note-list").classes()).not.toContain("sorting");
    expect(tabIds(rail)).toEqual(["a", "b", "c"]);
    expect(bridge.callsTo("reorder_notes")).toHaveLength(0);
    // Hovering still moves the tab.
    await tab(rail, "a")!.trigger("pointerenter");
    await advance(60);
    expect(tab(rail, "a")!.attributes("style")).toMatch(/transform/);
  });

  it("restores the previous order when the reorder cannot be saved", async () => {
    bridge.latency = 5;
    const { rail, instance } = await mountSortable("a", "b", "c");
    bridge.command("reorder_notes", () => {
      throw Object.assign(new Error("database is locked"), { code: "io_error", retryable: true });
    });
    const item = tab(rail, "a")!.element;
    instance.options.onStart!({} as never);
    instance.options.onEnd!({ oldIndex: 0, newIndex: 2, item, from: item.parentElement! } as never);
    await quiesce(600);
    expect(tabIds(rail)).toEqual(["a", "b", "c"]);
    expect(errorToasts()).toHaveLength(1);
  });

  it("ignores a reload that lands after the rail was unmounted", async () => {
    bridge.latency = 30;
    seed([note("a"), note("b"), note("c")]);
    const rail = await mountRail();
    notesChanged();
    rail.unmount();
    await quiesce(300);
    expect(runtime.errors).toEqual([]);
  });

  it("does not flash the old order when a reload lands while the reorder is being saved", async () => {
    bridge.latency = 5;
    bridge.commandDelay.reorder_notes = 300;
    const { rail, instance } = await mountSortable("a", "b", "c", "d");
    const item = tab(rail, "a")!.element;
    instance.options.onStart!({} as never);
    await microtasks();
    instance.options.onEnd!({ oldIndex: 0, newIndex: 2, item, from: item.parentElement! } as never);
    const seen: string[][] = [];
    await microtasks();
    for (let step = 0; step < 12; step++) {
      await advance(40);
      seen.push(tabIds(rail));
      if (step === 2) notesChanged();
    }
    expect(seen.every((order) => order.join() === "b,c,a,d")).toBe(true);
  });
});

describe("Dock rail: collapse and expand", () => {
  it("collapses once when pressed repeatedly and restores the rail on expand", async () => {
    const rail = await mountWithNotes("a", "b", "c");
    await collapseButton(rail).trigger("click");
    await advance(50);
    await collapseButton(rail).trigger("click");
    await quiesce(900);

    const window = bridge.window("dock");
    expect(window.size).toEqual({ width: 40, height: 40 });
    expect(window.position.x).toBe(1920 - 40);
    expect(rail.find(".dock-rail").isVisible()).toBe(false);
    expect(launcher(rail).isVisible()).toBe(true);
    expect(runtime.errors).toEqual([]);

    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(1200);
    expect(window.size.width).toBe(104);
    expect(rail.find(".dock-rail").isVisible()).toBe(true);
    expect(launcher(rail).isVisible()).toBe(false);
  });

  it("ignores expand while the rail is still fading out", async () => {
    const rail = await mountWithNotes("a", "b");
    await collapseButton(rail).trigger("click");
    await advance(80);
    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(900);
    expect(bridge.window("dock").size).toEqual({ width: 40, height: 40 });
    expect(launcher(rail).isVisible()).toBe(true);
  });

  it("expands as soon as the collapse lands when the launcher is pressed during its fade-in", async () => {
    const rail = await mountWithNotes("a", "b");
    await collapseButton(rail).trigger("click");
    await advance(260);
    expect(bridge.window("dock").size).toEqual({ width: 40, height: 40 });
    // The launcher is already on screen but still fading in: the press must count.
    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(1200);
    expect(bridge.window("dock").size.width).toBe(104);
    expect(rail.find(".dock-rail").isVisible()).toBe(true);
    expect(launcher(rail).isVisible()).toBe(false);
  });

  it("applies a size change made while collapsed on the next expand", async () => {
    const rail = await mountWithNotes("a", "b", "c");
    await collapseButton(rail).trigger("click");
    await quiesce(900);
    settingsChange({ dockSize: "large" });
    await quiesce(400);
    expect(bridge.window("dock").size).toEqual({ width: 40, height: 40 });

    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(1200);
    expect(bridge.window("dock").size.width).toBe(120);
  });

  it("moves the collapsed launcher to the new side when the side changes while collapsed", async () => {
    const rail = await mountWithNotes("a", "b");
    await collapseButton(rail).trigger("click");
    await quiesce(900);
    settingsChange({ dockSide: "left" });
    await quiesce(600);
    expect(bridge.window("dock").position.x).toBe(0);
  });

  it("collapsing and expanding on the left monitor's right edge stays on the left monitor", async () => {
    // Left monitor: 2560x1600 @ 150% (x: 0..2560); Right monitor: 1920x1080 @ 100% (x: 2560..4480).
    bridge.monitors = [
      { position: { x: 0, y: 0 }, size: { width: 2560, height: 1600 }, scaleFactor: 1.5 },
      { position: { x: 2560, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 },
    ];
    const dock = bridge.window("dock");
    dock.scale = 1.5;
    dock.position = { x: 2560 - 156, y: 312 };
    dock.size = { width: 156, height: 975 };

    const rail = await mountWithNotes("a", "b", "c");
    await quiesce(400);
    expect(dock.position.x + dock.size.width).toBe(2560);

    await collapseButton(rail).trigger("click");
    await quiesce(900);
    expect(dock.size).toEqual({ width: 60, height: 60 });
    expect(dock.position.x).toBe(2500);

    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(1200);
    expect(dock.scale).toBe(1.5);
    expect(dock.size.width).toBe(156);
    expect(dock.position.x).toBe(2560 - 156);
    expect(rail.find(".dock-rail").isVisible()).toBe(true);
  });

  it("scales UI metrics and window size immediately when dragged from a low-DPI monitor to a high-DPI monitor and back", async () => {
    // Monitor 0 (left, high-res 2560x1600 @ 150%, regular height 1066.7px)
    // Monitor 1 (right, low-res 1366x768 @ 100%, compact height 768px <= 800px)
    bridge.monitors = [
      { position: { x: 0, y: 0 }, size: { width: 2560, height: 1600 }, scaleFactor: 1.5 },
      { position: { x: 2560, y: 0 }, size: { width: 1366, height: 768 }, scaleFactor: 1 },
    ];
    const dock = bridge.window("dock");
    dock.scale = 1;
    dock.position = { x: 2560 + 1366 - 104, y: 90 };
    dock.size = { width: 104, height: 588 };

    const rail = await mountWithNotes("a", "b");
    await quiesce(400);
    expect(rail.classes()).toContain("screen-compact");
    expect(rail.attributes("style")).toContain("--title-size: 14px");

    await collapseButton(rail).trigger("click");
    await quiesce(900);
    expect(dock.size).toEqual({ width: 40, height: 40 });

    // Drag collapsed launcher onto left monitor (near its left edge) and release.
    bridge.primaryPressed = true;
    bridge.onStartDrag = (win) => {
      win.position = { x: 48, y: 420 };
      setTimeout(() => {
        bridge.primaryPressed = false;
      }, 40);
    };
    await launcher(rail).trigger("pointerdown");
    await quiesce(900);

    expect(dock.scale).toBe(1.5);
    expect(dock.size).toEqual({ width: 60, height: 60 });
    expect(dock.position.x).toBe(0);
    expect(bridge.settings.dockSide).toBe("left");
    expect(rail.classes()).not.toContain("screen-compact");
    expect(rail.attributes("style")).toContain("--title-size: 16px");

    // Click (no movement) to expand on the high-DPI monitor: immediately 156px wide without touching Settings.
    bridge.primaryPressed = false;
    bridge.onStartDrag = undefined;
    await launcher(rail).trigger("pointerdown");
    await quiesce(1200);
    expect(dock.scale).toBe(1.5);
    expect(dock.size.width).toBe(156);
    expect(dock.position.x).toBe(0);
    expect(rail.find(".dock-rail").isVisible()).toBe(true);

    // Collapse again and drag back to the low-DPI compact monitor: scales back to 104px & compact 14px title.
    await collapseButton(rail).trigger("click");
    await quiesce(900);
    bridge.primaryPressed = true;
    bridge.onStartDrag = (win) => {
      win.position = { x: 2560 + 1300, y: 200 };
      setTimeout(() => {
        bridge.primaryPressed = false;
      }, 40);
    };
    await launcher(rail).trigger("pointerdown");
    await quiesce(900);
    expect(dock.scale).toBe(1);
    expect(dock.size).toEqual({ width: 40, height: 40 });
    expect(dock.position.x).toBe(2560 + 1366 - 40);
    expect(bridge.settings.dockSide).toBe("right");
    expect(rail.classes()).toContain("screen-compact");
    expect(rail.attributes("style")).toContain("--title-size: 14px");

    bridge.primaryPressed = false;
    bridge.onStartDrag = undefined;
    await launcher(rail).trigger("pointerdown");
    await quiesce(1200);
    expect(dock.size.width).toBe(104);
    expect(dock.position.x).toBe(2560 + 1366 - 104);
  });

  it("flushes a deferred scale change that arrives mid-collapse or mid-expand", async () => {
    bridge.monitors = [
      { position: { x: 0, y: 0 }, size: { width: 2560, height: 1440 }, scaleFactor: 1 },
    ];
    const dock = bridge.window("dock");
    const rail = await mountWithNotes("a", "b");
    await collapseButton(rail).trigger("click");
    await advance(80);
    // Monitor DPI switches to 150% while collapse animation is still running.
    bridge.monitors[0].scaleFactor = 1.5;
    dock.triggerScaleChange(1.5);
    await quiesce(900);
    expect(dock.size).toEqual({ width: 60, height: 60 });
  });
});

describe("Dock rail: settings storms", () => {
  it("coalesces a burst of setting changes into a single native resize", async () => {
    await mountWithNotes("a", "b");
    await quiesce(300);
    const before = bridge.steps("dock:resize").length;

    bridge.latency = 20;
    // Three updates land in the same tick: the rail's own resize request and the
    // layout watcher's must not turn into six native resizes.
    settingsChange({ dockSize: "small" });
    settingsChange({ dockSize: "large" });
    settingsChange({ dockSize: "medium", dockVisibleCount: 4 });
    await quiesce(800);

    const resizes = bridge.steps("dock:resize").slice(before);
    expect(resizes.at(-1)?.detail).toBe(`104x${dockLayout(2, 5, 1080, "medium").windowHeight}`);
    expect(resizes).toHaveLength(1);
  });
});

describe("Dock rail: native hit region (Windows)", () => {
  it("does not issue region IPC on every frame of a hover tween", async () => {
    emulateRailLayout(3);
    const rail = await mountWithNotes("a", "b", "c");
    await quiesce(1500);
    const before = railRegionArgs().length;

    await tab(rail, "b")!.trigger("pointerenter");
    await advance(500);
    // One update to cover the hovered tab; a per-frame chase issues ~30.
    expect(railRegionArgs().length - before).toBeLessThanOrEqual(2);
  });

  it("covers the hovered tab's full travel and retracts on leave", async () => {
    emulateRailLayout(3);
    const rail = await mountWithNotes("a", "b", "c");
    await quiesce(1500);
    const idle = railRegionArgs().at(-1)!;

    await tab(rail, "b")!.trigger("pointerenter");
    await advance(500);
    const hovered = railRegionArgs().at(-1)!;
    // The hovered tab can travel up to 46px inward from a 44px sliver.
    expect(hovered.some((region) => region.left <= 60 - 46 && region.bottom > 110 && region.top < 236)).toBe(true);
    expect(hovered.length).toBe(idle.length);

    await tab(rail, "b")!.trigger("pointerleave");
    await advance(500);
    expect(railRegionArgs().at(-1)).toEqual(idle);
  });

  it("uses a single full-window region while sorting", async () => {
    emulateRailLayout(3);
    const { rail, instance } = await mountSortable("a", "b", "c");
    await quiesce(1500);
    instance.options.onStart!({} as never);
    await advance(100);
    expect(railRegionArgs().at(-1)).toEqual([{ left: 0, top: 0, right: 104, bottom: 1080, ellipse: false }]);
  });
});
