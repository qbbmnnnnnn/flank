// @vitest-environment jsdom
// Dock panel state machine under rapid input: every case drives the panel the
// way the rail does (IPC events with latency) and asserts the visual result.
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

import { showNotification } from "../../../services/notificationService";
import { DOCK_BRIDGE, type Note } from "../bridge";
import { bridge } from "./dockBridge";
import { runtime, track } from "./dockTestSetup";
import {
  advance,
  emulatePanelLayout,
  FULL_PANEL_REGION,
  microtasks,
  notesChanged,
  railDiscards,
  mountPanel,
  note,
  panelRegionArgs,
  panelView,
  quiesce,
  railCloses,
  railCreates,
  railOpens,
  TIGHT_PANEL_REGION,
  userClicksAway,
} from "./dockTestUtils";

const toasts = () => vi.mocked(showNotification).mock.calls.map(([message, kind]) => ({ message, kind: kind ?? "info" }));
const errorToasts = () => toasts().filter((toast) => toast.kind === "error");

function seedNotes(...notes: Note[]) {
  bridge.notes = notes.map((entry) => ({ ...entry }));
}

function taskNote(id: string): Note {
  return note(id, id, { body: "☐ one\n☐ two\n☐ three" });
}

function stored(id: string) {
  return bridge.notes.find((entry) => entry.id === id);
}

/** `update_note` that fails the first `failures` calls, then behaves normally. */
function failNextUpdates(failures: number) {
  let remaining = failures;
  bridge.command("update_note", (args) => {
    if (remaining-- > 0) throw Object.assign(new Error("disk is locked"), { code: "io_error", retryable: true });
    const input = args.input as { id: string; expectedRevision: number; title: string; body: string };
    const found = stored(input.id)!;
    if (found.revision !== input.expectedRevision) throw Object.assign(new Error("conflict"), { code: "revision_conflict" });
    Object.assign(found, { title: input.title, body: input.body, revision: found.revision + 1, updatedAtMs: Date.now() });
    return JSON.parse(JSON.stringify(found));
  });
}

describe("Dock panel: switching notes quickly", () => {
  it("lands on the last note when every switch interrupts the previous one", async () => {
    bridge.latency = 30;
    const panel = track(await mountPanel());

    railOpens(note("a", "Alpha"));
    await advance(200);
    railOpens(note("b", "Beta"));
    await advance(90);
    railOpens(note("c", "Gamma"));
    await advance(60);
    railOpens(note("d", "Delta"));
    await quiesce(2500);

    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Delta", visible: true });
    // The settled paper carries no leftover inline transform from any interrupted tween.
    expect(panel.find(".note-panel").attributes("style") ?? "").not.toMatch(/transform:/);
    expect(runtime.errors).toEqual([]);
  });

  it("re-clicking the note being switched to ends on that note, not on a blank panel", async () => {
    bridge.latency = 20;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1500);
    railOpens(note("b", "Beta"));
    await advance(120);
    // The user clicks Beta again while it is still sliding in.
    railOpens(note("b", "Beta"), true);
    await quiesce(2000);
    const view = panelView(panel);
    expect(view.open).toBe(true);
    expect(["preview", "edit"]).toContain(view.mode);
    expect(view.title).toBe("Beta");
    expect(view.visible).toBe(true);
  });

  it("saves the draft before honouring a switch to another note", async () => {
    bridge.latency = 10;
    seedNotes(note("a", "Alpha"));
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1500);
    railOpens(note("a", "Alpha"), true); // preview -> edit
    await quiesce(600);
    expect(panelView(panel).mode).toBe("edit");

    await panel.find(".editor-title").setValue("Alpha edited");
    await microtasks();
    // Switch inside the 900ms autosave window: the switch must flush first.
    railOpens(note("b", "Beta"));
    await quiesce(2500);

    const saves = bridge.emitted("dock-panel:save").map((event) => event.payload as { note: Note });
    expect(saves.at(-1)?.note).toMatchObject({ id: "a", title: "Alpha edited", revision: 2 });
    expect(stored("a")).toMatchObject({ title: "Alpha edited", revision: 2 });
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Beta" });
  });
});

describe("Dock panel: close racing a new open", () => {
  it("keeps the note the user re-opened while a close was still animating", async () => {
    // An outside click closes the panel; the user changes their mind 60ms later.
    bridge.latency = 5;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1500);

    railCloses();
    await advance(60);
    railOpens(note("a", "Alpha"));
    await quiesce(1500);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Alpha", visible: true });
  });

  it("keeps a brand-new editor opened while a close was still animating", async () => {
    bridge.latency = 5;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1500);

    railCloses();
    await advance(60);
    railCreates();
    await advance(250);
    // The user is already typing in the new note.
    await panel.find(".editor-title").setValue("Fresh thought");
    await quiesce(1500);

    expect(panelView(panel)).toMatchObject({ open: true, mode: "edit", title: "Fresh thought", visible: true });
    expect(bridge.notes.map((entry) => entry.title)).toContain("Fresh thought");
    expect(runtime.errors).toEqual([]);
  });

  it("keeps the note opened while a close was still animating under a busy main thread", async () => {
    // Every round trip is slow because the native side is busy: 400ms per IPC.
    bridge.latency = 400;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(5000);

    railCloses();
    await advance(300);
    railOpens(note("b", "Beta"));
    await quiesce(6000);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Beta", visible: true });
  });

  it("ends closed when the user closes again right after re-opening", async () => {
    bridge.latency = 10;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1500);

    railCloses();
    await advance(40);
    railOpens(note("b", "Beta"));
    await advance(40);
    railCloses();
    await quiesce(2000);
    expect(panelView(panel).open).toBe(false);
  });

  it("closing during the entrance never re-settles the window afterwards", async () => {
    bridge.latency = 5;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await advance(300);
    railCloses();
    await quiesce(1500);
    expect(panelView(panel).open).toBe(false);
    expect(bridge.callsTo("settle_dock_panel")).toHaveLength(0);
  });
});

describe("Dock panel: native hit region (Windows)", () => {
  it("is widened for the entrance and tightened once the paper settles", async () => {
    emulatePanelLayout();
    bridge.latency = 5;
    track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await advance(100);
    expect(panelRegionArgs().at(-1)).toEqual(FULL_PANEL_REGION);
    await quiesce(1500);
    expect(panelRegionArgs().at(-1)).toEqual(TIGHT_PANEL_REGION);
  });

  it("tightens again after an interrupted entrance instead of staying full-window", async () => {
    emulatePanelLayout();
    bridge.latency = 20;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await advance(150);
    railOpens(note("b", "Beta"));
    await advance(100);
    railOpens(note("c", "Gamma"));
    await quiesce(3000);
    expect(panelView(panel)).toMatchObject({ open: true, title: "Gamma", visible: true });
    // A full-window region swallows every click around the paper until restart.
    expect(panelRegionArgs().at(-1)).toEqual(TIGHT_PANEL_REGION);
  });

  it("does not issue region IPC on every animation frame", async () => {
    emulatePanelLayout();
    track(await mountPanel());
    const before = panelRegionArgs().length;
    railOpens(note("a", "Alpha"));
    await quiesce(1500);
    // widen (1) + tighten (1); a per-frame chase would issue roughly fifty.
    expect(panelRegionArgs().length - before).toBeLessThanOrEqual(3);
  });

  it("scales the animation region to physical pixels at 150% DPI without a tight flash before entrance", async () => {
    emulatePanelLayout(1.5);
    bridge.latency = 5;
    track(await mountPanel());
    const before = panelRegionArgs().length;
    railOpens(note("a", "Alpha"));
    await advance(100);
    const duringEntrance = panelRegionArgs().slice(before);
    expect(duringEntrance).toEqual([[{ left: 0, top: 48, right: 804, bottom: 1080, ellipse: false }]]);
    await quiesce(1500);
    expect(panelRegionArgs().at(-1)).toEqual([{ left: 75, top: 192, right: 651, bottom: 933, ellipse: false }]);
  });
});

describe("Dock panel: editing under rapid input", () => {
  it("persists rapid task toggles one after another without a conflict", async () => {
    bridge.latency = 40;
    seedNotes(taskNote("a"));
    const panel = track(await mountPanel());
    railOpens(stored("a")!);
    await quiesce(1500);
    const toggles = panel.findAll(".preview-task button");
    expect(toggles).toHaveLength(3);
    await toggles[0].trigger("click");
    await toggles[1].trigger("click");
    await toggles[2].trigger("click");
    await quiesce(1500);

    expect(stored("a")).toMatchObject({ body: "☑ one\n☑ two\n☑ three", revision: 4 });
    expect(panel.findAll(".preview-task.done")).toHaveLength(3);
    expect(errorToasts()).toEqual([]);
  });

  it("keeps the draft when a save fails and retries on the next keystroke", async () => {
    bridge.latency = 5;
    seedNotes(note("a", "Alpha"));
    failNextUpdates(1);
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1200);
    railOpens(note("a", "Alpha"), true);
    await quiesce(400);

    await panel.find(".editor-title").setValue("First try");
    await advance(1000);
    expect(panel.find(".save-state").classes()).toContain("error");
    expect((panel.find(".editor-title").element as HTMLInputElement).value).toBe("First try");
    expect(stored("a")?.title).toBe("Alpha");

    await panel.find(".editor-title").setValue("Second try");
    await quiesce(1500);
    expect(stored("a")).toMatchObject({ title: "Second try", revision: 2 });
    expect(panel.find(".save-state").classes()).toContain("saved");
  });

  it("applies external note changes in preview but never over an open draft", async () => {
    bridge.latency = 5;
    seedNotes(note("a", "Alpha"));
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1200);

    // Another window renames the note while it is being previewed.
    stored("a")!.title = "Renamed elsewhere";
    stored("a")!.revision += 1;
    notesChanged();
    await quiesce(600);
    expect(panelView(panel).title).toBe("Renamed elsewhere");

    // Editing now: external changes must not clobber the draft.
    railOpens(stored("a")!, true);
    await quiesce(400);
    await panel.find(".editor-title").setValue("Local draft");
    stored("a")!.title = "Renamed again";
    stored("a")!.revision += 1;
    notesChanged();
    await advance(200);
    expect((panel.find(".editor-title").element as HTMLInputElement).value).toBe("Local draft");
  });

  it("asks the rail to close when its note disappears from the library", async () => {
    bridge.latency = 5;
    seedNotes(note("a", "Alpha"));
    track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1200);
    stored("a")!.deletedAtMs = Date.now();
    notesChanged("delete_note");
    await quiesce(600);
    expect(bridge.emitted(DOCK_BRIDGE.requestClose)).toHaveLength(1);
  });
});

describe("Dock panel: discard while the editor is busy", () => {
  it("reports the discard after the in-flight save and closes the editor", async () => {
    bridge.latency = 30;
    bridge.commandDelay.update_note = 300; // a slow write keeps the save in flight
    seedNotes(note("a", "Alpha"));
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1200);
    railOpens(note("a", "Alpha"), true);
    await quiesce(400);
    await panel.find(".editor-title").setValue("Typed then deleted");
    // The autosave has crossed the IPC boundary when the rail deletes this note
    // through its quick actions.
    await advance(912);
    expect(panel.find(".save-state").classes()).toContain("saving");
    railDiscards("a", "r1");
    await advance(100);
    // The editor closes at once; "discarded" waits for the write.
    expect(panelView(panel).open).toBe(false);
    expect(bridge.emitted(DOCK_BRIDGE.discarded)).toHaveLength(0);
    await quiesce(1500);
    expect(bridge.emitted(DOCK_BRIDGE.discarded).map((event) => (event.payload as { requestId: string }).requestId)).toEqual(["r1"]);
    const save = bridge.callsTo("update_note").at(-1)!;
    const discardedAt = bridge.emitted(DOCK_BRIDGE.discarded)[0].at;
    expect(save.completedAt).toBeLessThanOrEqual(discardedAt);
  });

  it("opens the next note while a discard is still resolving", async () => {
    bridge.latency = 30;
    seedNotes(note("a", "Alpha"), note("b", "Beta"));
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1200);
    railOpens(note("a", "Alpha"), true);
    await quiesce(400);
    await panel.find(".editor-title").setValue("Draft");
    await advance(912);
    railDiscards("a", "r2");
    railOpens(note("b", "Beta"));
    await quiesce(2000);
    expect(panelView(panel)).toMatchObject({ open: true, mode: "preview", title: "Beta", visible: true });
    expect(bridge.emitted(DOCK_BRIDGE.discarded)).toHaveLength(1);
  });
});

describe("Dock panel: focus", () => {
  it("tells the rail once when the user clicks away, without closing itself", async () => {
    bridge.latency = 5;
    const panel = track(await mountPanel());
    railOpens(note("a", "Alpha"));
    await quiesce(1200);
    userClicksAway();
    await quiesce(300);
    expect(bridge.emitted(DOCK_BRIDGE.blurred)).toHaveLength(1);
    expect(panelView(panel).open).toBe(true);
  });
});
