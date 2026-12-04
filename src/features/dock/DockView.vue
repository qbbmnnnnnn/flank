<script setup lang="ts">
import { t } from '../../services/i18n';
import { guideCopy } from './guide';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { gsap } from "gsap";
import { Minimize2, Plus, Settings } from "lucide-vue-next";
import type Sortable from "sortablejs";
import { showNotification as showToast, showNotification as showLocalToast } from "../../services/notificationService";
import { dockLayout, type DockSize } from "./layout";
import { observeDockHitRegion, type DockHitRegionController } from "./hitRegion";

import type { AppSettings } from "../../contracts/app";
import { appService } from "../../services/appService";
import { noteService } from "../../services/noteService";
import {
  DOCK_BRIDGE,
  emitToPanel,
  emitToWindow,
  isMacOS,
  isTauriRuntime,
  listenOnWebview,
  pinnedWindowLabel,
  type DockPanelDiscardedPayload,
  type DockPanelPinRequestPayload,
  type DockPanelSavePayload,
  type DockReloadResult,
  type Note,
  type PinnedPanelFocusPayload,
  type PinnedPanelInitPayload,
  type PinnedPanelNotePayload,
} from "./bridge";
import { notePaperStyle } from "../../services/noteColorService";
import { createNoteSortable, moveItem } from "../notes/sortable";

const reloadMarker = "flank:dock-reload";
const arrivingFromReload = isTauriRuntime() && sessionStorage.getItem(reloadMarker) === "1";
const waitingForReloadReveal = ref(arrivingFromReload && !isReducedMotion());
const root = ref<HTMLElement | null>(null);
const noteList = ref<HTMLElement | null>(null);
const macOS = isMacOS();
const side = ref<"left" | "right">("right");
const screenHeight = ref(1080);
const previewNow = Date.now();
const previewNotes: Note[] = [
  ["idea", "今日灵感", "lemon", "让工具像家具一样安静，像朋友一样及时。\n\n☐ 调整首页留白\n☐ 试试侧边吸附\n☑ 完成窗口原型"],
  ["todo", "产品待办", "peach", "## 高优先级\n\n- 纵向 Dock 动效\n- 便签快速唤起\n- 本地自动保存"],
  ["reading", "阅读清单", "mint", "这个月想读：\n\n《设计中的设计》\n《毫无意义的工作》\n《制造消费者》"],
].map(([id, title, color, body], index) => ({
  id, title, color: color as Note["color"], body,
  createdAtMs: previewNow - index * 86400000,
  updatedAtMs: previewNow - index * 3600000,
  archivedAtMs: null, deletedAtMs: null,
  sortKey: String(index), textDirection: "automatic", revision: 1,
}));
const notes = ref<Note[]>(isTauriRuntime() ? [] : previewNotes);
const GUIDE_NOTE_ID = "__flank_dock_guide__";
const guideNote = computed<Note>(() => ({
  id: GUIDE_NOTE_ID,
  ...guideCopy(),
  color: "lemon",
  createdAtMs: 0,
  updatedAtMs: 0,
  archivedAtMs: null,
  deletedAtMs: null,
  sortKey: "",
  textDirection: "automatic",
  revision: 0,
}));
const displayNotes = computed(() => notes.value.length > 0 ? notes.value : [guideNote.value]);

const controlsVisible = ref(false);
const actionNote = ref<string | null>(null);
const peekNote = ref<string | null>(null);
const settingsSelected = ref(false);
const dockCollapsed = ref(false);
const dockTransitioning = ref(false);
/** The launcher was pressed while the collapse was still finishing: expand once it lands. */
let expandRequested = false;
const collapsedDragging = ref(false);
const collapsedLauncher = ref<HTMLButtonElement | null>(null);
const canScrollUp = ref(false);
const canScrollDown = ref(false);
const sorting = ref(false);


// Panel coordination state (the rail is the only controller of the panel window).
const panelOpen = ref(false);
const activeNoteId = ref<string | null>(null);
const isNewNotePending = ref(false);
const pinnedNoteIds = ref<string[]>([]);
const isPinned = (id: string) => pinnedNoteIds.value.includes(id);

let context: gsap.Context | undefined;
let media: gsap.MatchMedia | undefined;

let settingsSelectedTimer: number | undefined;
let controlsHideTimer: number | undefined;
let controlsTimeline: gsap.core.Timeline | undefined;
let noteListObserver: ResizeObserver | undefined;
/** Owns the Windows window region; refreshed explicitly after entrance animations. */
let hitRegion: DockHitRegionController | undefined;
let pendingCloseTimer: number | undefined;
let contextMenuOpen = false;
let reloadingDock = false;
let pinTransfers = 0;
let unlistenReloadRequested: (() => void) | undefined;
let unlistenMenuClosed: (() => void) | undefined;
let receiveReloadResult: ((result: DockReloadResult) => void) | undefined;
let unlistenReloadResult: (() => void) | undefined;
let unlistenPanelSave: (() => void) | undefined;
let unlistenPanelDiscarded: (() => void) | undefined;
let unlistenPanelBlurred: (() => void) | undefined;
let unlistenPanelFocused: (() => void) | undefined;
let unlistenPanelRequestClose: (() => void) | undefined;
let unlistenPanelPinRequest: (() => void) | undefined;
let unlistenPinnedReady: (() => void) | undefined;
let unlistenPinnedFocus: (() => void) | undefined;
let unlistenPinnedUnpin: (() => void) | undefined;
let unlistenCreateNote: (() => void) | undefined;
let unlistenDockHidden: (() => void) | undefined;
let unlistenDockShown: (() => void) | undefined;
let unlistenNativePointer: (() => void) | undefined;
let panelToken = 0;
let suppressBlurUntil = 0;
let focusedPinnedId: string | null = null;
let lastFocusedPinned: { noteId: string; blurredAt: number } | null = null;
const pendingPinnedInits = new Map<string, PinnedPanelInitPayload>();
const pinnedReadyWaiters = new Map<string, () => void>();
const hoverTimers = new Map<string, number>();
const quickSetters = new Map<HTMLElement, { x: (value: number) => void; scaleX: (value: number) => void; scaleY: (value: number) => void }>();
let railMoveFrame: number | undefined;
let pendingRailMove: { clientY: number; hovered: HTMLElement | null } | undefined;
let nativeRailActive = false;
let nativeHoveredNoteId: string | null = null;
let nativePressedNoteId: string | null = null;
let nativeClickTimer: number | undefined;
let lastDomClick = { noteId: "", at: 0 };
const pendingDiscards = new Map<string, { resolve: () => void; reject: (cause: Error) => void; timer: number }>();
/** Notes with an archive / delete in flight. A second click on one of them is ignored. */
const mutatingNotes = new Set<string>();

type DockNativePointerEvent = { phase: "enter" | "move" | "leave" | "down" | "up"; x: number; y: number; primaryPressed: boolean };
type DockPlacement = { side: "left" | "right"; screenHeight: number; scaleFactor: number };

const compact = computed(() => screenHeight.value <= 800);
const visibleCount = ref(5);
const dockSize = ref<DockSize>("medium");
const layout = computed(() => dockLayout(displayNotes.value.length, visibleCount.value, screenHeight.value, dockSize.value));
const listTargetHeight = computed(() => layout.value.listHeight);
const peekScale = computed(() => layout.value.scale);
let layoutQueue = Promise.resolve();
/** True while a resize pass is queued but not started; later requests join it. */
let resizeQueued = false;
/** Deferred DPI sync when `onScaleChanged` arrives mid-drag or mid-collapse/expand. */
let scaleRefreshPending = false;
let unlistenScale: (() => void) | undefined;
let unlistenSettings: (() => void) | undefined;
let unlistenNotesChanged: (() => void) | undefined;
let noteSortable: Sortable | undefined;
/** Whether Sortable currently exists for the `< 2 notes` rule, so reloads do not rebuild it. */
let sortableEnabled = false;
/** Set on unmount: late continuations of reloads and resizes must not touch dead state. */
let disposed = false;
let dragEndedAt = 0;
/** A reorder is being saved; note reloads wait for it instead of flashing the old order. */
let reorderInFlight = false;
let reloadPending = false;
const COLLAPSED_DOCK_SIZE = 40;
const COLLAPSED_DRAG_THRESHOLD = 4;

async function loadDockNotes() {
  if (!isTauriRuntime()) return;
  // A reload that starts or lands while a reorder is being saved would show the
  // old order for a moment. Defer it; the reorder flushes it when it finishes.
  if (reorderInFlight) {
    reloadPending = true;
    return;
  }
  try {
    const fresh = await noteService.list({ scope: "active", query: "" });
    if (reorderInFlight || disposed) {
      reloadPending = !disposed;
      return;
    }
    notes.value = fresh;
    if (notes.value.length > 0 && activeNoteId.value === GUIDE_NOTE_ID) await closePanel();
    const activeIds = new Set(fresh.map((item) => item.id));
    for (const pinnedId of [...pinnedNoteIds.value]) {
      if (!activeIds.has(pinnedId)) void unpinNote(pinnedId);
    }
    await nextTick();
    setupQuickSetters();
    applyPinnedRestTransforms();
    setupNoteSortable();
    updateScrollEdges();
  } catch {
    showLocalToast(t('无法读取本地便签'), "error");
  }
}

async function applyDockSettings(settings: AppSettings) {
  const sideChanged = side.value !== settings.dockSide;
  visibleCount.value = settings.dockVisibleCount;
  side.value = settings.dockSide;
  dockSize.value = settings.dockSize;
  // A collapsed Dock is a 40px window on one screen edge; follow the new edge
  // now instead of jumping there on the next expand.
  if (dockCollapsed.value && sideChanged) await placeCollapsedDock();
  await resizeDock();
  if (sideChanged && !dockCollapsed.value) {
    await nextTick();
    resetRail();
  }
}

function applyPlacementMetrics(placement: DockPlacement | null | undefined) {
  if (placement && Number.isFinite(placement.screenHeight) && placement.screenHeight > 0) {
    screenHeight.value = placement.screenHeight;
  }
}

function syncDockForScaleChange() {
  if (disposed || reloadingDock) return;
  if (dockTransitioning.value || collapsedDragging.value) {
    scaleRefreshPending = true;
    return;
  }
  scaleRefreshPending = false;
  if (dockCollapsed.value) void placeCollapsedDock();
  else void resizeDock();
}

function resizeDock(force = false) {
  if (reloadingDock || ((dockCollapsed.value || dockTransitioning.value) && !force)) return layoutQueue;
  // A pass reads the layout when it runs, so one queued pass serves every
  // request made before it starts: a burst of setting changes resizes once.
  if (resizeQueued) return layoutQueue;
  resizeQueued = true;
  layoutQueue = layoutQueue.then(async () => {
    // Let the rest of this burst of events land first, so one pass serves them all.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    resizeQueued = false;
    if (disposed || ((dockCollapsed.value || dockTransitioning.value) && !force)) return;
    if (!isTauriRuntime()) return;
    const placement = await invokeTauri<DockPlacement>("resize_and_snap_dock", {
      anchorSide: side.value,
      logicalWidth: layout.value.railWidth,
      logicalHeight: layout.value.windowHeight,
    });
    applyPlacementMetrics(placement);
    hitRegion?.refresh();
    await emitToPanel(DOCK_BRIDGE.railResize, { railWidth: layout.value.railWidth });
  }).catch((error) => console.error("Unable to size Dock", error));
  return layoutQueue;
}

function displayTitle(title: string) {
  const chars = Array.from(title);
  return chars.length > 5 ? `${chars.slice(0, 5).join("")}…` : title;
}

function isReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function inward() {
  return side.value === "left" ? 1 : -1;
}

/**
 * Make sure every tab has a `quickTo` setter. Incremental: tabs that already
 * have one keep it, so the autosave-driven rebuilds never restart hover tweens.
 */
function setupQuickSetters() {
  // A drag owns the transforms until it ends (`onStart` cleared the setters).
  if (sorting.value) return;
  const tabs = [...(root.value?.querySelectorAll<HTMLElement>(".note-tab") ?? [])];
  const live = new Set<HTMLElement>(tabs);
  for (const element of [...quickSetters.keys()]) if (!live.has(element)) quickSetters.delete(element);
  for (const item of tabs) {
    if (quickSetters.has(item)) continue;
    quickSetters.set(item, {
      x: gsap.quickTo(item, "x", { duration: isReducedMotion() ? 0 : .34, ease: "power3.out" }),
      scaleX: gsap.quickTo(item, "scaleX", { duration: isReducedMotion() ? 0 : .34, ease: "power3.out" }),
      scaleY: gsap.quickTo(item, "scaleY", { duration: isReducedMotion() ? 0 : .34, ease: "power3.out" }),
    });
  }
}

async function getDockWindow() {
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    return getCurrentWindow();
  } catch {
    return null;
  }
}

async function updateDisplayMetrics(monitor?: { size: { height: number }; scaleFactor: number } | null) {
  try {
    const resolved = monitor ?? await (await import("@tauri-apps/api/window")).currentMonitor();
    if (resolved) screenHeight.value = resolved.size.height / resolved.scaleFactor;
  } catch {
    screenHeight.value = window.screen?.height || 1080;
  }
}

// ---------------------------------------------------------------------------
// Panel window control (native show/hide + cross-webview events)
// ---------------------------------------------------------------------------

async function invokeTauri<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  if (!("__TAURI_INTERNALS__" in window)) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<T>(command, args);
  } catch (error) {
    console.error(`Flank Dock command failed: ${command}`, error);
    return null;
  }
}

async function showDockPanel(anchorSide: "left" | "right") {
  if (!("__TAURI_INTERNALS__" in window)) {
    showLocalToast(t('便签面板需在桌面应用中查看'), "info");
    return;
  }
  await invokeTauri("show_dock_panel", { anchorSide });
}

function hideDockPanel() {
  void invokeTauri("hide_dock_panel");
}

async function openNote(note: Note) {
  if (reloadingDock) return;
  const isPlaceholder = note.id === GUIDE_NOTE_ID;
  if (!isPlaceholder && isPinned(note.id)) {
    if (panelOpen.value) await closePanel();
    const wasAlreadyFocused =
      focusedPinnedId === note.id ||
      (lastFocusedPinned?.noteId === note.id && Date.now() - lastFocusedPinned.blurredAt < 450);
    focusedPinnedId = note.id;
    lastFocusedPinned = null;
    await invokeTauri("focus_pinned_note_window", { noteId: note.id });
    if (wasAlreadyFocused) {
      await emitToWindow(pinnedWindowLabel(note.id), DOCK_BRIDGE.pinnedToggleMode, { note });
    }
    return;
  }

  if (panelOpen.value && activeNoteId.value === note.id) {
    // Persisted notes toggle preview/edit; the Dock-only guide stays read-only.
    suppressBlurUntil = Date.now() + 260;
    window.clearTimeout(pendingCloseTimer);
    await showDockPanel(side.value);
    await emitToPanel(DOCK_BRIDGE.open, { note, anchorSide: side.value, isNew: false, sameNote: true, isPlaceholder, dockRailWidth: layout.value.railWidth });
    return;
  }

  panelOpen.value = true;
  activeNoteId.value = note.id;
  isNewNotePending.value = false;
  focusedPinnedId = null;
  lastFocusedPinned = null;
  suppressBlurUntil = Date.now() + 260;
  window.clearTimeout(pendingCloseTimer);
  panelToken += 1;
  await showDockPanel(side.value);
  await emitToPanel(DOCK_BRIDGE.open, { note, anchorSide: side.value, isNew: false, sameNote: false, isPlaceholder, dockRailWidth: layout.value.railWidth });
}

async function toggleNewNote() {
  if (isNewNotePending.value) {
    await closePanel();
    return;
  }
  await createNote();
}

async function createNote() {
  if (reloadingDock) return;
  if (isNewNotePending.value) {
    window.clearTimeout(pendingCloseTimer);
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const panel = await WebviewWindow.getByLabel("dock-panel");
    if (panel && !(await panel.isFocused())) await panel.setFocus();
    return;
  }
  panelOpen.value = true;
  activeNoteId.value = null;
  isNewNotePending.value = true;
  focusedPinnedId = null;
  lastFocusedPinned = null;
  suppressBlurUntil = Date.now() + 260;
  window.clearTimeout(pendingCloseTimer);
  panelToken += 1;
  await showDockPanel(side.value);
  await emitToPanel(DOCK_BRIDGE.open, { note: null, anchorSide: side.value, isNew: true, sameNote: false, isPlaceholder: false, dockRailWidth: layout.value.railWidth });
}

async function closePanel(immediate = false) {
  if (reloadingDock || !panelOpen.value) return;
  window.clearTimeout(pendingCloseTimer);
  suppressBlurUntil = Date.now() + 260;
  panelOpen.value = false;
  activeNoteId.value = null;
  isNewNotePending.value = false;
  resetRail();
  panelToken += 1;
  const token = panelToken;
  await emitToPanel(DOCK_BRIDGE.close, immediate ? { immediate: true } : null);
  if (immediate) {
    hideDockPanel();
    return;
  }
  // Give the panel's exit animation time to run before hiding the native window.
  window.setTimeout(() => {
    if (!reloadingDock && panelToken === token) hideDockPanel();
  }, 240);
}

async function onPanelPinRequest(payload: DockPanelPinRequestPayload) {
  if (reloadingDock) return;
  pinTransfers += 1;
  try {
    await pinNote(payload);
  } finally {
    pinTransfers -= 1;
  }
}

async function pinNote(payload: DockPanelPinRequestPayload) {
  const note = payload.note;
  if (!note || note.id === GUIDE_NOTE_ID) return;
  const index = notes.value.findIndex((item) => item.id === note.id);
  if (index === -1) notes.value.unshift(note);
  else notes.value[index] = note;
  if (!isPinned(note.id)) {
    pinnedNoteIds.value = [...pinnedNoteIds.value, note.id];
  }
  focusedPinnedId = note.id;
  lastFocusedPinned = null;
  const initPayload: PinnedPanelInitPayload = {
    note,
    mode: payload.mode,
    anchorSide: side.value,
  };
  pendingPinnedInits.set(note.id, initPayload);

  const readyPromise = new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      pinnedReadyWaiters.delete(note.id);
      resolve();
    };
    const timer = window.setTimeout(finish, 350);
    pinnedReadyWaiters.set(note.id, finish);
  });

  if (isTauriRuntime()) {
    await invokeTauri<string>("open_pinned_note_window", {
      noteId: note.id,
      mode: payload.mode,
      anchorSide: side.value,
      cardOffsetX: payload.cardOffsetX,
      cardOffsetY: payload.cardOffsetY,
      logicalWidth: payload.width,
      logicalHeight: payload.height,
    });
    await readyPromise;
    // If the window already existed before this request, deliver init directly.
    if (pendingPinnedInits.has(note.id)) {
      pendingPinnedInits.delete(note.id);
      await emitToWindow(pinnedWindowLabel(note.id), DOCK_BRIDGE.pinnedInit, initPayload);
    }
  } else {
    pinnedReadyWaiters.get(note.id)?.();
    pendingPinnedInits.delete(note.id);
  }

  await closePanel(true);
  await nextTick();
  setupQuickSetters();
  applyPinnedRestTransforms();
  hitRegion?.refresh();
}

async function onPinnedReady(payload: PinnedPanelNotePayload) {
  const initPayload = pendingPinnedInits.get(payload.noteId);
  if (!initPayload) return;
  pendingPinnedInits.delete(payload.noteId);
  await emitToWindow(pinnedWindowLabel(payload.noteId), DOCK_BRIDGE.pinnedInit, initPayload);
  pinnedReadyWaiters.get(payload.noteId)?.();
}

function onPinnedFocus(payload: PinnedPanelFocusPayload) {
  if (!isPinned(payload.noteId)) return;
  if (payload.focused) {
    focusedPinnedId = payload.noteId;
    lastFocusedPinned = null;
  } else if (focusedPinnedId === payload.noteId) {
    focusedPinnedId = null;
    lastFocusedPinned = { noteId: payload.noteId, blurredAt: Date.now() };
  }
}

async function unpinNote(noteId: string) {
  pendingPinnedInits.delete(noteId);
  pinnedReadyWaiters.get(noteId)?.();
  if (focusedPinnedId === noteId) focusedPinnedId = null;
  if (lastFocusedPinned?.noteId === noteId) lastFocusedPinned = null;
  if (isPinned(noteId)) {
    pinnedNoteIds.value = pinnedNoteIds.value.filter((id) => id !== noteId);
  }
  await invokeTauri("close_pinned_note_window", { noteId });
  await nextTick();
  resetRail();
  hitRegion?.refresh();
}

async function hidePinnedWindowsForCollapse() {
  if (pinnedNoteIds.value.length === 0) return;
  await Promise.all(
    pinnedNoteIds.value.map((noteId) =>
      emitToWindow(pinnedWindowLabel(noteId), DOCK_BRIDGE.pinnedVisibility, {
        visible: false,
        anchorSide: side.value,
      }),
    ),
  );
  if (!isReducedMotion()) await delay(160);
  await invokeTauri("hide_all_pinned_note_windows");
}

async function restorePinnedWindows() {
  if (pinnedNoteIds.value.length === 0) return;
  const activeIds = new Set(notes.value.map((item) => item.id));
  const deadIds = pinnedNoteIds.value.filter((id) => !activeIds.has(id));
  for (const deadId of deadIds) {
    await invokeTauri("close_pinned_note_window", { noteId: deadId });
  }
  if (deadIds.length > 0) {
    pinnedNoteIds.value = pinnedNoteIds.value.filter((id) => activeIds.has(id));
  }
  if (pinnedNoteIds.value.length === 0) return;
  await invokeTauri("show_pinned_note_windows", { noteIds: [...pinnedNoteIds.value] });
  await Promise.all(
    pinnedNoteIds.value.map((noteId) =>
      emitToWindow(pinnedWindowLabel(noteId), DOCK_BRIDGE.pinnedVisibility, {
        visible: true,
        anchorSide: side.value,
      }),
    ),
  );
  await nextTick();
  setupQuickSetters();
  applyPinnedRestTransforms();
  hitRegion?.refresh();
}

function onPanelSave(payload: DockPanelSavePayload) {
  const index = notes.value.findIndex((item) => item.id === payload.note.id);
  if (index === -1) notes.value.unshift(payload.note);
  else notes.value[index] = payload.note;
  const completedPendingNote = payload.isNew && isNewNotePending.value;
  if (payload.isNew) isNewNotePending.value = false;
  // Only the note the panel is still showing may become the active tab: a save
  // that lands after the user switched elsewhere must not move the highlight.
  if (panelOpen.value && (activeNoteId.value === payload.note.id || (completedPendingNote && activeNoteId.value === null))) {
    activeNoteId.value = payload.note.id;
  }
  nextTick(() => {
    setupQuickSetters();
    applyPinnedRestTransforms();
    setupNoteSortable();
    updateScrollEdges();
  });
}

function onPanelDiscarded(payload: DockPanelDiscardedPayload) {
  const pending = pendingDiscards.get(payload.requestId);
  if (!pending) return;
  window.clearTimeout(pending.timer);
  pendingDiscards.delete(payload.requestId);
  pending.resolve();
}

async function prepareOpenNoteMutation(note: Note): Promise<Note> {
  const openInEphemeral = panelOpen.value && activeNoteId.value === note.id;
  const openInPinned = isPinned(note.id);
  if (!openInEphemeral && !openInPinned) return note;

  const targetLabel = openInPinned ? pinnedWindowLabel(note.id) : "dock-panel";
  const requestId = crypto.randomUUID();
  const discarded = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pendingDiscards.delete(requestId);
      reject(new Error("dock panel discard timed out"));
    }, 3000);
    pendingDiscards.set(requestId, { resolve, reject, timer });
  });

  try {
    await emitToWindow(targetLabel, DOCK_BRIDGE.discard, { noteId: note.id, requestId });
    await discarded;
  } catch (cause) {
    const pending = pendingDiscards.get(requestId);
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingDiscards.delete(requestId);
    }
    throw cause;
  }

  // A save may already have been executing when discard was requested. Read
  // back its final revision so the following optimistic mutation cannot use
  // the stale revision held by the rail.
  const persisted = await noteService.list({ scope: "active", query: "" });
  const current = persisted.find((item) => item.id === note.id);
  if (!current) throw new Error("note no longer exists");
  return current;
}

function onPanelBlurred() {
  if (contextMenuOpen || reloadingDock || Date.now() < suppressBlurUntil) return;
  if (!panelOpen.value) return;
  window.clearTimeout(pendingCloseTimer);
  pendingCloseTimer = window.setTimeout(() => void closePanel(), 180);
}

/** Focus came back before the blur grace period ran out (a quick Alt-Tab): keep the panel. */
function onPanelFocused() {
  if (!panelOpen.value) return;
  window.clearTimeout(pendingCloseTimer);
}

function onPanelRequestClose() {
  void closePanel();
}

// ---------------------------------------------------------------------------
// Rail interaction
// ---------------------------------------------------------------------------

function updateScrollEdges() {
  const list = noteList.value;
  if (!list) return;
  const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
  canScrollUp.value = list.scrollTop > 2;
  canScrollDown.value = maxScroll - list.scrollTop > 2;
}

function findTab(id: string) {
  return root.value?.querySelector<HTMLElement>(`.note-tab[data-id="${id}"]`) ?? null;
}

function queueRailMove(clientY: number, hovered: HTMLElement | null) {
  if (sorting.value) return;
  showControls();
  pendingRailMove = { clientY, hovered };
  if (railMoveFrame !== undefined) return;
  railMoveFrame = window.requestAnimationFrame(flushRailMove);
}

function onRailMove(event: PointerEvent) {
  const hovered = (event.target as HTMLElement).closest<HTMLElement>(".note-tab");
  if (!macOS) {
    // Windows keeps the original synchronous pointermove update path.
    if (sorting.value) return;
    showControls();
    pendingRailMove = { clientY: event.clientY, hovered };
    flushRailMove();
    return;
  }
  queueRailMove(event.clientY, hovered);
}

function restTabTransform(id: string | undefined) {
  const peek = peekScale.value;
  const direction = inward();
  if (id && isPinned(id)) {
    return { x: 24 * peek * direction, scale: 1.08 };
  }
  if (id && id === activeNoteId.value) {
    return { x: 20 * peek * direction, scale: 1 };
  }
  return { x: 0, scale: 1 };
}

function applyPinnedRestTransforms() {
  if (sorting.value) return;
  root.value?.querySelectorAll<HTMLElement>(".note-tab").forEach((tab) => {
    const id = tab.dataset.id;
    if (!id || (!isPinned(id) && id !== activeNoteId.value)) return;
    const rest = restTabTransform(id);
    quickSetters.get(tab)?.scaleX(rest.scale);
    quickSetters.get(tab)?.scaleY(rest.scale);
    quickSetters.get(tab)?.x(rest.x);
  });
}

function flushRailMove() {
  railMoveFrame = undefined;
  const move = pendingRailMove;
  pendingRailMove = undefined;
  if (!move || sorting.value) return;
  const direction = inward();
  const peek = peekScale.value;
  const hovered = move.hovered;
  const tabs = [...(root.value?.querySelectorAll<HTMLElement>(".note-tab") ?? [])];
  let nearest: HTMLElement | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const tab of tabs) {
    const id = tab.dataset.id;
    const pinned = Boolean(id && isPinned(id));
    const rect = tab.getBoundingClientRect();
    const distance = Math.abs(move.clientY - (rect.top + rect.height / 2));
    const influence = gsap.utils.clamp(0, 1, 1 - distance / (132 * peek));
    const baseScale = 1 + influence * .14;
    const scale = pinned ? Math.max(1.08, baseScale) : baseScale;
    let x = gsap.utils.mapRange(0, 1, 0, 24 * peek * direction, influence);
    if (id === activeNoteId.value) x += 20 * peek * direction;
    else if (pinned) {
      const pinnedPull = (24 + influence * 10) * peek * direction;
      x = direction > 0 ? Math.max(x, pinnedPull) : Math.min(x, pinnedPull);
    }
    if (tab === hovered && id) {
      x = gsap.utils.mapRange(0, 1, 0, 4 * peek * direction, influence);
      x += (actionNote.value === id ? 42 : 20) * peek * direction;
    }
    quickSetters.get(tab)?.scaleX(scale);
    quickSetters.get(tab)?.scaleY(scale);
    quickSetters.get(tab)?.x(x);
    if (distance < nearestDistance) {
      nearest = tab;
      nearestDistance = distance;
    }
  }
  tabs.forEach((tab) => tab.classList.toggle("nearest", tab === nearest && nearestDistance < 58 * peek));
}

function resetRail() {
  actionNote.value = null;
  peekNote.value = null;
  root.value?.querySelectorAll<HTMLElement>(".note-tab").forEach((tab) => {
    const rest = restTabTransform(tab.dataset.id);
    quickSetters.get(tab)?.scaleX(rest.scale);
    quickSetters.get(tab)?.scaleY(rest.scale);
    quickSetters.get(tab)?.x(rest.x);
    tab.classList.remove("nearest");
  });
}

function beginHover(note: Note) {
  if (sorting.value) return;
  window.clearTimeout(hoverTimers.get(note.id));
  peekNote.value = note.id;
  const tab = findTab(note.id);
  if (tab) {
    const targetX = isPinned(note.id) ? 24 : 20;
    quickSetters.get(tab)?.x(targetX * peekScale.value * inward());
  }
  if (note.id === GUIDE_NOTE_ID) return;
  const timer = window.setTimeout(() => {
    if (peekNote.value !== note.id) return;
    actionNote.value = note.id;
    const current = findTab(note.id);
    if (current) quickSetters.get(current)?.x(42 * peekScale.value * inward());
  }, 1000);
  hoverTimers.set(note.id, timer);
}

function endHover(note: Note) {
  window.clearTimeout(hoverTimers.get(note.id));
  if (sorting.value) return;
  if (peekNote.value === note.id) peekNote.value = null;
  if (actionNote.value === note.id) actionNote.value = null;
  const tab = findTab(note.id);
  if (tab) {
    const rest = restTabTransform(note.id);
    quickSetters.get(tab)?.scaleX(rest.scale);
    quickSetters.get(tab)?.scaleY(rest.scale);
    quickSetters.get(tab)?.x(rest.x);
  }
}

function controlElements() {
  const scope = root.value;
  const controls = scope?.querySelector<HTMLElement>(".rail-controls:not(.rail-controls-top)") ?? null;
  const collapse = scope?.querySelector<HTMLElement>(".rail-controls-top") ?? null;
  return {
    collapse,
    collapseAction: collapse?.querySelector<HTMLElement>(":scope > button") ?? null,
    controls,
    actions: [...(controls?.querySelectorAll<HTMLElement>(":scope > button") ?? [])],
  };
}

function buildControlsTimeline() {
  const { collapse, collapseAction, controls, actions } = controlElements();
  controlsTimeline?.kill();
  gsap.killTweensOf([collapse, collapseAction, controls, ...actions]);
  const duration = isReducedMotion() ? 0 : .42;
  const startAt = isReducedMotion() ? 0 : .08;
  const settled = () => hitRegion?.setControlsAnimating(false);
  controlsTimeline = gsap.timeline({ paused: true, defaults: { overwrite: "auto" }, onComplete: settled, onReverseComplete: settled })
    .fromTo([collapse, controls], { autoAlpha: 0, x: 18 * -inward() }, { autoAlpha: 1, x: 0, duration: duration * .55, ease: "power2.out" }, 0)
    // Add/settings enter from top to bottom and leave in the reverse direction.
    .fromTo(actions, { autoAlpha: 0, y: -30, scale: .76 }, { autoAlpha: 1, y: 0, scale: 1, duration, stagger: isReducedMotion() ? 0 : .12, ease: "back.out(1.9)" }, startAt)
    // Collapse uses the opposite vertical motion while sharing visibility timing.
    .fromTo(collapseAction, { autoAlpha: 0, y: 30, scale: .76 }, { autoAlpha: 1, y: 0, scale: 1, duration, ease: "back.out(1.9)" }, startAt);
}

function showControls() {
  window.clearTimeout(controlsHideTimer);
  if (controlsVisible.value) return;
  controlsVisible.value = true;
  if (!isReducedMotion()) hitRegion?.setControlsAnimating(true);
  nextTick(() => {
    if (!controlsTimeline) buildControlsTimeline();
    controlsTimeline?.play();
  });
}

function hideControls(force = false) {
  window.clearTimeout(controlsHideTimer);
  controlsVisible.value = false;
  if (force || isReducedMotion()) {
    controlsTimeline?.kill();
    controlsTimeline = undefined;
    hitRegion?.setControlsAnimating(false);
    const { collapse, collapseAction, controls, actions } = controlElements();
    gsap.set([collapse, collapseAction, controls, ...actions], { autoAlpha: 0 });
    return;
  }
  hitRegion?.setControlsAnimating(true);
  controlsTimeline?.reverse();
}

function onRailLeave() {
  if (railMoveFrame !== undefined) window.cancelAnimationFrame(railMoveFrame);
  railMoveFrame = undefined;
  pendingRailMove = undefined;
  resetRail();
  window.clearTimeout(controlsHideTimer);
  controlsHideTimer = window.setTimeout(() => hideControls(), 1200);
}

function clearNativeHover() {
  if (nativeHoveredNoteId) {
    const note = displayNotes.value.find((item) => item.id === nativeHoveredNoteId);
    if (note) endHover(note);
  }
  nativeHoveredNoteId = null;
  if (nativeRailActive) onRailLeave();
  nativeRailActive = false;
}

function onNativePointer(point: DockNativePointerEvent) {
  const target = point.phase === "leave"
    ? null
    : document.elementFromPoint(point.x, point.y) as HTMLElement | null;
  const hovered = target?.closest<HTMLElement>(".note-tab") ?? null;
  const hoveredNoteId = hovered?.dataset.id ?? null;

  // macOS can consume the first click solely to activate the Dock. Native
  // down/up events preserve one-click selection without periodic polling.
  if (point.phase === "down") {
    nativePressedNoteId = target?.closest(".quick-actions button") ? null : hoveredNoteId;
    window.clearTimeout(nativeClickTimer);
  } else if (point.phase === "up") {
    const pressedNoteId = nativePressedNoteId;
    nativePressedNoteId = null;
    if (pressedNoteId && hoveredNoteId === pressedNoteId && !sorting.value) {
      nativeClickTimer = window.setTimeout(() => {
        if (lastDomClick.noteId === pressedNoteId && Date.now() - lastDomClick.at < 300) return;
        const note = displayNotes.value.find((item) => item.id === pressedNoteId);
        if (note) void openNote(note);
      }, 80);
    }
  }

  // DOM events remain authoritative while WKWebView is active. Native hover is
  // only needed when macOS suppresses DOM mouse movement for inactive windows.
  if (document.hasFocus()) {
    if (nativeRailActive) clearNativeHover();
    return;
  }
  const interactive = hovered || target?.closest<HTMLElement>(".rail-controls > button, .collapsed-launcher");
  if (point.phase === "leave" || !interactive) {
    if (nativeRailActive) clearNativeHover();
    return;
  }

  nativeRailActive = true;
  if (hoveredNoteId !== nativeHoveredNoteId) {
    if (nativeHoveredNoteId) {
      const previous = displayNotes.value.find((item) => item.id === nativeHoveredNoteId);
      if (previous) endHover(previous);
    }
    nativeHoveredNoteId = hoveredNoteId;
    if (hoveredNoteId) {
      const note = displayNotes.value.find((item) => item.id === hoveredNoteId);
      if (note) beginHover(note);
    }
  }
  queueRailMove(point.y, hovered);
}

// ---------------------------------------------------------------------------
// Note ordering and actions
// ---------------------------------------------------------------------------

/**
 * Keep Sortable in step with the list without churning: it is created when the
 * note count first allows reordering and destroyed when it drops below two.
 * Reloads and autosaves (which fire on every keystroke) leave it alone, and a
 * drag in progress is never interrupted; a pending change is applied when it ends.
 */
function setupNoteSortable() {
  if (disposed) return;
  const list = noteList.value;
  const wanted = !!list && notes.value.length >= 2;
  if (sorting.value) return;
  if (wanted === sortableEnabled) return;
  noteSortable?.destroy();
  noteSortable = undefined;
  sortableEnabled = false;
  if (!wanted) return;
  noteSortable = createNoteSortable(list!, {
    draggable: ".note-tab:not(.guide)",
    // Quick-action buttons share the paper's right half. Let a short click
    // reach them, but let Sortable claim a delayed move from the same pixels.
    filter: "a,input,textarea,select,[contenteditable='true']",
    onStart() {
      sorting.value = true;
      actionNote.value = null;
      peekNote.value = null;
      hoverTimers.forEach((timer) => window.clearTimeout(timer));
      const tabs = list!.querySelectorAll<HTMLElement>(".note-tab");
      gsap.killTweensOf(tabs);
      gsap.set(tabs, { clearProps: "transform" });
      quickSetters.clear();
    },
    onEnd: (oldIndex, newIndex) => void reorderDockNotes(oldIndex, newIndex),
    onCancel() {
      sorting.value = false;
      setupQuickSetters();
      applyPinnedRestTransforms();
      setupNoteSortable();
    },
  });
  sortableEnabled = true;
}

async function reorderDockNotes(oldIndex: number, newIndex: number) {
  const previous = notes.value;
  const reordered = moveItem(previous, oldIndex, newIndex);
  dragEndedAt = Date.now();
  sorting.value = false;
  if (reordered === previous) {
    setupQuickSetters();
    applyPinnedRestTransforms();
    setupNoteSortable();
    return;
  }
  if (reloadingDock) return;
  const native = isTauriRuntime();
  reorderInFlight = native;
  notes.value = reordered;
  await nextTick();
  setupQuickSetters();
  applyPinnedRestTransforms();
  setupNoteSortable();
  updateScrollEdges();
  if (!native) return;
  try {
    await noteService.reorder({ noteIds: reordered.map((note) => note.id) });
  } catch {
    notes.value = previous;
    showToast(t('排序保存失败，已恢复原顺序'), "error");
    reloadPending = true;
  } finally {
    reorderInFlight = false;
    if (reloadPending) {
      reloadPending = false;
      void loadDockNotes();
    }
  }
}

function onTabClick(note: Note, event: MouseEvent) {
  if (macOS) lastDomClick = { noteId: note.id, at: Date.now() };
  if (sorting.value || Date.now() - dragEndedAt < 160) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  void openNote(note);
}

/** Archive or delete from the quick actions. Repeated clicks on a note whose
 *  mutation is still in flight are ignored instead of racing it to a conflict. */
async function mutateNote(note: Note, kind: "archive" | "delete") {
  if (reloadingDock || mutatingNotes.has(note.id)) return;
  mutatingNotes.add(note.id);
  // Pressing a quick action activates the rail window, which blurs the panel.
  // Like pressing the tab itself, that is not an outside click.
  window.clearTimeout(pendingCloseTimer);
  suppressBlurUntil = Date.now() + 260;
  try {
    const current = isTauriRuntime() ? await prepareOpenNoteMutation(note) : note;
    const input = { id: current.id, expectedRevision: current.revision };
    if (!isTauriRuntime()) {
      // Browser preview: nothing to persist.
    } else if (kind === "archive") await noteService.archive(input);
    else await noteService.delete(input);
    notes.value = notes.value.filter((item) => item.id !== note.id);
    quickSetters.delete(findTab(note.id) as HTMLElement);
    if (activeNoteId.value === note.id) await closePanel();
    if (isPinned(note.id)) await unpinNote(note.id);
    showToast(kind === "archive" ? t('“{title}”已归档', { title: note.title }) : t('“{title}”已移到最近删除', { title: note.title }), "success");
  } catch {
    showToast(t(kind === "archive" ? '归档失败，便签可能已在其他窗口修改' : '删除失败，便签可能已在其他窗口修改'), "error");
    await loadDockNotes();
  } finally {
    mutatingNotes.delete(note.id);
  }
}

function archiveNote(note: Note) {
  return mutateNote(note, "archive");
}

function deleteNote(note: Note) {
  return mutateNote(note, "delete");
}
// ---------------------------------------------------------------------------
// Screen-edge placement and collapsed launcher choreography
// ---------------------------------------------------------------------------

async function animateVisibility(
  target: gsap.TweenTarget,
  vars: gsap.TweenVars,
): Promise<void> {
  if (isReducedMotion()) {
    gsap.set(target, { ...vars, duration: 0, onComplete: undefined });
    return;
  }
  await new Promise<void>((resolve) => {
    gsap.to(target, { ...vars, overwrite: "auto", onComplete: resolve });
  });
}

async function collapseDock() {
  if (reloadingDock || dockCollapsed.value || dockTransitioning.value) return;
  dockTransitioning.value = true;
  const releaseRegion = hitRegion?.hold();
  await closePanel();
  hideControls(true);

  const collapseControl = root.value?.querySelector<HTMLElement>('[data-control="collapse"]');
  const rect = collapseControl?.getBoundingClientRect();
  const anchorOffsetY = rect && rect.height > 0 ? rect.top + rect.height / 2 : null;
  try {
    const rail = root.value?.querySelector<HTMLElement>(".dock-rail");
    await Promise.all([
      rail ? animateVisibility(rail, { autoAlpha: 0, x: 18 * -inward(), duration: .2, ease: "power2.in" }) : Promise.resolve(),
      hidePinnedWindowsForCollapse(),
    ]);
    dockCollapsed.value = true;
    await nextTick();

    if (isTauriRuntime()) {
      const { invoke } = await import("@tauri-apps/api/core");
      const placement = await invoke<DockPlacement>("collapse_dock_window", {
        anchorSide: side.value,
        logicalSize: COLLAPSED_DOCK_SIZE,
        anchorOffsetY,
      });
      applyPlacementMetrics(placement);
      hitRegion?.refresh();
    }

    if (collapsedLauncher.value) {
      gsap.set(collapsedLauncher.value, { autoAlpha: 0, scale: .72 });
      await animateVisibility(collapsedLauncher.value, {
        autoAlpha: 1,
        scale: 1,
        duration: .32,
        ease: "back.out(1.8)",
      });
    }
  } catch (error) {
    dockCollapsed.value = false;
    await nextTick();
    try { await restoreExpandedWindow(); } catch { /* Preserve the original error below. */ }
    const rail = root.value?.querySelector<HTMLElement>(".dock-rail");
    if (rail) gsap.set(rail, { clearProps: "opacity,visibility,transform" });
    void restorePinnedWindows();
    console.error("Unable to collapse Dock", error);
  } finally {
    releaseRegion?.();
    dockTransitioning.value = false;
    if (expandRequested) {
      expandRequested = false;
      void expandDock();
    } else if (scaleRefreshPending) {
      syncDockForScaleChange();
    }
  }
}

/** Move the 40px collapsed window to the current side's screen edge, keeping its height. */
async function placeCollapsedDock() {
  if (!isTauriRuntime()) return;
  try {
    const placement = await invokeTauri<DockPlacement>("collapse_dock_window", {
      anchorSide: side.value,
      logicalSize: COLLAPSED_DOCK_SIZE,
      anchorOffsetY: null,
    });
    applyPlacementMetrics(placement);
    hitRegion?.refresh();
  } catch (error) {
    console.error("Unable to move the collapsed Dock", error);
  }
}

async function snapCollapsedDock() {
  if (!isTauriRuntime()) return;
  try {
    const placement = await invokeTauri<DockPlacement>("snap_collapsed_dock", {
      logicalSize: COLLAPSED_DOCK_SIZE,
    });
    if (!placement) return;
    applyPlacementMetrics(placement);
    const snappedSide: "left" | "right" = placement.side === "left" ? "left" : "right";
    if (side.value !== snappedSide) {
      side.value = snappedSide;
      await appService.updateSettings({ dockSide: snappedSide });
    }
    hitRegion?.refresh();
  } catch (error) {
    console.error("Unable to snap collapsed Dock", error);
  }
}

async function restoreExpandedWindow() {
  if (!isTauriRuntime()) return;
  const appliedHeight = layout.value.windowHeight;
  const placement = await invokeTauri<DockPlacement>("resize_and_snap_dock", {
    anchorSide: side.value,
    logicalWidth: layout.value.railWidth,
    logicalHeight: appliedHeight,
  });
  applyPlacementMetrics(placement);
  await nextTick();
  if (placement && layout.value.windowHeight !== appliedHeight) {
    await invokeTauri<DockPlacement>("resize_and_snap_dock", {
      anchorSide: side.value,
      logicalWidth: layout.value.railWidth,
      logicalHeight: layout.value.windowHeight,
    });
  }
  hitRegion?.refresh();
  await emitToPanel(DOCK_BRIDGE.railResize, { railWidth: layout.value.railWidth });
}

async function expandDock() {
  if (reloadingDock || !dockCollapsed.value) return;
  // The launcher is clickable the moment it starts fading in, before the
  // collapse has let go. Remember the request instead of dropping it.
  if (dockTransitioning.value) {
    expandRequested = true;
    return;
  }
  dockTransitioning.value = true;
  const releaseRegion = hitRegion?.hold();
  try {
    if (collapsedLauncher.value) {
      await animateVisibility(collapsedLauncher.value, {
        autoAlpha: 0,
        scale: .78,
        duration: .16,
        ease: "power2.in",
      });
    }
    dockCollapsed.value = false;
    await nextTick();
    const rail = root.value?.querySelector<HTMLElement>(".dock-rail");
    if (rail) gsap.set(rail, { autoAlpha: 0, x: 22 * -inward() });
    await restoreExpandedWindow();
    if (rail) {
      await animateVisibility(rail, {
        autoAlpha: 1,
        x: 0,
        duration: .42,
        ease: "back.out(1.35)",
      });
      gsap.set(rail, { clearProps: "opacity,visibility,transform" });
    }
    await restorePinnedWindows();
  } catch (error) {
    console.error("Unable to expand Dock", error);
  } finally {
    releaseRegion?.();
    dockTransitioning.value = false;
    if (scaleRefreshPending) syncDockForScaleChange();
  }
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
}

async function waitForPrimaryMouseRelease() {
  // Native window dragging captures the pointer, so the webview does not
  // reliably receive pointerup. Give the native drag loop time to start, then
  // require two released samples to avoid treating a transient result as up.
  await delay(32);
  const deadline = Date.now() + 15_000;
  let releasedSamples = 0;
  while (Date.now() < deadline) {
    const pressed = await invokeTauri<boolean>("is_primary_mouse_button_pressed");
    releasedSamples = pressed ? 0 : releasedSamples + 1;
    if (releasedSamples >= 2) return;
    await delay(16);
  }
}

async function onCollapsedPointerDown(event: PointerEvent) {
  if (event.button !== 0 || collapsedDragging.value || reloadingDock) return;
  if (dockTransitioning.value) {
    expandRequested = true;
    return;
  }
  event.preventDefault();
  const win = await getDockWindow();
  if (!win) {
    await expandDock();
    return;
  }

  collapsedDragging.value = true;
  let unlistenMoved: (() => void) | undefined;
  let shouldExpand = false;
  let shouldSnap = false;
  try {
    const [before, beforeScaleRaw] = await Promise.all([win.outerPosition(), win.scaleFactor()]);
    const beforeScale = beforeScaleRaw > 0 ? beforeScaleRaw : 1;
    const beforeLogical = { x: before.x / beforeScale, y: before.y / beforeScale };
    let maximumDistance = 0;
    unlistenMoved = await win.onMoved(({ payload: position }) => {
      const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : beforeScale;
      maximumDistance = Math.max(
        maximumDistance,
        Math.hypot(position.x / dpr - beforeLogical.x, position.y / dpr - beforeLogical.y),
        Math.hypot(position.x - before.x, position.y - before.y) / Math.max(beforeScale, dpr),
      );
    });
    await invokeTauri("start_dock_drag");
    await waitForPrimaryMouseRelease();
    const [after, afterScaleRaw] = await Promise.all([win.outerPosition(), win.scaleFactor()]);
    const afterScale = afterScaleRaw > 0 ? afterScaleRaw : 1;
    maximumDistance = Math.max(
      maximumDistance,
      Math.hypot(after.x / afterScale - beforeLogical.x, after.y / afterScale - beforeLogical.y),
    );
    if (maximumDistance >= COLLAPSED_DRAG_THRESHOLD) shouldSnap = true;
    else shouldExpand = true;
  } catch (error) {
    console.error("Unable to drag collapsed Dock", error);
    shouldExpand = true;
  } finally {
    unlistenMoved?.();
    collapsedDragging.value = false;
  }
  // Remove the native move listener before the programmatic snap; otherwise
  // the snap itself can be mistaken for a continuation of the drag.
  if (shouldSnap) {
    await snapCollapsedDock();
    await nextTick();
    if (dockCollapsed.value && collapsedLauncher.value) {
      gsap.set(collapsedLauncher.value, { autoAlpha: 1, scale: 1 });
    }
    if (scaleRefreshPending) syncDockForScaleChange();
  } else if (shouldExpand) {
    await expandDock();
  }
}

async function openSettings() {
  window.clearTimeout(settingsSelectedTimer);
  settingsSelected.value = true;
  settingsSelectedTimer = window.setTimeout(() => (settingsSelected.value = false), 650);
  try {
    await appService.showMainWindow();
  } catch {
    showToast(t('无法打开主窗口，请重试'), "error");
  }
}

async function showReloadWarning(text: string) {
  try {
    const { message } = await import("@tauri-apps/plugin-dialog");
    await message(text, { title: t('便签栏'), kind: "warning" });
  } catch (error) {
    console.error("Unable to show Dock warning", error);
  }
}

async function fadeReload(element: HTMLElement, from: number, to: number, duration: number) {
  if (isReducedMotion() || !element.animate) {
    await animateVisibility(element, { opacity: to, duration: duration / 1000 });
    return;
  }
  const fade = element.animate([{ opacity: from }, { opacity: to }], {
    duration, easing: to === 0 ? "ease-in" : "ease-out", fill: "both",
  });
  // Keep the final opacity in place until the native window is hidden or revealed.
  await fade.finished;
  element.style.opacity = String(to);
  fade.cancel();
}

async function reloadDock() {
  if (reloadingDock || disposed) return;
  reloadingDock = true;
  window.clearTimeout(pendingCloseTimer);
  const requestId = crypto.randomUUID();
  let labels: string[] = [];
  let timer: number | undefined;
  try {
    if (dockTransitioning.value || collapsedDragging.value || sorting.value || reorderInFlight || pinTransfers || mutatingNotes.size) {
      throw new Error("Dock operation in progress");
    }
    const [{ invoke }, { getAllWebviewWindows }] = await Promise.all([
      import("@tauri-apps/api/core"), import("@tauri-apps/api/webviewWindow"),
    ]);
    labels = (await getAllWebviewWindows()).map(({ label }) => label)
      .filter((label) => label === "dock-panel" || label.startsWith("pinned-"));
    if (!labels.includes("dock-panel")) throw new Error("Dock panel missing");
    await new Promise<void>((resolve, reject) => {
      const waiting = new Set(labels);
      timer = window.setTimeout(() => reject(new Error("Dock reload preparation timed out")), 5000);
      receiveReloadResult = (result) => {
        if (result.requestId !== requestId || !waiting.delete(result.label)) return;
        if (!result.ready) reject(new Error("Dock panel is not ready to reload"));
        else if (!waiting.size) void layoutQueue.then(resolve, reject);
      };
      for (const label of labels) void emitToWindow(label, DOCK_BRIDGE.reloadPrepare, { requestId }).catch(reject);
    });
    window.clearTimeout(timer);
    if (disposed || !root.value) throw new Error("Dock unmounted");
    await fadeReload(root.value, 1, 0, 180);
    sessionStorage.setItem(reloadMarker, "1");
    await invoke("reload_dock_windows", { preparedWindows: labels });
  } catch (error) {
    sessionStorage.removeItem(reloadMarker);
    if (root.value) gsap.set(root.value, { clearProps: "opacity" });
    await Promise.allSettled(labels.map((label) => emitToWindow(label, DOCK_BRIDGE.reloadCancel, { requestId })));
    console.warn("Dock reload canceled", error);
    await showReloadWarning(t('未能重新加载 Dock。请确认便签已保存、关闭文件选择器或完成当前操作后重试。'));
  } finally {
    window.clearTimeout(timer);
    receiveReloadResult = undefined;
    reloadingDock = false;
  }
}

function onDockMenuClosed() {
  contextMenuOpen = false;
  suppressBlurUntil = Date.now() + 260;
}

async function openDockContextMenu(event: MouseEvent) {
  if (!isTauriRuntime() || reloadingDock || dockTransitioning.value || collapsedDragging.value || !unlistenReloadRequested) return;
  window.clearTimeout(pendingCloseTimer);
  contextMenuOpen = true;
  const rect = (event.target instanceof Element ? event.target : root.value)?.getBoundingClientRect();
  const keyboard = event.clientX === 0 && event.clientY === 0 && event.button !== 2;
  const x = keyboard && rect ? rect.left + rect.width / 2 : event.clientX;
  const y = keyboard && rect ? rect.top + rect.height / 2 : event.clientY;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("show_dock_context_menu", { x, y, anchorSide: side.value });
  } catch (error) {
    onDockMenuClosed();
    console.warn("Unable to open Dock menu", error);
    await showReloadWarning(t('无法打开 Dock 菜单，请重试。'));
  }
}

function onRootKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") void closePanel();
}

function onRootPointerDown(event: PointerEvent) {
  if (event.button === 2) {
    window.clearTimeout(pendingCloseTimer);
    suppressBlurUntil = Date.now() + 260;
  }
  if (event.button !== 0) return;
  const target = event.target as HTMLElement;
  const onNote = target.closest(".note-tab");
  // Pressing a tab (or its quick actions) activates the rail window, which
  // blurs the panel. That is not an outside click: never let it close the panel.
  if (onNote) {
    window.clearTimeout(pendingCloseTimer);
    suppressBlurUntil = Date.now() + 260;
  }
  if (!panelOpen.value) return;
  if (onNote || target.closest('[data-control="add"]')) return;
  void closePanel();
}

watch([listTargetHeight, side, screenHeight, dockSize], () => void resizeDock());

watch(() => notes.value.length, updateScrollEdges, { flush: "post" });

onMounted(async () => {
  document.documentElement.classList.add("dock-document");
  document.body.classList.add("dock-document");
  if (root.value && isTauriRuntime() && /Windows NT/i.test(navigator.userAgent)) {
    hitRegion = observeDockHitRegion(root.value);
  }
  await updateDisplayMetrics();
  await loadDockNotes();
  try {
    await applyDockSettings(await appService.getSettings());
    const win = await getDockWindow();
    unlistenScale = await win?.onScaleChanged(() => syncDockForScaleChange());
    const { listen } = await import("@tauri-apps/api/event");
    unlistenSettings = await listen<AppSettings>("settings-updated", (event) => void applyDockSettings(event.payload));
    unlistenNotesChanged = await listen("notes:changed", () => void loadDockNotes());
  } catch {
    // Browser preview uses local defaults.
  }
  setupQuickSetters();
  setupNoteSortable();
  updateScrollEdges();
  if (noteList.value) {
    noteListObserver = new ResizeObserver(updateScrollEdges);
    noteListObserver.observe(noteList.value);
  }
  if (root.value && !arrivingFromReload) {
    context = gsap.context(() => {
      media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", () => {
        // Hold full-window region across the `back.out` entrance overshoot, then
        // re-measure once both rail and staggered card tweens have settled.
        const releaseRail = hitRegion?.hold();
        const releaseTabs = hitRegion?.hold();
        gsap.from(".dock-rail", { x: 80, autoAlpha: 0, duration: .8, delay: .18, ease: "back.out(1.2)", onComplete: () => releaseRail?.() });
        gsap.from(".note-tab", { x: 24, autoAlpha: 0, duration: .45, stagger: .045, delay: .38, ease: "power3.out", onComplete: () => releaseTabs?.() });
        return () => {
          releaseRail?.();
          releaseTabs?.();
        };
      });
    }, root.value);
  }

  unlistenReloadResult = await listenOnWebview<DockReloadResult>(DOCK_BRIDGE.reloadResult, (result) => receiveReloadResult?.(result));
  unlistenMenuClosed = await listenOnWebview(DOCK_BRIDGE.menuClosed, onDockMenuClosed);
  unlistenReloadRequested = await listenOnWebview(DOCK_BRIDGE.reloadRequested, () => {
    onDockMenuClosed();
    void reloadDock();
  });
  unlistenPanelSave = await listenOnWebview<DockPanelSavePayload>(DOCK_BRIDGE.save, onPanelSave);
  unlistenPanelDiscarded = await listenOnWebview<DockPanelDiscardedPayload>(DOCK_BRIDGE.discarded, onPanelDiscarded);
  unlistenPanelBlurred = await listenOnWebview<null>(DOCK_BRIDGE.blurred, onPanelBlurred);
  unlistenPanelFocused = await listenOnWebview<null>(DOCK_BRIDGE.focused, onPanelFocused);
  unlistenPanelRequestClose = await listenOnWebview<null>(DOCK_BRIDGE.requestClose, onPanelRequestClose);
  unlistenPanelPinRequest = await listenOnWebview<DockPanelPinRequestPayload>(DOCK_BRIDGE.pinRequest, (payload) => void onPanelPinRequest(payload));
  unlistenPinnedReady = await listenOnWebview<PinnedPanelNotePayload>(DOCK_BRIDGE.pinnedReady, (payload) => void onPinnedReady(payload));
  unlistenPinnedFocus = await listenOnWebview<PinnedPanelFocusPayload>(DOCK_BRIDGE.pinnedFocus, onPinnedFocus);
  unlistenPinnedUnpin = await listenOnWebview<PinnedPanelNotePayload>(DOCK_BRIDGE.pinnedUnpin, (payload) => void unpinNote(payload.noteId));
  unlistenCreateNote = await listenOnWebview<null>(DOCK_BRIDGE.createNote, () => void createNote());
  unlistenDockHidden = await listenOnWebview<null>(DOCK_BRIDGE.hidden, () => void closePanel());
  unlistenDockShown = await listenOnWebview<null>(DOCK_BRIDGE.shown, () => {
    if (!dockCollapsed.value) void restorePinnedWindows();
  });
  if (macOS) {
    unlistenNativePointer = await listenOnWebview<DockNativePointerEvent>(DOCK_BRIDGE.nativePointer, onNativePointer);
  }

  if (arrivingFromReload && root.value) {
    sessionStorage.removeItem(reloadMarker);
    await layoutQueue;
    hitRegion?.refresh();
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("finish_dock_reload");
    } catch (error) {
      console.error("Unable to show the reloaded Dock", error);
    }
    if (root.value) {
      await fadeReload(root.value, 0, 1, 240);
      waitingForReloadReveal.value = false;
      await nextTick();
      if (root.value) gsap.set(root.value, { clearProps: "opacity" });
    }
  }
});

onUnmounted(() => {
  document.documentElement.classList.remove("dock-document");
  document.body.classList.remove("dock-document");
  window.clearTimeout(settingsSelectedTimer);
  window.clearTimeout(controlsHideTimer);
  window.clearTimeout(pendingCloseTimer);
  window.clearTimeout(nativeClickTimer);
  hoverTimers.forEach((timer) => window.clearTimeout(timer));
  if (railMoveFrame !== undefined) window.cancelAnimationFrame(railMoveFrame);
  pendingRailMove = undefined;
  noteListObserver?.disconnect();
  hitRegion?.dispose();
  hitRegion = undefined;
  unlistenMenuClosed?.();
  unlistenReloadRequested?.();
  unlistenReloadResult?.();
  unlistenPanelSave?.();
  unlistenPanelDiscarded?.();
  pendingDiscards.forEach(({ reject, timer }) => {
    window.clearTimeout(timer);
    reject(new Error("Dock unmounted"));
  });
  pendingDiscards.clear();
  pinnedReadyWaiters.forEach((finish) => finish());
  pinnedReadyWaiters.clear();
  pendingPinnedInits.clear();
  unlistenPanelBlurred?.();
  unlistenPanelFocused?.();
  unlistenPanelRequestClose?.();
  unlistenPanelPinRequest?.();
  unlistenPinnedReady?.();
  unlistenPinnedFocus?.();
  unlistenPinnedUnpin?.();
  unlistenCreateNote?.();
  unlistenDockHidden?.();
  unlistenDockShown?.();
  unlistenNativePointer?.();
  unlistenSettings?.();
  unlistenScale?.();
  unlistenNotesChanged?.();
  controlsTimeline?.kill();
  // Late reload / resize continuations check `disposed` and stop here.
  disposed = true;
  noteSortable?.destroy();
  noteSortable = undefined;
  sortableEnabled = false;
  if (root.value) gsap.killTweensOf(root.value.querySelectorAll("*"));
  media?.revert();
  context?.revert();
});
</script>

<template>
  <main ref="root" class="dock-window" :class="[`dock-${side}`, { 'screen-compact': compact, collapsed: dockCollapsed, 'reload-reveal': waitingForReloadReveal }]" :style="{ '--screen-height': `${screenHeight}px`, '--list-target': `${listTargetHeight}px`, '--note-gap': `${layout.gap}px`, '--note-margin-top': `${layout.marginTop}px`, '--note-height': `${layout.noteHeight}px`, '--title-size': `${layout.titleSize}px`, '--rail': `${layout.railWidth}px`, '--tab-width': `${layout.tabWidth}px`, '--tab-margin': `${layout.tabMargin}px`, '--spine': `${layout.spineOffset}px`, '--title-width': `${layout.titleWidth}px`, '--action-btn': `${layout.actionBtn}px`, '--action-icon': `${layout.actionIcon}px`, '--action-gap': `${layout.actionGap}px`, '--action-edge': `${layout.actionEdge}px`, '--action-spine': `${layout.actionSpine}px` }" :aria-busy="dockTransitioning || waitingForReloadReveal" @keydown="onRootKeydown" @pointerdown="onRootPointerDown" @contextmenu.prevent="openDockContextMenu">
    <aside v-show="!dockCollapsed" class="dock-rail" :class="{ 'controls-visible': controlsVisible }" :aria-label="t('便签栏')" @pointermove="onRailMove" @pointerleave="onRailLeave">
      <div class="rail-controls rail-controls-top"><button class="adaptive-control" data-control="collapse" type="button" :aria-label="t('收起便签栏')" @click="collapseDock"><Minimize2 :size="18" :stroke-width="1.8" /></button></div>
      <div class="note-list-shell" :class="{ 'overflow-top': canScrollUp, 'overflow-bottom': canScrollDown }">
        <div ref="noteList" class="note-list" :class="{ sorting }" @scroll="updateScrollEdges" @pointerenter="showControls">
        <div v-for="note in displayNotes" :key="note.id" class="note-tab" :class="{ active: activeNoteId === note.id, pinned: isPinned(note.id), actions: actionNote === note.id, guide: note.id === GUIDE_NOTE_ID }" :data-id="note.id" role="button" tabindex="0" draggable="false" :aria-label="t('打开{title}', { title: note.title })" :aria-roledescription="note.id === GUIDE_NOTE_ID ? undefined : t('可排序便签')" @pointerenter="beginHover(note)" @pointerleave="endHover(note)" @click="onTabClick(note, $event)" @keydown.enter.prevent="openNote(note)" @keydown.space.prevent="openNote(note)">
          <span class="paper" :style="notePaperStyle(note.color)"><span class="title">{{ displayTitle(note.title) }}</span><span v-if="note.id !== GUIDE_NOTE_ID" class="quick-actions"><button type="button" :title="t('归档')" :aria-label="t('归档')" @click.stop="archiveNote(note)"><svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM3 4h18v3H3zM9 11h6"/></svg></button><button type="button" :title="t('删除')" :aria-label="t('删除')" @click.stop="deleteNote(note)"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg></button></span></span>
        </div>
        </div>
      </div>
      <div class="rail-controls"><span class="separator"></span>
        <button class="adaptive-control" :class="{ selected: isNewNotePending }" data-control="add" type="button" :aria-label="t('新建便签')" :aria-pressed="isNewNotePending ? 'true' : 'false'" @click="toggleNewNote"><Plus :size="18" :stroke-width="1.8" /></button>
        <button class="adaptive-control" :class="{ selected: settingsSelected }" data-control="settings" type="button" :aria-label="t('打开设置')" @click="openSettings"><Settings :size="18" :stroke-width="1.8" /></button>
      </div>
    </aside>
    <button v-show="dockCollapsed" ref="collapsedLauncher" class="collapsed-launcher" type="button" :aria-label="t('展开便签栏')" @pointerdown="onCollapsedPointerDown" @keydown.enter.prevent="expandDock" @keydown.space.prevent="expandDock"><img src="/noty-logo.png" alt="" draggable="false"></button>
  </main>
</template>

<style scoped>
.dock-window.reload-reveal { opacity: 0; }
.dock-window{--rail:104px;--tab-width:88px;--tab-margin:-48px;--spine:42px;--title-width:36px;--note-height:126px;--title-size:16px;--action-btn:26px;--action-icon:14px;--action-gap:7px;--action-edge:6px;--action-spine:7px;--ease:cubic-bezier(.22,1,.36,1);width:100vw;height:100vh;position:relative;overflow:hidden;color:#29262b;background:transparent;pointer-events:none;user-select:none;-webkit-user-select:none;font-family:var(--note-font,"Noty Display","Microsoft YaHei",Geist,"Segoe UI",sans-serif)}.dock-window svg,.note-tab,.paper,.collapsed-launcher img{-webkit-user-drag:none}.note-tab,.rail-controls>button,.collapsed-launcher{pointer-events:auto}.dock-rail{position:absolute;z-index:5;top:50%;right:0;width:var(--rail);height:calc(var(--list-target) + 160px);padding:3px 0;display:flex;flex-direction:column;align-items:flex-end;transform:translateY(-50%);perspective:700px;pointer-events:none}.dock-left .dock-rail{left:0;right:auto;align-items:flex-start}
.note-list-shell{position:relative;width:100%;min-height:0;height:var(--list-target);flex:0 0 var(--list-target);overflow:hidden;pointer-events:none}.note-list{width:100%;height:100%;max-height:none;padding:14px 0;pointer-events:none;display:flex;flex-direction:column;align-items:flex-end;gap:var(--note-gap);overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scroll-behavior:smooth;scrollbar-width:none}.note-list::-webkit-scrollbar{display:none}.dock-left .note-list{align-items:flex-start}.note-tab{position:relative;width:var(--tab-width);height:var(--note-height);flex:0 0 var(--note-height);margin:0 var(--tab-margin) 0 0;padding:0;border:0;color:#302c2e;background:transparent;cursor:pointer;transform-origin:right center;will-change:transform;rotate:var(--tilt,0deg)}.note-tab+.note-tab{margin-top:var(--note-margin-top)}.dock-left .note-tab{margin-right:0;margin-left:var(--tab-margin);transform-origin:left center}.note-tab:nth-child(1){--tilt:-1.8deg;z-index:1}.note-tab:nth-child(2){--tilt:.9deg;z-index:2}.note-tab:nth-child(3){--tilt:-1.1deg;z-index:3}.note-tab:nth-child(4){--tilt:1.25deg;z-index:4}.note-tab:nth-child(5){--tilt:-1.35deg;z-index:5}.note-tab:nth-child(n+6){--tilt:-1deg}.note-tab.pinned{z-index:10}.note-tab.nearest,.note-tab.active,.note-tab:hover,.note-tab.note-sort-chosen{z-index:12}.note-list.sorting{cursor:grabbing}.note-tab.note-sort-chosen .paper{transform:scale(1.04);filter:brightness(1.055);box-shadow:0 14px 30px rgba(0,0,0,.18)}.note-tab.note-sort-ghost{opacity:.18}.note-tab.note-sort-drag .paper{filter:brightness(1.065);box-shadow:0 18px 34px rgba(0,0,0,.22)}.paper{position:absolute;inset:0;overflow:hidden;display:block;border-radius:18px 0 0 18px;background:var(--paper);box-shadow:none;transition:filter .2s ease,transform .2s var(--ease),box-shadow .2s var(--ease)}.note-tab:hover .paper,.note-tab.pinned .paper{filter:brightness(1.045);box-shadow:none}.dock-left .paper{border-radius:0 18px 18px 0;box-shadow:none}.paper::after{content:"";position:absolute;inset:0;background:linear-gradient(145deg,rgba(255,255,255,.3),transparent 40%,rgba(60,45,30,.05));pointer-events:none}.paper::before{content:"";position:absolute;z-index:2;top:9px;bottom:9px;right:calc(100% - var(--spine));border-right:1px dashed rgba(72,58,43,.2)}.title{position:absolute;z-index:3;left:0;top:9px;bottom:9px;width:var(--title-width);display:grid;place-items:center;writing-mode:vertical-rl;text-orientation:upright;color:var(--paper-ink,rgb(47,42,40));font-size:var(--title-size);font-weight:700;letter-spacing:.04em;overflow:hidden;text-overflow:ellipsis}.dock-left .title{left:auto;right:0}
.quick-actions{position:absolute;z-index:4;top:0;bottom:0;right:var(--action-edge);left:calc(var(--spine) + var(--action-spine));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--action-gap);opacity:0;transform:translateX(7px) scale(.92);pointer-events:none;transition:opacity .16s ease,transform .22s var(--ease)}.dock-left .quick-actions{left:var(--action-edge);right:auto;transform:translateX(-7px) scale(.92)}.note-tab.actions .quick-actions{opacity:1;transform:none}.quick-actions button{width:var(--action-btn);height:var(--action-btn);padding:0;display:grid;place-items:center;border:0;border-radius:9px;color:var(--paper-ink-soft,rgba(52,45,44,.63));background:transparent;pointer-events:none;cursor:pointer;transition:color .18s ease,background .18s ease,transform .2s var(--ease)}.note-tab.actions .quick-actions button{pointer-events:auto}.quick-actions svg{width:var(--action-icon);height:var(--action-icon);fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.quick-actions button:hover{color:#fff;transform:scale(1.06)}.quick-actions button:hover:first-child{background:#5b92e8;box-shadow:none}.quick-actions button:hover:last-child{background:#ef6262;box-shadow:none}
.rail-controls{position:relative;z-index:30;width:100%;padding-top:10px;display:flex;flex:0 0 auto;flex-direction:column;align-items:flex-end;opacity:0;visibility:hidden;transform:translateX(18px);pointer-events:none}.rail-controls-top{height:46px;padding-top:0}.dock-left .rail-controls{align-items:flex-start;transform:translateX(-18px)}.controls-visible .rail-controls{pointer-events:none}.rail-controls .separator{position:absolute;z-index:2;top:4px;right:0;width:40px;height:1px;margin:0;background:rgba(255,255,255,.18)}.dock-left .rail-controls .separator{right:auto;left:0}.rail-controls>button{position:relative;width:40px;height:40px;margin:0 0 6px 0;padding:0;display:grid;place-items:center;border:1px solid rgba(255,255,255,.22);border-radius:50%;color:rgba(255,255,255,.82);background:rgba(24,26,31,.88);box-shadow:0 6px 18px rgba(0,0,0,.22);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);cursor:pointer;transition:color .18s ease,border-color .18s ease,box-shadow .2s var(--ease)}.dock-left .rail-controls>button{margin:0 0 6px 0}.rail-controls>button>svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s var(--ease)}.rail-controls>button:hover{color:#fff}.rail-controls>button:hover>svg{transform:scale(1.16)}.rail-controls>button:active>svg{transform:scale(.94)}
.adaptive-control.selected{color:#fff;border-color:rgba(255,255,255,.72);box-shadow:0 0 0 3px rgba(255,255,255,.14),0 7px 22px rgba(0,0,0,.3),inset 0 0 14px rgba(255,255,255,.1)}.adaptive-control.selected>svg{transform:scale(1.12)}.rail-controls>button[data-control="add"].selected>svg{transform:rotate(45deg) scale(1.06)}
.collapsed-launcher{position:absolute;top:0;left:0;width:40px;height:40px;margin:0;padding:0;border:0;border-radius:50%;overflow:hidden;background:transparent;box-shadow:none;cursor:grab;opacity:0;visibility:hidden;will-change:transform,opacity}.dock-right .collapsed-launcher{right:0;left:auto}.collapsed-launcher:active{cursor:grabbing}.collapsed-launcher:focus-visible{outline:2px solid rgba(255,255,255,.9);outline-offset:-2px}.collapsed-launcher img{display:block;width:100%;height:100%;border-radius:50%;object-fit:cover;pointer-events:none}
.screen-compact .paper{border-radius:15px 0 0 15px}.screen-compact.dock-left .paper{border-radius:0 15px 15px 0}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style>
