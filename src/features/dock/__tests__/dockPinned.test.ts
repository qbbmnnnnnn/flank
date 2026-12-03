// @vitest-environment jsdom
// Multi-pin note panels: pinning from preview/edit, independent desktop windows,
// persistent Dock tab hover-active state, header drag, unpin exit motion, and
// Dock collapse/expand synchronization.
import { describe, expect, it, vi } from "vitest";
import { mount, type VueWrapper } from "@vue/test-utils";

vi.mock("@tauri-apps/api/core", async () => (await import("./dockBridge")).tauriCore());
vi.mock("@tauri-apps/api/event", async () => (await import("./dockBridge")).tauriEvent());
vi.mock("../bridge", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../bridge")>()),
  ...(await import("./dockBridge")).bridgeOverrides(),
}));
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
  t: (text: string, params?: Record<string, unknown>) =>
    params ? text.replace(/\{(\w+)\}/g, (_match, key: string) => String(params[key] ?? "")) : text,
}));

import DockPanelView from "../DockPanelView.vue";
import { DOCK_BRIDGE, pinnedWindowLabel } from "../bridge";
import { bridge } from "./dockBridge";
import { runtime, track } from "./dockTestSetup";
import {
  addButton,
  advance,
  collapseButton,
  fireClick,
  launcher,
  microtasks,
  mountPanel,
  mountRail,
  note,
  notesChanged,
  panelView,
  quiesce,
  seed,
  tab,
} from "./dockTestUtils";

async function mountPinnedWindow(noteId: string, initialMode: "preview" | "edit" = "preview") {
  const label = pinnedWindowLabel(noteId);
  bridge.window(label, 380, initialMode === "edit" ? 560 : 490);
  bridge.as(label);
  const wrapper = track(
    mount(DockPanelView, {
      attachTo: document.body,
      props: { pinnedMode: true, initialNoteId: noteId, initialMode },
    }),
  );
  await microtasks(6);
  return wrapper;
}

async function mountSystem(...ids: string[]) {
  seed(ids.map((id) => note(id, id.toUpperCase())));
  const rail = track(await mountRail());
  const panel = track(await mountPanel());
  return { rail, panel };
}

function pinButton(wrapper: VueWrapper) {
  return wrapper.find('[data-action="pin"]');
}

describe("Dock pinned notes: multi-pin lifecycle", () => {
  it("pins multiple notes from preview and edit modes, keeps both tabs extended, and leaves unpinned notes working", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountSystem("a", "b", "c");

    // Open A in preview and pin it.
    await fireClick(rail, "a");
    await quiesce(1200);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "A" });
    expect(pinButton(panel).exists()).toBe(true);

    await pinButton(panel).trigger("click");
    await advance(50);
    const pinnedA = await mountPinnedWindow("a", "preview");
    await quiesce(800);

    expect(panelView(panel).open).toBe(false);
    expect(bridge.window("dock-panel").visible).toBe(false);
    expect(bridge.window("pinned-a").visible).toBe(true);
    expect(panelView(pinnedA)).toMatchObject({ open: true, mode: "preview", title: "A", visible: true });
    expect(tab(rail, "a")!.classes()).toContain("pinned");

    // Open B, switch to edit mode, type draft changes, and pin it too.
    await fireClick(rail, "b");
    await quiesce(1200);
    await panel.find('[data-action="edit"]').trigger("click");
    await microtasks();
    await panel.find(".editor-title").setValue("B edited");
    await microtasks();

    await pinButton(panel).trigger("click");
    await advance(50);
    const pinnedB = await mountPinnedWindow("b", "edit");
    await quiesce(800);

    // Draft flushed before pinning, both pinned windows coexist independently.
    expect(bridge.notes.find((item) => item.id === "b")?.title).toBe("B edited");
    expect(bridge.window("pinned-a").visible).toBe(true);
    expect(bridge.window("pinned-b").visible).toBe(true);
    expect(panelView(pinnedB)).toMatchObject({ open: true, mode: "edit", title: "B edited", visible: true });
    expect(tab(rail, "a")!.classes()).toContain("pinned");
    expect(tab(rail, "b")!.classes()).toContain("pinned");
    expect(tab(rail, "c")!.classes()).not.toContain("pinned");

    // Leaving the rail keeps both pinned tabs extended in their hover-triggered state.
    await rail.find(".dock-rail").trigger("pointerleave");
    await quiesce(500);
    expect(tab(rail, "a")!.attributes("style")).toMatch(/translate/);
    expect(tab(rail, "b")!.attributes("style")).toMatch(/translate/);

    // Clicking unpinned note C still opens the ephemeral dock-panel without disturbing A or B.
    await fireClick(rail, "c");
    await quiesce(1200);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "C" });
    expect(bridge.window("pinned-a").visible).toBe(true);
    expect(bridge.window("pinned-b").visible).toBe(true);
    expect(runtime.errors).toEqual([]);
  });

  it("auto-creates a brand-new note when pinned from the new-note editor", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountSystem("a");

    await addButton(rail).trigger("click");
    await quiesce(1200);
    expect(panelView(panel).mode).toBe("edit");

    await pinButton(panel).trigger("click");
    await quiesce(800);

    const created = bridge.notes.find((item) => item.id !== "a");
    expect(created).toBeDefined();
    expect(created?.title).toBe("未命名便签");
    expect(tab(rail, created!.id)!.classes()).toContain("pinned");
    expect(bridge.callsTo("open_pinned_note_window").at(-1)?.args).toMatchObject({
      noteId: created!.id,
      mode: "edit",
    });
  });
});

describe("Dock pinned notes: focus, mode toggle, drag, and unpin exit motion", () => {
  it("focuses a pinned panel on first Dock tab click and toggles preview/edit on second click", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountSystem("a", "b");

    await fireClick(rail, "a");
    await quiesce(1200);
    await pinButton(panel).trigger("click");
    await advance(50);
    const pinnedA = await mountPinnedWindow("a", "preview");
    await quiesce(800);

    // User switches to another app (blur pinned-a well before clicking the Dock tab).
    bridge.focusWindow(null);
    await advance(600);

    // First click on tab A focuses/raises pinned-a without toggling into edit mode.
    await fireClick(rail, "a");
    await quiesce(400);
    expect(bridge.callsTo("focus_pinned_note_window")).toHaveLength(1);
    expect(panelView(pinnedA).mode).toBe("preview");

    // Second click on tab A (even after clicking Dock momentarily blurs pinned-a) toggles to edit.
    bridge.focusWindow("dock");
    await advance(40);
    await fireClick(rail, "a");
    await quiesce(600);
    expect(panelView(pinnedA).mode).toBe("edit");
    expect(bridge.callsTo("resize_pinned_note_window").length).toBeGreaterThanOrEqual(1);

    // Escape in pinned edit mode returns to preview without closing the pinned note.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await quiesce(600);
    expect(panelView(pinnedA)).toMatchObject({ open: true, mode: "preview" });
    expect(bridge.callsTo("close_pinned_note_window")).toHaveLength(0);

    // Escape in pinned preview mode leaves the pinned note locked on desktop.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await quiesce(400);
    expect(panelView(pinnedA).open).toBe(true);
    expect(bridge.callsTo("close_pinned_note_window")).toHaveLength(0);
  });

  it("drags only from header chrome (not header buttons) and plays exit motion before unpinning", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountSystem("a", "b");

    await fireClick(rail, "a");
    await quiesce(1200);
    await pinButton(panel).trigger("click");
    await advance(50);
    const pinnedA = await mountPinnedWindow("a", "preview");
    await quiesce(800);

    // Dragging the header invokes native window drag.
    bridge.primaryPressed = true;
    bridge.as("pinned-a");
    await pinnedA.find(".panel-header").trigger("pointerdown");
    await quiesce(200);
    expect(bridge.callsTo("start_pinned_note_drag")).toHaveLength(1);

    // Clicking the pin button does not invoke window drag; it animates out then closes.
    const closeBefore = bridge.callsTo("close_pinned_note_window").length;
    await pinButton(pinnedA).trigger("pointerdown");
    await pinButton(pinnedA).trigger("click");
    // Mid exit animation (220ms): unpin has not yet destroyed the window.
    await advance(80);
    expect(bridge.callsTo("close_pinned_note_window")).toHaveLength(closeBefore);
    await quiesce(600);

    expect(bridge.callsTo("start_pinned_note_drag")).toHaveLength(1);
    expect(bridge.callsTo("close_pinned_note_window")).toHaveLength(1);
    expect(bridge.emitted(DOCK_BRIDGE.pinnedUnpin)).toHaveLength(1);
    expect(tab(rail, "a")!.classes()).not.toContain("pinned");
  });
});

describe("Dock pinned notes: collapse, expand, and deletion sync", () => {
  it("hides all pinned panels when Dock collapses and restores surviving ones on expand", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountSystem("a", "b", "c");

    // Pin A and B.
    await fireClick(rail, "a");
    await quiesce(1200);
    await pinButton(panel).trigger("click");
    await advance(50);
    await mountPinnedWindow("a", "preview");
    await quiesce(700);

    await fireClick(rail, "b");
    await quiesce(1200);
    await pinButton(panel).trigger("click");
    await advance(50);
    await mountPinnedWindow("b", "preview");
    await quiesce(700);

    expect(bridge.window("pinned-a").visible).toBe(true);
    expect(bridge.window("pinned-b").visible).toBe(true);

    // Collapse Dock -> both pinned windows hide while preserving pinned state.
    await collapseButton(rail).trigger("click");
    await quiesce(1000);
    expect(bridge.callsTo("hide_all_pinned_note_windows")).toHaveLength(1);
    expect(bridge.window("pinned-a").visible).toBe(false);
    expect(bridge.window("pinned-b").visible).toBe(false);

    // Expand Dock -> both pinned windows restore cleanly and tabs stay pinned.
    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(1200);
    expect(bridge.callsTo("show_pinned_note_windows").at(-1)?.args).toEqual({ noteIds: ["a", "b"] });
    expect(bridge.window("pinned-a").visible).toBe(true);
    expect(bridge.window("pinned-b").visible).toBe(true);
    expect(tab(rail, "a")!.classes()).toContain("pinned");
    expect(tab(rail, "b")!.classes()).toContain("pinned");

    // Collapse again, delete A externally from main window, then expand -> only B restores.
    await collapseButton(rail).trigger("click");
    await quiesce(1000);
    bridge.notes.find((item) => item.id === "a")!.deletedAtMs = Date.now();
    notesChanged("delete_note");
    await quiesce(400);

    await launcher(rail).trigger("keydown", { key: "Enter" });
    await quiesce(1200);
    expect(bridge.callsTo("show_pinned_note_windows").at(-1)?.args).toEqual({ noteIds: ["b"] });
    expect(bridge.windows.has("pinned-a")).toBe(false);
    expect(bridge.window("pinned-b").visible).toBe(true);
    expect(tab(rail, "b")!.classes()).toContain("pinned");
    expect(runtime.errors).toEqual([]);
  });

  it("closes the pinned window cleanly when its Dock quick-action archive button is clicked", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountSystem("a", "b");

    await fireClick(rail, "a");
    await quiesce(1200);
    await pinButton(panel).trigger("click");
    await advance(50);
    await mountPinnedWindow("a", "preview");
    await quiesce(700);
    expect(bridge.window("pinned-a").visible).toBe(true);

    const archiveBtn = tab(rail, "a")!
      .findAll(".quick-actions button")
      .find((candidate) => candidate.attributes("aria-label") === "归档")!;
    await archiveBtn.trigger("click");
    await quiesce(900);

    expect(bridge.callsTo("archive_note")).toHaveLength(1);
    expect(bridge.callsTo("close_pinned_note_window").at(-1)?.args).toEqual({ noteId: "a" });
    expect(bridge.windows.has("pinned-a")).toBe(false);
    expect(tab(rail, "a")).toBeUndefined();
    expect(runtime.errors).toEqual([]);
  });
});
