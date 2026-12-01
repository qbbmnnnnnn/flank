// In-memory stand-in for the Tauri runtime used by the Dock race suites.
//
// The rail (`dock`) and the panel (`dock-panel`) are separate webviews that only
// talk through IPC. This bridge keeps both mounted in one test while preserving
// the properties that make their choreography fragile:
//
// - every `invoke` and every cross-webview event is asynchronous and may be slow
//   (`latency` widens race windows deterministically instead of relying on the
//   machine being busy);
// - events reach their target as a separate task, in emission order;
// - native window state (visibility, focus, region) is recorded so tests can
//   assert what Windows would actually show.
import type { AppSettings } from "../../../contracts/app";
import type { NoteRecord } from "../../../contracts/note";

export type EventHandler = (payload: unknown) => void;
export type CommandImpl = (args: any) => unknown | Promise<unknown>;

/**
 * Defaults of `contracts/settings.ts`, spelled out here: reading that module
 * from inside a `vi.mock` factory can catch it mid-evaluation (its live
 * bindings still `undefined`), which would hand the views empty settings.
 */
export const DEFAULT_SETTINGS: AppSettings = {
  language: "zh-CN",
  theme: "system",
  launchAtLogin: false,
  closeBehavior: "background",
  dockEnabled: true,
  dockVisibleCount: 5,
  dockSide: "right",
  verticalPosition: 50,
  dockSize: "medium",
  hoverAnimation: true,
  actionDelay: 1,
  fullscreenBehavior: "hide",
  displayPreference: "cursor",
  font: "happy",
  fontSize: 16,
  textDirection: "automatic",
  markdown: true,
  defaultColor: "random",
  customColors: [],
  automaticUpdates: true,
  newNoteShortcut: "",
};

export interface IpcCall {
  command: string;
  args: unknown;
  /** Fake-clock time the webview sent the call. */
  at: number;
  /** Fake-clock time the native side answered, for ordering assertions. */
  completedAt?: number;
  /** What the command rejected with, if it did. */
  error?: unknown;
}

export interface EventRecord {
  /** `null` for a global emit. */
  target: string | null;
  event: string;
  payload: unknown;
  at: number;
}

export interface NativeStep {
  action: string;
  detail?: string;
  at: number;
}

type Point = { x: number; y: number };
type Size = { width: number; height: number };

export const DOCK_PANEL_STAGED_WIDTH = 536;

/** Fake-clock statistics used by `settle()` to detect a quiet IPC chain. */
export const timerStats = {
  fired: 0,
  lastFiredAt: 0,
  /** Fake-clock due times of every pending `setTimeout`, kept by the suite's wrapper. */
  pending: new Map<unknown, number>(),
  /** Earliest pending `setTimeout`, or `Infinity`. */
  nextDueAt(): number {
    let next = Infinity;
    for (const due of this.pending.values()) if (due < next) next = due;
    return next;
  },
};

/** Mirrors the `@tauri-apps/api/window` surface the Dock views touch. */
export class FakeWindow {
  position: Point = { x: 0, y: 0 };
  size: Size;
  scale = 1;
  visible = false;
  focused = false;
  minimized = false;
  /** Logical region state the Rust side would have applied. */
  region: "default" | "full" | "settled" = "default";
  private moved: ((payload: Point) => void)[] = [];
  private scaleChanged: ((payload: { scaleFactor: number }) => void)[] = [];
  private focusChanged: ((payload: boolean) => void)[] = [];

  constructor(
    readonly label: string,
    size: Size,
    private readonly bridge: DockBridge,
  ) {
    this.size = { ...size };
  }

  outerPosition = () => this.bridge.later(() => ({ ...this.position }));
  outerSize = () => this.bridge.later(() => ({ ...this.size }));
  scaleFactor = () => this.bridge.later(() => this.scale);
  isVisible = () => this.bridge.later(() => this.visible);
  isFocused = () => this.bridge.later(() => this.focused);
  isMinimized = () => this.bridge.later(() => this.minimized);

  setSize = (size: Size) =>
    this.bridge.later(() => {
      this.size = { width: Math.round(size.width), height: Math.round(size.height) };
      this.bridge.native.push({ action: `${this.label}:resize`, detail: `${this.size.width}x${this.size.height}`, at: Date.now() });
    });
  setPosition = (position: Point) =>
    this.bridge.later(() => {
      this.position = { x: Math.round(position.x), y: Math.round(position.y) };
      this.bridge.native.push({ action: `${this.label}:move`, detail: `${this.position.x},${this.position.y}`, at: Date.now() });
      for (const listener of [...this.moved]) listener({ ...this.position });
    });
  show = () =>
    this.bridge.later(() => {
      if (this.visible) return;
      this.visible = true;
      this.bridge.native.push({ action: `${this.label}:show`, at: Date.now() });
    });
  hide = () =>
    this.bridge.later(() => {
      if (!this.visible) return;
      this.visible = false;
      this.bridge.native.push({ action: `${this.label}:hide`, at: Date.now() });
      if (this.focused) this.bridge.focusWindow(null);
    });
  setFocus = () =>
    this.bridge.later(() => {
      this.bridge.native.push({ action: `${this.label}:focus`, at: Date.now() });
      this.bridge.focusWindow(this.label);
    });
  startDragging = () => this.bridge.later(() => undefined);
  onMoved = (handler: (event: { payload: Point }) => void) => {
    const listener = (payload: Point) => handler({ payload });
    this.moved.push(listener);
    return Promise.resolve(() => {
      this.moved = this.moved.filter((candidate) => candidate !== listener);
    });
  };
  onScaleChanged = (handler: (event: { payload: { scaleFactor: number } }) => void) => {
    const listener = (payload: { scaleFactor: number }) => handler({ payload });
    this.scaleChanged.push(listener);
    return Promise.resolve(() => {
      this.scaleChanged = this.scaleChanged.filter((candidate) => candidate !== listener);
    });
  };
  onFocusChanged = (handler: (event: { payload: boolean }) => void) => {
    const listener = (payload: boolean) => handler({ payload });
    this.focusChanged.push(listener);
    return Promise.resolve(() => {
      this.focusChanged = this.focusChanged.filter((candidate) => candidate !== listener);
    });
  };

  /** Test hook: the OS moved focus to another window (or the desktop). */
  blurTo(other: string | null) {
    this.bridge.focusWindow(other);
  }

  /** Called by the bridge only; fires `onFocusChanged` like Windows would. */
  setFocused(focused: boolean) {
    if (this.focused === focused) return false;
    this.focused = focused;
    for (const listener of [...this.focusChanged]) listener(focused);
    return true;
  }
}

export class DockBridge {
  /** Round-trip time of every invoke and event delivery, in fake milliseconds. */
  latency = 0;
  /** Extra per-command round-trip time, e.g. a slow database write. */
  readonly commandDelay: Record<string, number> = {};
  /** Held primary button, read by `is_primary_mouse_button_pressed`. */
  primaryPressed = false;
  readonly calls: IpcCall[] = [];
  readonly events: EventRecord[] = [];
  readonly native: NativeStep[] = [];
  readonly toasts: { message: string; kind: string }[] = [];
  readonly consoleErrors: string[] = [];
  notes: NoteRecord[] = [];
  settings: AppSettings = { ...DEFAULT_SETTINGS };
  readonly windows = new Map<string, FakeWindow>();
  private listeners = new Map<string, Map<string, Map<EventHandler, (event: { payload: unknown }) => void>>>();
  private commands = new Map<string, CommandImpl>();
  /** Webview whose component is currently registering listeners. */
  private label = "dock";

  constructor() {
    this.reset();
  }

  // --- configuration ---------------------------------------------------------

  window(label: string, width = 104, height = 720): FakeWindow {
    let window = this.windows.get(label);
    if (!window) {
      window = new FakeWindow(label, { width, height }, this);
      this.windows.set(label, window);
    }
    return window;
  }

  /** Subsequent `listen` calls belong to this webview. */
  as(label: string) {
    this.label = label;
  }

  currentLabel() {
    return this.label;
  }

  /** Override or remove (`null`) a command implementation. */
  command(name: string, impl: CommandImpl | null) {
    if (impl) this.commands.set(name, impl);
    else this.commands.delete(name);
  }

  reset() {
    this.latency = 0;
    for (const key of Object.keys(this.commandDelay)) delete this.commandDelay[key];
    this.primaryPressed = false;
    this.calls.length = 0;
    this.events.length = 0;
    this.native.length = 0;
    this.toasts.length = 0;
    this.consoleErrors.length = 0;
    this.notes = [];
    this.settings = { ...DEFAULT_SETTINGS };
    this.listeners.clear();
    this.commands.clear();
    this.label = "dock";
    this.windows.clear();
    this.window("dock", 104, 720);
    this.window("dock-panel", 432, 720);
    this.window("main", 1200, 760);
    this.registerDefaults();
  }

  /** Run `fn` after the configured latency; rejections propagate like IPC errors. */
  later<T>(fn: () => T, extraDelay = 0): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      setTimeout(() => {
        try {
          resolve(fn());
        } catch (cause) {
          reject(cause);
        }
      }, this.latency + extraDelay);
    });
  }

  // --- plugin:event ----------------------------------------------------------

  listen = (event: string, handler: (event: { payload: unknown }) => void) => {
    const owner = this.label;
    let events = this.listeners.get(owner);
    if (!events) this.listeners.set(owner, (events = new Map()));
    let handlers = events.get(event);
    if (!handlers) events.set(event, (handlers = new Map()));
    const forwarder = (payload: unknown) => handler({ payload });
    handlers.set(forwarder, handler);
    return Promise.resolve(() => {
      handlers!.delete(forwarder);
    });
  };

  /** Global emit: every webview receives it, the sender included. */
  emit = (event: string, payload: unknown) =>
    this.later(() => {
      this.events.push({ target: null, event, payload, at: Date.now() });
      for (const target of [...this.listeners.keys()]) this.scheduleDelivery(target, event, payload);
    });

  emitTo = (target: string, event: string, payload: unknown) =>
    this.later(() => {
      this.events.push({ target, event, payload, at: Date.now() });
      this.scheduleDelivery(target, event, payload);
    });

  private scheduleDelivery(target: string, event: string, payload: unknown) {
    setTimeout(() => {
      const handlers = this.listeners.get(target)?.get(event);
      if (!handlers) return;
      for (const forwarder of [...handlers.keys()]) {
        try {
          forwarder(payload);
        } catch (cause) {
          this.consoleErrors.push(`handler ${event} threw ${String(cause)}`);
        }
      }
    }, 0);
  }

  /** Deliver a bridge event straight into one webview, bypassing IPC latency. */
  deliver(target: string, event: string, payload: unknown = null) {
    const handlers = this.listeners.get(target)?.get(event);
    for (const forwarder of [...(handlers?.keys() ?? [])]) forwarder(payload);
  }

  /** Whether a webview currently listens to an event, i.e. its view is mounted. */
  hasListener(target: string, event: string) {
    return (this.listeners.get(target)?.get(event)?.size ?? 0) > 0;
  }

  // --- core ------------------------------------------------------------------

  invoke = (command: string, args?: Record<string, unknown>) => {
    const call: IpcCall = { command, args, at: Date.now() };
    this.calls.push(call);
    const impl = this.commands.get(command);
    return this.later(() => {
      call.completedAt = Date.now();
      if (!impl) {
        // Event plugin commands are handled by the mocked `emit`/`listen`.
        if (command.startsWith("plugin:event|")) return undefined;
        const error = new Error(`command ${command} not found`);
        call.error = error;
        throw error;
      }
      try {
        const result = impl(args);
        if (result instanceof Promise) result.catch((cause) => (call.error = cause));
        return result;
      } catch (cause) {
        call.error = cause;
        throw cause;
      }
    }, this.commandDelay[command] ?? 0);
  };

  // --- native side effects the views rely on ---------------------------------

  /** Move the OS focus, firing `onFocusChanged` the way Windows would. */
  focusWindow(target: string | null) {
    let changed = false;
    for (const window of this.windows.values()) {
      changed = window.setFocused(window.label === target) || changed;
    }
    if (changed) this.native.push({ action: "focus", detail: target ?? "none", at: Date.now() });
  }

  private panelWindow() {
    return this.window("dock-panel");
  }

  private findNote(id: string) {
    const note = this.notes.find((candidate) => candidate.id === id && !candidate.deletedAtMs && !candidate.archivedAtMs);
    if (!note) throw Object.assign(new Error("note not found"), { code: "not_found" });
    return note;
  }

  private expectRevision(note: NoteRecord, expected: number) {
    if (note.revision !== expected) {
      throw Object.assign(new Error("the note was modified elsewhere"), { code: "revision_conflict", retryable: true });
    }
  }

  private registerDefaults() {
    const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

    this.commands.set("get_settings", () => copy(this.settings));
    this.commands.set("save_settings", (args) => {
      this.settings = { ...this.settings, ...((args?.settings as AppSettings | undefined) ?? {}), ...((args?.patch as Partial<AppSettings> | undefined) ?? {}) };
      void this.emit("settings-updated", copy(this.settings));
      return copy(this.settings);
    });
    this.commands.set("list_notes", () => copy(this.notes.filter((note) => !note.deletedAtMs && !note.archivedAtMs)));
    this.commands.set("create_note", (args) => {
      const input = args.input as { title: string; body: string; color: string; textDirection: NoteRecord["textDirection"] };
      const now = Date.now();
      const note: NoteRecord = {
        id: `note-${this.notes.length + 1}-${now}`,
        title: input.title,
        body: input.body,
        color: input.color,
        createdAtMs: now,
        updatedAtMs: now,
        archivedAtMs: null,
        deletedAtMs: null,
        sortKey: String(now),
        textDirection: input.textDirection,
        revision: 1,
      };
      this.notes.unshift(note);
      return copy(note);
    });
    this.commands.set("update_note", (args) => {
      const input = args.input as { id: string; expectedRevision: number; title: string; body: string; color: string };
      const note = this.findNote(input.id);
      this.expectRevision(note, input.expectedRevision);
      Object.assign(note, { title: input.title, body: input.body, color: input.color, updatedAtMs: Date.now(), revision: note.revision + 1 });
      return copy(note);
    });
    for (const command of ["delete_note", "archive_note"] as const) {
      this.commands.set(command, (args) => {
        const input = args.input as { id: string; expectedRevision: number };
        const note = this.findNote(input.id);
        this.expectRevision(note, input.expectedRevision);
        if (command === "delete_note") note.deletedAtMs = Date.now();
        else note.archivedAtMs = Date.now();
        note.revision += 1;
        return copy(note);
      });
    }
    this.commands.set("reorder_notes", (args) => {
      const ids = (args.input as { noteIds: string[] }).noteIds;
      const rank = new Map(ids.map((id, index) => [id, index]));
      this.notes.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    });
    this.commands.set("show_main_window", () => {
      this.window("main").visible = true;
      this.focusWindow("main");
    });
    this.commands.set("is_primary_mouse_button_pressed", () => this.primaryPressed);
    this.commands.set("show_main_notification", (args) => {
      this.toasts.push({ message: args?.message as string, kind: (args?.kind as string) ?? "info" });
    });

    // Native Dock panel choreography, mirroring `show_dock_panel` & friends in
    // `src-tauri/src/commands/system.rs`.
    this.commands.set("show_dock_panel", (args) => {
      const window = this.panelWindow();
      const staged = Math.round(DOCK_PANEL_STAGED_WIDTH * window.scale);
      const left = args?.anchorSide === "left";
      if (window.size.width !== staged) window.size.width = staged;
      window.position = { x: left ? 0 : MONITOR.size.width - staged, y: 180 };
      window.region = "full";
      window.visible = true;
      this.native.push({ action: "dock-panel:show", detail: "full", at: Date.now() });
      this.focusWindow("dock-panel");
      this.native.push({ action: "dock:raise", at: Date.now() });
    });
    this.commands.set("settle_dock_panel", (args) => {
      this.panelWindow().region = "settled";
      this.native.push({ action: "dock-panel:settle", detail: args?.anchorSide as string, at: Date.now() });
    });
    this.commands.set("prepare_dock_panel_animation", () => {
      this.panelWindow().region = "full";
      this.native.push({ action: "dock-panel:restage", at: Date.now() });
    });
    this.commands.set("hide_dock_panel", () => {
      const window = this.panelWindow();
      if (!window.visible) return;
      window.visible = false;
      window.region = "default";
      this.native.push({ action: "dock-panel:hide", at: Date.now() });
      if (window.focused) this.focusWindow(null);
    });
    this.commands.set("set_dock_hit_region", (args) => {
      this.native.push({ action: "dock:region", detail: `${(args?.regions as unknown[]).length} parts`, at: Date.now() });
    });
    this.commands.set("set_dock_panel_hit_region", (args) => {
      this.native.push({ action: "dock-panel:region", detail: `${(args?.regions as unknown[]).length} parts`, at: Date.now() });
    });
  }

  // --- assertion helpers -----------------------------------------------------

  callsTo(command: string) {
    return this.calls.filter((call) => call.command === command);
  }

  emitted(event: string) {
    return this.events.filter((record) => record.event === event);
  }

  steps(action: string) {
    return this.native.filter((step) => step.action === action);
  }
}

export const bridge = new DockBridge();

/** 1920x1080 at 100%: logical and physical coordinates coincide. */
export const MONITOR = {
  position: { x: 0, y: 0 },
  size: { width: 1920, height: 1080 },
  scaleFactor: 1,
};

class LogicalSize {
  constructor(
    public width: number,
    public height: number,
  ) {}
}
class LogicalPosition {
  constructor(
    public x: number,
    public y: number,
  ) {}
}
class PhysicalPosition {
  constructor(
    public x: number,
    public y: number,
  ) {}
}
class PhysicalSize {
  constructor(
    public width: number,
    public height: number,
  ) {}
}

// Modules handed to `vi.mock` factories. Each test file wires them up so the
// real `./bridge` helpers (`emitToPanel`, `listenOnWebview`, ...) stay in play.
export const tauriCore = () => ({ invoke: bridge.invoke, isTauri: () => true, convertFileSrc: (path: string) => path });
export const tauriEvent = () => ({ listen: bridge.listen, emit: bridge.emit, emitTo: bridge.emitTo });
export const tauriWindow = () => ({
  getCurrentWindow: () => bridge.window(bridge.currentLabel()),
  currentMonitor: () => bridge.later(() => MONITOR),
  primaryMonitor: () => bridge.later(() => MONITOR),
  monitorFromPoint: () => bridge.later(() => MONITOR),
  LogicalSize,
  LogicalPosition,
  PhysicalPosition,
  PhysicalSize,
});
export const tauriDpi = () => ({ LogicalSize, LogicalPosition, PhysicalPosition, PhysicalSize });
export const tauriWebviewWindow = () => ({
  WebviewWindow: {
    getByLabel: (label: string) => Promise.resolve(bridge.windows.has(label) ? bridge.window(label) : null),
  },
});

/**
 * Overrides for the `bridge.ts` module. Routing its three IPC helpers straight
 * into the bridge removes the dynamic `import()` that the real helpers perform
 * on every call, which Vitest does not reliably resolve to a mock from inside a
 * fake-timer callback once several views are mounted.
 */
export const bridgeOverrides = () => ({
  emitToPanel: (event: string, payload: unknown) => bridge.emitTo("dock-panel", event, payload),
  emitToDock: (event: string, payload: unknown) => bridge.emitTo("dock", event, payload),
  listenOnWebview: (event: string, handler: (payload: unknown) => void) => bridge.listen(event, ({ payload }) => handler(payload)),
});
