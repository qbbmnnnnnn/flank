// Lightweight cross-webview contract between the Dock rail and the Dock panel.
// Notes use the same persisted record shape as the main library.

import type { NoteRecord } from "../../contracts/note";

export type Note = NoteRecord;

// Built-in and user colors both resolve through the shared `--note-*` properties.
export { noteColorCss } from "../../services/noteColorService";

export type AnchorSide = "left" | "right";

export interface DockPanelOpenPayload {
  /** `null` when opening a brand-new note editor. */
  note: Note | null;
  anchorSide: AnchorSide;
  /** Start a new-note editor (rail's "add" action). */
  isNew: boolean;
  /** The note is already open; the panel should toggle preview/edit. */
  sameNote: boolean;
  /** A Dock-only usage guide that must never be persisted or edited. */
  isPlaceholder?: boolean;
  /** Current rail width in logical pixels so the panel can offset its paper to sit beside the rail. */
  dockRailWidth: number;
}

export interface DockPanelSavePayload {
  note: Note;
  /** True on the first save of a brand-new note. */
  isNew: boolean;
}

export interface DockPanelDiscardPayload {
  noteId: string;
  requestId: string;
}

export interface DockPanelDiscardedPayload {
  requestId: string;
}

export interface DockReloadRequest {
  requestId: string;
}

export interface DockReloadResult extends DockReloadRequest {
  label: string;
  ready: boolean;
}

export interface DockRailResizePayload {
  railWidth: number;
}

export interface DockPanelPinRequestPayload {
  note: Note;
  mode: "preview" | "edit";
  /** Card top-left offset inside `dock-panel` in CSS logical pixels. */
  cardOffsetX: number;
  cardOffsetY: number;
  width: number;
  height: number;
}

export interface PinnedPanelInitPayload {
  note: Note;
  mode: "preview" | "edit";
  anchorSide: AnchorSide;
}

export interface PinnedPanelNotePayload {
  noteId: string;
}

export interface PinnedPanelFocusPayload {
  noteId: string;
  focused: boolean;
}

export interface PinnedPanelToggleModePayload {
  note: Note;
}

export interface PinnedPanelVisibilityPayload {
  visible: boolean;
  anchorSide: AnchorSide;
}

export function pinnedWindowLabel(noteId: string): string {
  const safe = noteId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `pinned-${safe || "note"}`;
}

export const DOCK_BRIDGE = {
  open: "dock-panel:open",
  close: "dock-panel:close",
  save: "dock-panel:save",
  discard: "dock-panel:discard",
  discarded: "dock-panel:discarded",
  blurred: "dock-panel:blurred",
  /** The panel regained focus; the rail drops any close a blur had scheduled. */
  focused: "dock-panel:focused",
  requestClose: "dock-panel:request-close",
  pinRequest: "dock-panel:pin-request",
  pinnedReady: "pinned-panel:ready",
  pinnedInit: "pinned-panel:init",
  pinnedToggleMode: "pinned-panel:toggle-mode",
  pinnedFocus: "pinned-panel:focus",
  pinnedUnpin: "pinned-panel:unpin",
  pinnedVisibility: "pinned-panel:visibility",
  createNote: "dock:create-note",
  hidden: "dock:hidden",
  shown: "dock:shown",
  railResize: "dock:rail-resize",
  nativePointer: "dock:native-pointer",
  menuClosed: "dock:menu-closed",
  reloadRequested: "dock:reload-requested",
  reloadPrepare: "dock-panel:reload-prepare",
  reloadResult: "dock-panel:reload-result",
  reloadCancel: "dock-panel:reload-cancel",
} as const;

export function isTauriRuntime(): boolean {
  return "__TAURI_INTERNALS__" in window;
}

export function isMacOS(): boolean {
  return /Macintosh|Mac OS X/i.test(window.navigator.userAgent);
}

export async function emitToWindow<T>(label: string, event: string, payload: T): Promise<void> {
  if (!isTauriRuntime()) return;
  const { emitTo } = await import("@tauri-apps/api/event");
  await emitTo(label, event, payload);
}

export async function emitToPanel<T>(event: string, payload: T): Promise<void> {
  await emitToWindow("dock-panel", event, payload);
}

export async function emitToDock<T>(event: string, payload: T): Promise<void> {
  await emitToWindow("dock", event, payload);
}

export async function listenOnWebview<T>(
  event: string,
  handler: (payload: T) => void,
): Promise<(() => void) | undefined> {
  if (!isTauriRuntime()) return undefined;
  const [{ listen }, { getCurrentWindow }] = await Promise.all([
    import("@tauri-apps/api/event"),
    import("@tauri-apps/api/window"),
  ]);
  const label = getCurrentWindow().label;
  return listen<T>(event, (eventPayload) => handler(eventPayload.payload), { target: label });
}
