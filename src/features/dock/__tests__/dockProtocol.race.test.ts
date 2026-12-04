// @vitest-environment jsdom
// Rail and panel mounted together: the cross-webview choreography under rapid
// input, asserted against a simple model of what the user asked for.
import { describe, expect, it, vi } from "vitest";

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

vi.mock("@tauri-apps/plugin-dialog", () => ({ message: vi.fn().mockResolvedValue(undefined) }));

import { message } from "@tauri-apps/plugin-dialog";
import { showNotification } from "../../../services/notificationService";
import { DOCK_BRIDGE, type Note } from "../bridge";
import { bridge } from "./dockBridge";
import { runtime, track } from "./dockTestSetup";
import {
  activeTabId,
  addButton,
  advance,
  fireClick,
  microtasks,
  mountPanel,
  mountRail,
  note,
  panelView,
  quiesce,
  tab,
  tabs,
  userClicksAway,
} from "./dockTestUtils";

const errorToasts = () => vi.mocked(showNotification).mock.calls.filter(([, kind]) => kind === "error");
const openIds = () => bridge.emitted(DOCK_BRIDGE.open).map((event) => (event.payload as { note: Note | null }).note?.id ?? null);
const BLUR_GRACE_MS = 180;
const EXIT_HIDE_MS = 240;

async function mountBoth(ids = ["a", "b", "c", "d"]) {
  bridge.notes = ids.map((id, index) => note(id, `Note ${id}`, { sortKey: String(index) }));
  const rail = track(await mountRail());
  const panel = track(await mountPanel());
  expect(tabs(rail)).toHaveLength(ids.length);
  return { rail, panel };
}

/** The rail's root handler for the Escape key. */
function pressEscape(rail: Awaited<ReturnType<typeof mountRail>>) {
  return rail.trigger("keydown", { key: "Escape" });
}

describe("Dock recovery menu", () => {
  const requestReload = () => bridge.emitTo("dock", DOCK_BRIDGE.reloadRequested, null);

  it("replaces the default right-click menu without closing the active note", async () => {
    const { rail, panel } = await mountBoth(["a"]);
    bridge.command("show_dock_context_menu", () => undefined);
    await fireClick(rail, "a");
    await advance(600);
    const click = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    rail.get('.note-tab[data-id="a"]').element.dispatchEvent(click);
    userClicksAway();
    await advance(300);
    expect(click.defaultPrevented).toBe(true);
    expect(bridge.callsTo("show_dock_context_menu")).toHaveLength(1);
    expect(bridge.callsTo("reload_dock_windows")).toHaveLength(0);
    expect(panelView(panel).open).toBe(true);
  });

  it("waits for the latest draft to persist and only commits a duplicate request once", async () => {
    const { rail, panel } = await mountBoth(["a"]);
    bridge.commandDelay.create_note = 650;
    const commit = vi.fn(() => {
      expect(bridge.notes.map((entry) => entry.title)).toContain("Draft before reload");
      expect((rail.element as HTMLElement).style.opacity).toBe("0");
      expect(sessionStorage.getItem("flank:dock-reload")).toBe("1");
      sessionStorage.removeItem("flank:dock-reload");
    });
    bridge.command("reload_dock_windows", commit);
    await addButton(rail).trigger("click");
    await advance(200);
    await panel.find(".editor-title").setValue("Draft before reload");
    void requestReload();
    void requestReload();
    await advance(200);
    expect(bridge.callsTo("reload_dock_windows")).toHaveLength(0);
    expect(bridge.window("dock-panel").visible).toBe(true);
    await advance(850);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(bridge.callsTo("create_note")).toHaveLength(1);
    expect(bridge.notes.map((entry) => entry.title)).toContain("Draft before reload");
  });

  it("keeps the editor and unlocks it when saving fails", async () => {
    const { rail, panel } = await mountBoth(["a"]);
    bridge.command("create_note", () => { throw new Error("write failed"); });
    await addButton(rail).trigger("click");
    await advance(300);
    await panel.find(".editor-title").setValue("Keep this draft");
    void requestReload();
    await advance(500);
    expect(bridge.callsTo("reload_dock_windows")).toHaveLength(0);
    expect(message).toHaveBeenCalledOnce();
    expect(panel.get<HTMLInputElement>(".editor-title").element.value).toBe("Keep this draft");
    expect(panel.attributes("inert")).toBeUndefined();
    expect(bridge.window("dock-panel").visible).toBe(true);
  });

  it("does not bypass a hidden pinned panel that failed to acknowledge", async () => {
    const { panel } = await mountBoth(["a"]);
    bridge.window("pinned-a").visible = false;
    void requestReload();
    await advance(5100);
    expect(bridge.emitted(DOCK_BRIDGE.reloadPrepare).map((event) => event.target)).toContain("pinned-a");
    expect(bridge.callsTo("reload_dock_windows")).toHaveLength(0);
    expect(message).toHaveBeenCalledOnce();
    expect(panel.attributes("inert")).toBeUndefined();
  });
});

describe("Dock rail + panel: switching quickly", () => {
  it("ends on the last note with the panel showing it", async () => {
    bridge.latency = 40;
    const { rail, panel } = await mountBoth();

    await fireClick(rail, "a");
    await advance(20);
    await fireClick(rail, "b");
    await advance(20);
    await fireClick(rail, "c");
    await advance(20);
    await fireClick(rail, "d");
    await quiesce(2500);

    expect(openIds()).toEqual(["a", "b", "c", "d"]);
    expect(activeTabId(rail)).toBe("d");
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Note d", visible: true });
    expect(bridge.window("dock-panel").visible).toBe(true);
    expect(errorToasts()).toEqual([]);
  });

  it("survives re-clicking the same note repeatedly", async () => {
    bridge.latency = 20;
    const { rail, panel } = await mountBoth(["a", "b"]);
    await fireClick(rail, "a");
    await advance(30);
    await fireClick(rail, "a");
    await advance(30);
    await fireClick(rail, "a");
    await quiesce(2000);
    const view = panelView(panel);
    expect(view.open).toBe(true);
    expect(view.visible).toBe(true);
    expect(view.title).toBe("Note a");
    expect(activeTabId(rail)).toBe("a");
  });
});

describe("Dock rail + panel: close racing a new open", () => {
  it("keeps the note re-opened right after an outside click closed it", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountBoth(["a", "b"]);
    await fireClick(rail, "a");
    await quiesce(1200);

    // Outside click: the rail closes after its 180ms grace period.
    userClicksAway();
    await advance(BLUR_GRACE_MS + 10);
    expect(bridge.emitted(DOCK_BRIDGE.close)).toHaveLength(1);
    // The user immediately clicks the same note again.
    await fireClick(rail, "a");
    await quiesce(1200);

    expect(bridge.steps("dock-panel:hide")).toHaveLength(0);
    expect(bridge.window("dock-panel").visible).toBe(true);
    expect(activeTabId(rail)).toBe("a");
    expect(panelView(panel)).toMatchObject({ open: true, title: "Note a", visible: true });
  });

  it("keeps a new note started right after an outside click closed the panel", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountBoth(["a"]);
    await fireClick(rail, "a");
    await quiesce(1200);

    userClicksAway();
    await advance(BLUR_GRACE_MS + 10);
    await addButton(rail).trigger("click");
    await advance(60);
    await panel.find(".editor-title").setValue("Keep me");
    await quiesce(1500);

    expect(panelView(panel)).toMatchObject({ open: true, mode: "edit", title: "Keep me", visible: true });
    expect(bridge.window("dock-panel").visible).toBe(true);
    expect(bridge.notes.map((entry) => entry.title)).toContain("Keep me");
  });

  it("ends closed and hidden when the user closes twice in a row", async () => {
    bridge.latency = 10;
    const { rail, panel } = await mountBoth(["a", "b"]);
    await fireClick(rail, "a");
    await quiesce(1200);

    await pressEscape(rail);
    await advance(20);
    await fireClick(rail, "b");
    await advance(30);
    await pressEscape(rail);
    await quiesce(1200);

    expect(panelView(panel).open).toBe(false);
    expect(bridge.window("dock-panel").visible).toBe(false);
    expect(activeTabId(rail)).toBeNull();
  });

  it("hides the native window only after the exit animation had its time", async () => {
    bridge.latency = 5;
    const { rail } = await mountBoth(["a"]);
    await fireClick(rail, "a");
    await quiesce(1200);
    await pressEscape(rail);
    await quiesce(800);
    const closeAt = bridge.emitted(DOCK_BRIDGE.close)[0].at;
    const hide = bridge.steps("dock-panel:hide")[0];
    expect(hide.at - closeAt).toBeGreaterThanOrEqual(EXIT_HIDE_MS - 2);
  });
});

describe("Dock rail + panel: creating notes", () => {
  it("saves a new note, adds its tab, and toggles the button off then on again", async () => {
    bridge.latency = 10;
    const { rail, panel } = await mountBoth(["a"]);
    await addButton(rail).trigger("click");
    await quiesce(500);
    expect(addButton(rail).attributes("aria-pressed")).toBe("true");
    expect(panelView(panel)).toMatchObject({ open: true, mode: "edit" });

    await panel.find(".editor-title").setValue("Fresh");
    await quiesce(1500);
    expect(bridge.notes.map((entry) => entry.title)).toContain("Fresh");
    expect(tabs(rail)).toHaveLength(2);
    expect(tabs(rail)[0].text()).toContain("Fresh");
    expect(addButton(rail).attributes("aria-pressed")).toBe("false");
    expect(activeTabId(rail)).toBe(bridge.notes.find((entry) => entry.title === "Fresh")!.id);

    // Once saved, "+" starts another new note rather than closing the panel.
    await addButton(rail).trigger("click");
    await quiesce(800);
    expect(addButton(rail).attributes("aria-pressed")).toBe("true");
    expect(panelView(panel)).toMatchObject({ open: true, mode: "edit" });

    // Clicking the saved tab discards the empty draft and previews the note.
    await fireClick(rail, bridge.notes.find((entry) => entry.title === "Fresh")!.id);
    await quiesce(1200);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Fresh", visible: true });
    expect(bridge.callsTo("create_note")).toHaveLength(1);
    expect(addButton(rail).attributes("aria-pressed")).toBe("false");
  });

  it("saves an unsaved new note before switching to an existing one", async () => {
    bridge.latency = 10;
    const { rail, panel } = await mountBoth(["a"]);
    await addButton(rail).trigger("click");
    await quiesce(400);
    await panel.find(".editor-title").setValue("Unsaved draft");
    await microtasks();
    await fireClick(rail, "a");
    await quiesce(1500);

    expect(bridge.notes.map((entry) => entry.title)).toContain("Unsaved draft");
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Note a", visible: true });
    expect(activeTabId(rail)).toBe("a");
    expect(addButton(rail).attributes("aria-pressed")).toBe("false");
  });

  it("focuses the pending editor instead of opening a second one on repeated requests", async () => {
    bridge.latency = 10;
    const { rail, panel } = await mountBoth(["a"]);
    // Tray menu or global shortcut, pressed three times quickly.
    bridge.deliver("dock", DOCK_BRIDGE.createNote);
    await advance(20);
    bridge.deliver("dock", DOCK_BRIDGE.createNote);
    await advance(20);
    bridge.deliver("dock", DOCK_BRIDGE.createNote);
    await quiesce(1200);

    expect(panelView(panel)).toMatchObject({ open: true, mode: "edit" });
    expect(openIds().filter((id) => id === null)).toHaveLength(1);
    expect(bridge.callsTo("show_dock_panel")).toHaveLength(1);
    expect(bridge.window("dock-panel").focused).toBe(true);
  });

  it("discards an empty new note without creating a record", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountBoth(["a"]);
    await addButton(rail).trigger("click");
    await quiesce(400);
    await addButton(rail).trigger("click");
    await quiesce(800);
    expect(panelView(panel).open).toBe(false);
    expect(bridge.callsTo("create_note")).toHaveLength(0);
    expect(tabs(rail)).toHaveLength(1);
  });
});

describe("Dock rail + panel: deleting and archiving", () => {
  it("closes the panel and removes the tab when the open note is deleted", async () => {
    bridge.latency = 10;
    const { rail, panel } = await mountBoth(["a", "b"]);
    await fireClick(rail, "a");
    await quiesce(1200);
    const remove = tab(rail, "a")!.findAll(".quick-actions button").find((button) => button.attributes("aria-label") === "删除")!;
    await remove.trigger("click");
    await quiesce(1500);

    expect(bridge.notes.find((entry) => entry.id === "a")?.deletedAtMs).toBeTruthy();
    expect(tabIds(rail)).toEqual(["b"]);
    expect(panelView(panel).open).toBe(false);
    expect(bridge.window("dock-panel").visible).toBe(false);
    expect(activeTabId(rail)).toBeNull();
    expect(errorToasts()).toEqual([]);
  });

  it("keeps the panel open when another note is archived", async () => {
    bridge.latency = 10;
    const { rail, panel } = await mountBoth(["a", "b"]);
    await fireClick(rail, "a");
    await quiesce(1200);
    const archive = tab(rail, "b")!.findAll(".quick-actions button").find((button) => button.attributes("aria-label") === "归档")!;
    // The rail window is activated by the click, which blurs the panel; the
    // rail treats its own quick actions as "inside" and must not close.
    bridge.focusWindow("dock");
    await archive.trigger("click");
    await quiesce(1200);

    expect(tabIds(rail)).toEqual(["a"]);
    expect(activeTabId(rail)).toBe("a");
    expect(errorToasts()).toEqual([]);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Note a", visible: true });
  });
});

describe("Dock rail + panel: lifecycle", () => {
  it("closes and hides the panel when the Dock is disabled from settings", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountBoth(["a"]);
    await fireClick(rail, "a");
    await quiesce(1200);
    bridge.deliver("dock", DOCK_BRIDGE.hidden);
    await quiesce(800);
    expect(panelView(panel).open).toBe(false);
    expect(bridge.window("dock-panel").visible).toBe(false);
    expect(activeTabId(rail)).toBeNull();
  });

  it("flushes the draft when Escape is pressed inside the panel", async () => {
    bridge.latency = 5;
    const { rail, panel } = await mountBoth(["a"]);
    await fireClick(rail, "a");
    await quiesce(1200);
    await fireClick(rail, "a");
    await quiesce(400);
    expect(panelView(panel).mode).toBe("edit");
    await panel.find(".editor-title").setValue("Edited");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await quiesce(1200);

    expect(bridge.notes.find((entry) => entry.id === "a")?.title).toBe("Edited");
    expect(panelView(panel).open).toBe(false);
    expect(bridge.window("dock-panel").visible).toBe(false);
    expect(activeTabId(rail)).toBeNull();
  });
});

describe("Dock rail + panel: randomised stress", () => {
  function rng(seed: number) {
    let state = seed >>> 0;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }

  it.each([7, 42, 1337])("agrees with the user's last request after forty rapid operations (seed %i)", async (seed) => {
    bridge.latency = 25;
    const { rail, panel } = await mountBoth();
    const random = rng(seed);
    const ids = ["a", "b", "c", "d"];
    const model = { open: false, active: null as string | null, pendingNew: false, closeDueAt: Infinity, suppressUntil: 0 };
    const log: string[] = [];

    // `suppressUntil` mirrors the rail: blur events inside 260ms of an open are ignored.
    for (let step = 0; step < 40; step++) {
      const choice = random();
      if (choice < 0.45) {
        const id = ids[Math.floor(random() * ids.length)];
        log.push(`click ${id}`);
        await fireClick(rail, id);
        Object.assign(model, { open: true, active: id, pendingNew: false, closeDueAt: Infinity, suppressUntil: Date.now() + 260 });
      } else if (choice < 0.6) {
        log.push("add");
        await addButton(rail).trigger("click");
        await microtasks(1);
        if (model.pendingNew) Object.assign(model, { open: false, active: null, pendingNew: false, closeDueAt: Infinity });
        else Object.assign(model, { open: true, active: null, pendingNew: true, closeDueAt: Infinity, suppressUntil: Date.now() + 260 });
      } else if (choice < 0.8) {
        log.push("away");
        userClicksAway();
        if (model.open && Date.now() >= model.suppressUntil) model.closeDueAt = Date.now() + BLUR_GRACE_MS;
      } else {
        log.push("escape");
        await pressEscape(rail);
        await microtasks(1);
        Object.assign(model, { open: false, active: null, pendingNew: false, closeDueAt: Infinity });
      }
      const gap = 20 + Math.floor(random() * 5) * 20;
      await advance(gap);
      if (Date.now() >= model.closeDueAt) Object.assign(model, { open: false, active: null, pendingNew: false, closeDueAt: Infinity });
    }
    await quiesce(3000);
    if (model.closeDueAt !== Infinity) Object.assign(model, { open: false, active: null, pendingNew: false, closeDueAt: Infinity });

    const view = panelView(panel);
    const context = `seed ${seed}\n${log.join(", ")}\nmodel ${JSON.stringify(model)}\npanel ${JSON.stringify(view)} rail active ${activeTabId(rail)}`;
    expect(view.open, context).toBe(model.open);
    expect(bridge.window("dock-panel").visible, context).toBe(model.open);
    expect(activeTabId(rail), context).toBe(model.active);
    expect(addButton(rail).attributes("aria-pressed"), context).toBe(model.pendingNew ? "true" : "false");
    if (model.open) {
      expect(view.visible, context).toBe(true);
      if (model.active) expect(view.title, context).toBe(`Note ${model.active}`);
    }
    expect(runtime.errors, context).toEqual([]);
    expect(errorToasts(), context).toEqual([]);
  });
});

function tabIds(rail: Awaited<ReturnType<typeof mountRail>>) {
  return tabs(rail).map((candidate) => candidate.attributes("data-id"));
}

