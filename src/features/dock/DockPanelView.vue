<script setup lang="ts">
import { t } from '../../services/i18n';
import { showNotification } from "../../services/notificationService";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { savedSettings } from "../../services/settingsService";
import { failureReason } from "../../services/notificationService";
import { guideCopy } from './guide';
import { observePanelHitRegion, type PanelHitRegionController } from "./panelHitRegion";
import { gsap } from "gsap";
import { Bold, Check, Code2, Heading2, ImagePlus, Italic, Link2, List, ListChecks, Pin } from "lucide-vue-next";
import MarkdownEditor from '../../components/MarkdownEditor.vue';
import MarkdownImage from '../../components/MarkdownImage.vue';
import NoteColorPicker from '../../components/NoteColorPicker.vue';
import { openExternalUrl } from '../../services/assetService';

import type { NoteColorId } from "../../contracts/note";
import { noteService } from "../../services/noteService";
import { noteColorPool, notePaperStyle, pickRandomNoteColor } from "../../services/noteColorService";
import {
  DOCK_BRIDGE,
  emitToDock,
  isMacOS,
  isTauriRuntime,
  listenOnWebview,
  pinnedWindowLabel,
  type AnchorSide,
  type DockPanelDiscardPayload,
  type DockPanelOpenPayload,
  type DockRailResizePayload,
  type DockReloadRequest,
  type Note,
  type PinnedPanelInitPayload,
  type PinnedPanelToggleModePayload,
  type PinnedPanelVisibilityPayload,
} from "./bridge";

const props = defineProps<{
  pinnedMode?: boolean;
  initialNoteId?: string;
  initialMode?: "preview" | "edit";
  initialSide?: AnchorSide;
}>();

function parsePinnedParams() {
  const hash = typeof window !== "undefined" ? window.location.hash : "";
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const isPinnedRoute = Boolean(props.pinnedMode) || path === "/dock-pinned";
  const noteId = props.initialNoteId ?? params.get("noteId") ?? "";
  const rawMode = props.initialMode ?? params.get("mode");
  const initialMode: "preview" | "edit" = rawMode === "edit" ? "edit" : "preview";
  const rawSide = props.initialSide ?? params.get("side");
  const initialSide: AnchorSide = rawSide === "left" ? "left" : "right";
  return { isPinnedRoute, noteId, initialMode, initialSide };
}

const pinnedParams = parsePinnedParams();
const isPinnedWindow = ref(pinnedParams.isPinnedRoute);
const pinnedNoteId = ref(pinnedParams.noteId);
const pinning = ref(false);
const PINNED_WIDTH = 380;
const PINNED_PREVIEW_HEIGHT = 490;
const PINNED_EDIT_HEIGHT = 560;

type EditorMode = "closed" | "preview" | "edit";
type PreviewLine = {
  kind: "heading" | "task" | "list" | "quote" | "image" | "paragraph";
  html: string;
  src?: string;
  alt?: string;
  index: number;
  level?: 1 | 2 | 3;
  checked?: boolean;
};

const root = ref<HTMLElement | null>(null);
const editorBody = ref<InstanceType<typeof MarkdownEditor> | null>(null);
const editorSession = ref(0);
watch(() => savedSettings.value.language, () => {
  if (isPlaceholder.value && activeNote.value) activeNote.value = { ...activeNote.value, ...guideCopy() };
});

const side = ref<AnchorSide>(pinnedParams.initialSide);
const macOS = isMacOS();
const open = ref(false);
const edgeStaged = ref(false);
const railWidth = ref(104);
const mode = ref<EditorMode>("closed");
const activeNote = ref<Note | null>(null);
const draftTarget = ref<Note | null>(null);
const draftTitle = ref("");
const draftBody = ref("");
const draftColor = ref<NoteColorId>("lemon");
const isNew = ref(false);
const isPlaceholder = ref(false);
const saveState = ref<"idle" | "typing" | "saving" | "saved" | "error">("idle");

const palette = computed(() => noteColorPool(savedSettings.value));

let saveTimer: number | undefined;
let saveStateTimer: number | undefined;
let panelAnimation: gsap.core.Timeline | undefined;
let imageDialogOpen = false;
let titleComposing = false;
const reloadLock = ref<string | null>(null);
let unlistenReloadPrepare: (() => void) | undefined;
let unlistenReloadCancel: (() => void) | undefined;
let unlistenOpen: (() => void) | undefined;
let unlistenClose: (() => void) | undefined;
let unlistenFocus: (() => void) | undefined;
let unlistenScale: (() => void) | undefined;
let unlistenNotesChanged: (() => void) | undefined;
let unlistenRailResize: (() => void) | undefined;
let unlistenDiscard: (() => void) | undefined;
let unlistenPinnedInit: (() => void) | undefined;
let unlistenPinnedToggleMode: (() => void) | undefined;
let unlistenPinnedVisibility: (() => void) | undefined;
let pinnedFallbackTimer: number | undefined;
let pinnedInitialized = false;
let hitRegion: PanelHitRegionController = { hold: () => () => {}, run: (animation) => Promise.resolve(animation), dispose() {} };
let saveQueue: Promise<Note | null> = Promise.resolve(null);
let editorGeneration = 0;
/** Serialises preview-side mutations (task toggles) so each one sees the previous revision. */
let previewQueue: Promise<void> = Promise.resolve();

/** Bumped by every open / close the rail asks for. A handler resuming from an
 *  `await` after a newer request arrived must stop: the state it was about to
 *  write no longer describes what the user wants. Without this, a close that
 *  finishes after a quick re-open wipes the freshly opened note. */
let requestSeq = 0;
const isCurrent = (seq: number) => seq === requestSeq;

/** Animations in flight with the promise each one owes its caller. A killed GSAP
 *  tween never settles its own promise, which used to strand `await`s and leak
 *  the hit region's "animating" count. */
const motion = new Set<{ animation: gsap.core.Animation; finish: () => void }>();

function runMotion(animation: gsap.core.Animation): Promise<void> {
  return new Promise<void>((resolve) => {
    const entry = { animation, finish: resolve };
    motion.add(entry);
    animation.eventCallback("onComplete", () => {
      motion.delete(entry);
      resolve();
    });
  });
}

/** Finish every animation in flight at once so its caller resumes and gives up. */
function stopPanelMotion() {
  panelAnimation = undefined;
  for (const entry of motion) {
    // Jump to the end rather than freeze mid-flight: an interrupted entrance must
    // not leave the paper parked half off-screen.
    entry.animation.progress(1);
    entry.finish();
  }
  motion.clear();
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (panel) gsap.killTweensOf(panel);
}

/** True once an exit animation has hidden the paper (it is already off-screen). */
function paperIsHidden(panel: HTMLElement) {
  const style = getComputedStyle(panel);
  return style.visibility === "hidden" || style.opacity === "0";
}

/** Show the paper where it already is: an exit interrupted by a re-open must not
 *  leave it hidden, and no entrance follows to clear that up. */
function revealPanel(panel: HTMLElement | null | undefined) {
  if (panel) gsap.set(panel, { clearProps: "transform,opacity,visibility" });
  void settlePanelWindow();
}

const previewLines = computed<PreviewLine[]>(() => parseMarkdown(activeNote.value?.body ?? ""));
/** Paper plus the ink contrast decided from the rendered paper color. */
const paperStyle = computed<Record<string, string>>(() => notePaperStyle(mode.value === "edit" ? draftColor.value : activeNote.value?.color ?? "lemon"));

function isReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function inward() {
  return side.value === "left" ? 1 : -1;
}

function setSaveState(state: typeof saveState.value, cause?: unknown) {
  window.clearTimeout(saveStateTimer);
  if (state === "error" && saveState.value !== "error") {
    const reason = failureReason(cause);
    const message = t('便签保存失败，请重试；当前编辑内容已保留');
    showNotification(reason ? `${message} · ${reason}` : message, "error");
  }
  saveState.value = state;
  if (state === "saved") saveStateTimer = window.setTimeout(() => (saveState.value = "idle"), 1800);
}

function requestClose() {
  void emitToDock(DOCK_BRIDGE.requestClose, null);
}

async function settlePanelWindow() {
  if (!("__TAURI_INTERNALS__" in window)) {
    editorBody.value?.requestMeasure();
    return;
  }
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("settle_dock_panel", { anchorSide: side.value });
  } catch {
    // Keep the wide, transparent layout if native hit-region shaping fails.
  } finally {
    // Entrance transforms and native window settling change the text's screen coordinates.
    editorBody.value?.requestMeasure();
  }
}

async function preparePanelAnimation() {
  if (!("__TAURI_INTERNALS__" in window)) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("prepare_dock_panel_animation");
  } catch {
    // The exit animation can still run with the current hit region.
  }
}

// ---------------------------------------------------------------------------
// Entrance / exit
// ---------------------------------------------------------------------------

function playPanelEntrance(panel: HTMLElement) {
  // Any exit still running belongs to a superseded request.
  gsap.set(panel, { clearProps: "transform,opacity,visibility" });

  if (isReducedMotion()) {
    void settlePanelWindow();
    return;
  }

  const direction = inward();
  const offscreenX = -(panel.offsetWidth + 128) * direction;
  gsap.set(panel, {
    x: offscreenX,
    rotation: -9 * direction,
    // Keep the title focusable while the paper fades in after a global shortcut.
    opacity: 0,
    ...(macOS ? { force3D: true } : {}),
    transformOrigin: side.value === "left" ? "left 42%" : "right 42%",
  });
  // The native hit region is widened for the whole tween; chasing it per frame
  // lags behind the card and clips the animation (see panelHitRegion.ts).
  const entrance = gsap.timeline({ defaults: { overwrite: "auto" } })
    .to(panel, {
      opacity: 1,
      x: 12 * direction,
      rotation: 2.2 * direction,
      duration: .56,
      ease: "power3.out",
    })
    .to(panel, {
      x: 0,
      rotation: 0,
      duration: .3,
      ease: "back.out(1.7)",
      clearProps: "transform,opacity,visibility",
    });
  panelAnimation = entrance;
  void hitRegion.run(runMotion(entrance)).finally(() => void settlePanelWindow());
}

/** Slide the current paper out. Resolves at once if an exit already hid it. */
async function animateOutCurrent() {
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (!panel || isReducedMotion() || paperIsHidden(panel)) return;
  const direction = inward();
  const offscreenX = -(panel.offsetWidth + 128) * direction;
  const exit = gsap.timeline({ defaults: { overwrite: "auto" } })
    .to(panel, { x: 10 * direction, rotation: -1.5 * direction, duration: .1, ease: "power1.out" })
    .to(panel, { x: offscreenX, rotation: 8 * direction, autoAlpha: 0, duration: .28, ease: "power3.in" });
  await hitRegion.run(runMotion(exit));
}

/** Fade the paper out before the rail hides the native window. */
async function playPanelExit() {
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (!panel || isReducedMotion() || paperIsHidden(panel)) return;
  const exit = gsap.to(panel, { autoAlpha: 0, x: 42 * -inward(), rotation: 2.5 * -inward(), duration: .2, ease: "power2.in" });
  await hitRegion.run(runMotion(exit));
}

/** Match the paper's tuck-away exit inside a tight pinned window without clipping its edges. */
async function playPinnedExit() {
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (!panel || isReducedMotion() || paperIsHidden(panel)) return;
  const exit = gsap.to(panel, {
    autoAlpha: 0,
    scale: .9,
    x: 18 * -inward(),
    rotation: 2.2 * -inward(),
    duration: .22,
    ease: "power2.in",
  });
  await runMotion(exit);
}

async function resizePinnedWindowForMode(targetMode: "preview" | "edit") {
  if (!isPinnedWindow.value || !isTauriRuntime()) return;
  const screenHeight = window.screen?.availHeight || window.screen?.height || 1080;
  const targetHeight = targetMode === "edit"
    ? Math.min(PINNED_EDIT_HEIGHT, Math.round(screenHeight * 0.78))
    : Math.min(PINNED_PREVIEW_HEIGHT, Math.round(screenHeight * 0.72));
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("resize_pinned_note_window", {
      logicalWidth: PINNED_WIDTH,
      logicalHeight: Math.max(320, targetHeight),
    });
  } catch {
    // Keep current window dimensions if native resize fails.
  } finally {
    editorBody.value?.requestMeasure();
  }
}

async function applyPinnedInit(payload: PinnedPanelInitPayload) {
  if (pinnedNoteId.value && payload.note.id !== pinnedNoteId.value) return;
  pinnedInitialized = true;
  window.clearTimeout(pinnedFallbackTimer);
  stopPanelMotion();
  side.value = payload.anchorSide;
  pinnedNoteId.value = payload.note.id;
  activeNote.value = payload.note;
  isPlaceholder.value = false;
  isNew.value = false;
  pinning.value = false;
  setSaveState("idle");

  if (payload.mode === "edit") {
    draftTarget.value = payload.note;
    draftTitle.value = payload.note.title;
    draftBody.value = payload.note.body;
    draftColor.value = payload.note.color;
    editorSession.value += 1;
    mode.value = "edit";
  } else {
    draftTarget.value = null;
    mode.value = "preview";
  }

  open.value = true;
  await nextTick();
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (panel) gsap.set(panel, { clearProps: "transform,opacity,visibility" });
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("show_pinned_note_window", { noteId: payload.note.id, focus: true });
    } catch {
      // Window may already be visible.
    }
  }
  if (payload.mode === "edit") {
    editorBody.value?.focusStart();
  }
}

async function handlePinnedToggleMode(payload: PinnedPanelToggleModePayload) {
  if (!isPinnedWindow.value || !open.value) return;
  if (pinnedNoteId.value && payload.note.id !== pinnedNoteId.value) return;
  if (mode.value === "preview") {
    activeNote.value = payload.note;
    editNote();
  } else if (mode.value === "edit") {
    await finishEditing();
  }
}

async function handlePinnedVisibility(payload: PinnedPanelVisibilityPayload) {
  if (!isPinnedWindow.value || !open.value) return;
  side.value = payload.anchorSide;
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (!panel) return;
  stopPanelMotion();
  if (!payload.visible) {
    if (mode.value === "edit") await flushSave();
    if (isReducedMotion()) {
      gsap.set(panel, { autoAlpha: 0 });
      return;
    }
    const fadeOut = gsap.to(panel, { autoAlpha: 0, scale: .94, duration: .16, ease: "power2.in" });
    await runMotion(fadeOut);
    return;
  }
  if (isReducedMotion()) {
    gsap.set(panel, { clearProps: "transform,opacity,visibility" });
    return;
  }
  const fadeIn = gsap.fromTo(
    panel,
    { autoAlpha: 0, scale: .94 },
    { autoAlpha: 1, scale: 1, duration: .24, ease: "power2.out", clearProps: "transform,opacity,visibility" },
  );
  await runMotion(fadeIn);
  editorBody.value?.requestMeasure();
}

async function togglePin() {
  if (isPlaceholder.value || pinning.value) return;
  pinning.value = true;
  try {
    if (isPinnedWindow.value) {
      if (mode.value === "edit") {
        await flushSave();
        if (saveState.value === "error") return;
      }
      const noteId = draftTarget.value?.id ?? activeNote.value?.id ?? pinnedNoteId.value;
      await playPinnedExit();
      if (noteId) {
        await emitToDock(DOCK_BRIDGE.pinnedUnpin, { noteId });
      }
      return;
    }

    const currentMode: "preview" | "edit" = mode.value === "edit" ? "edit" : "preview";
    let noteToPin = activeNote.value;
    if (currentMode === "edit") {
      const saved = await flushSave(true);
      if (saveState.value === "error" || !saved) return;
      noteToPin = saved;
    }
    if (!noteToPin) return;

    const panel = root.value?.querySelector<HTMLElement>(".note-panel");
    const rect = panel?.getBoundingClientRect();
    const fallbackHeight = currentMode === "edit" ? PINNED_EDIT_HEIGHT : PINNED_PREVIEW_HEIGHT;
    const cardOffsetX = rect && rect.width > 0
      ? rect.left
      : side.value === "left"
        ? railWidth.value
        : Math.max(0, window.innerWidth - railWidth.value - PINNED_WIDTH);
    const cardOffsetY = rect && rect.height > 0
      ? rect.top
      : Math.max(36, (window.innerHeight - fallbackHeight) / 2);
    const width = rect && rect.width > 0 ? rect.width : PINNED_WIDTH;
    const height = rect && rect.height > 0 ? rect.height : fallbackHeight;

    await emitToDock(DOCK_BRIDGE.pinRequest, {
      note: noteToPin,
      mode: currentMode,
      cardOffsetX,
      cardOffsetY,
      width,
      height,
    });
  } finally {
    pinning.value = false;
  }
}

async function onHeaderPointerDown(event: PointerEvent) {
  if (!isPinnedWindow.value || event.button !== 0) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest("button, input, textarea, a, .panel-actions, .editor-header-actions, .note-color-picker")) {
    return;
  }
  event.preventDefault();
  if (!isTauriRuntime()) return;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("start_pinned_note_drag");
  } catch {
    // Ignore drag errors if the mouse button was already released.
  }
}

// ---------------------------------------------------------------------------
// Open / close (driven by the rail)
// ---------------------------------------------------------------------------

async function handleOpen(payload: DockPanelOpenPayload) {
  const seq = ++requestSeq;
  const stale = () => !isCurrent(seq);
  side.value = payload.anchorSide;
  railWidth.value = payload.dockRailWidth;
  edgeStaged.value = true;
  const wasClosed = !open.value;
  // A newer request supersedes whatever animation the previous one started.
  stopPanelMotion();

  if (payload.isNew) {
    isPlaceholder.value = false;
    if (mode.value === "edit") {
      await flushSave();
      if (stale() || saveState.value === "error") return;
    }
    activeNote.value = null;
    draftTarget.value = null;
    isNew.value = true;
    draftTitle.value = "";
    draftBody.value = "";
    editorSession.value++;
    draftColor.value = pickRandomNoteColor(savedSettings.value);
    setSaveState("idle");
    const holdRegion = wasClosed && !isReducedMotion() ? hitRegion.hold() : undefined;
    try {
      mode.value = "edit";
      open.value = true;
      await nextTick();
      if (stale()) return;
      root.value?.querySelector<HTMLInputElement>(".editor-title")?.focus();
      const panel = root.value?.querySelector<HTMLElement>(".note-panel");
      if (panel && wasClosed) playPanelEntrance(panel);
      else revealPanel(panel);
    } finally {
      holdRegion?.();
    }
    return;
  }

  const note = payload.note;
  if (!note) return;

  if (payload.sameNote) {
    revealPanel(root.value?.querySelector<HTMLElement>(".note-panel"));
    if (payload.isPlaceholder) return;
    if (mode.value === "preview" && activeNote.value?.id === note.id) {
      editNote();
    } else if (mode.value === "edit" && activeNote.value?.id === note.id) {
      await finishEditing(stale);
    } else {
      open.value = true;
      mode.value = "preview";
      activeNote.value = note;
    }
    return;
  }

  const isSwitch = open.value && activeNote.value !== null && activeNote.value.id !== note.id;
  if (mode.value === "edit") {
    await flushSave();
    if (stale() || saveState.value === "error") return;
  }

  const holdRegion = (wasClosed || isSwitch) && !isReducedMotion() ? hitRegion.hold() : undefined;
  try {
    if (isSwitch) {
      await animateOutCurrent();
      if (stale()) return;
    }

    activeNote.value = note;
    draftTarget.value = null;
    isNew.value = false;
    isPlaceholder.value = Boolean(payload.isPlaceholder);
    mode.value = "preview";
    open.value = true;
    await nextTick();
    if (stale()) return;
    const panel = root.value?.querySelector<HTMLElement>(".note-panel");
    if (panel && (wasClosed || isSwitch)) playPanelEntrance(panel);
    else revealPanel(panel);
  } finally {
    holdRegion?.();
  }
}

async function handleClose(payload?: { immediate?: boolean } | null) {
  const seq = ++requestSeq;
  const stale = () => !isCurrent(seq);
  stopPanelMotion();
  if (!open.value) return;
  if (!payload?.immediate) {
    if (mode.value === "edit") {
      await flushSave();
      if (stale() || saveState.value === "error") return;
    }
    await preparePanelAnimation();
    if (stale()) return;
    await playPanelExit();
    if (stale()) return;
  }
  open.value = false;
  edgeStaged.value = false;
  mode.value = "closed";
  activeNote.value = null;
  draftTarget.value = null;
  isNew.value = false;
  isPlaceholder.value = false;
  draftTitle.value = "";
  draftBody.value = "";
}

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

function scheduleSave() {
  if (mode.value !== "edit") return;
  setSaveState("typing");
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void flushSave(), 900);
}

function derivedTitle(body: string) {
  const line = body.split("\n").find((value) => value.trim()) ?? "";
  return line.replace(/^\s*(?:#{1,6}|[-*>]|☐|☑)\s*/, "").replace(/[*_`~]/g, "").slice(0, 28);
}

async function persistDraft(generation: number, forceCreate = false): Promise<Note | null> {
  window.clearTimeout(saveTimer);
  if (generation !== editorGeneration || mode.value !== "edit") return null;
  const body = draftBody.value;
  if (!forceCreate && !draftTitle.value.trim() && !body.trim() && isNew.value && !draftTarget.value) {
    setSaveState("idle");
    return null;
  }

  setSaveState("saving");
  const title = draftTitle.value.trim() || derivedTitle(body) || t('未命名便签');
  const previous = draftTarget.value;
  try {
    let saved: Note;
    if (isTauriRuntime()) {
      saved = previous
        ? await noteService.update({ id: previous.id, title, body, color: draftColor.value, textDirection: previous.textDirection, expectedRevision: previous.revision })
        : await noteService.create({ title, body, color: draftColor.value, textDirection: "automatic" });
    } else if (previous) {
      saved = { ...previous, title, body, color: draftColor.value, updatedAtMs: Date.now(), revision: previous.revision + 1 };
    } else {
      const now = Date.now();
      saved = { id: crypto.randomUUID(), title, body, color: draftColor.value, createdAtMs: now, updatedAtMs: now, archivedAtMs: null, deletedAtMs: null, sortKey: String(now), textDirection: "automatic", revision: 1 };
    }
    // A delete/archive request can invalidate this editor while an IPC save is
    // already in flight. The write may finish, but its stale result must never
    // revive the discarded editor or poison the next editing session.
    if (generation !== editorGeneration) return saved;
    draftTarget.value = saved;
    activeNote.value = saved;
    isNew.value = false;
    setSaveState("saved");
    await emitToDock(DOCK_BRIDGE.save, { note: saved, isNew: previous === null });
    return saved;
  } catch (cause) {
    if (generation !== editorGeneration) return null;
    console.error("Flank: saving the note failed", { color: draftColor.value, cause });
    setSaveState("error", cause);
    return null;
  }
}

function flushSave(forceCreate = false): Promise<Note | null> {
  const generation = editorGeneration;
  const persist = () => persistDraft(generation, forceCreate);
  saveQueue = saveQueue.then(persist, persist);
  return saveQueue;
}

async function prepareReload({ requestId }: DockReloadRequest) {
  const label = isPinnedWindow.value ? pinnedWindowLabel(pinnedNoteId.value) : "dock-panel";
  const respond = (ready: boolean) => emitToDock(DOCK_BRIDGE.reloadResult, { requestId, label, ready });
  if (reloadLock.value || imageDialogOpen || pinning.value || (mode.value === "edit" && (titleComposing || editorBody.value?.isComposing()))) {
    await respond(false);
    return;
  }
  reloadLock.value = requestId;
  window.clearTimeout(saveTimer);
  // Invalidate pending open/close continuations, not the editor or its save queue.
  requestSeq += 1;
  stopPanelMotion();
  const paper = root.value?.querySelector<HTMLElement>(".note-panel");
  if (paper && !isPinnedWindow.value) revealPanel(paper);
  await nextTick();
  await previewQueue;
  await saveQueue;
  if (reloadLock.value !== requestId) return;
  const hasUnsavedDraft = () => {
    if (mode.value !== "edit") return false;
    const previous = draftTarget.value;
    const body = draftBody.value;
    if (!previous) return !!(draftTitle.value.trim() || body.trim());
    const title = draftTitle.value.trim() || derivedTitle(body) || t('未命名便签');
    return title !== previous.title || body !== previous.body || draftColor.value !== previous.color;
  };
  if (mode.value === "edit" && (hasUnsavedDraft() || saveState.value === "error")) await flushSave();
  if (reloadLock.value === requestId) await respond(saveState.value !== "error" && !hasUnsavedDraft());
}

function discardEditorState() {
  editorGeneration += 1;
  window.clearTimeout(saveTimer);
  stopPanelMotion();
  open.value = false;
  edgeStaged.value = false;
  mode.value = "closed";
  activeNote.value = null;
  draftTarget.value = null;
  isNew.value = false;
  isPlaceholder.value = false;
  draftTitle.value = "";
  draftBody.value = "";
  editorSession.value += 1;
  setSaveState("idle");
}

async function handleDiscard(payload: DockPanelDiscardPayload) {
  const currentId = draftTarget.value?.id ?? activeNote.value?.id;
  if (currentId === payload.noteId) discardEditorState();
  // Wait for a save that had already crossed the IPC boundary. The Dock will
  // reload the resulting revision before applying delete/archive.
  await saveQueue;
  await emitToDock(DOCK_BRIDGE.discarded, { requestId: payload.requestId });
}

function editNote() {
  if (!activeNote.value || isPlaceholder.value) return;
  draftTarget.value = activeNote.value;
  draftTitle.value = activeNote.value.title;
  draftBody.value = activeNote.value.body;
  draftColor.value = activeNote.value.color;
  isNew.value = false;
  setSaveState("idle");
  editorSession.value++;
  mode.value = "edit";
  if (isPinnedWindow.value) void resizePinnedWindowForMode("edit");
  nextTick(() => editorBody.value?.focusStart());
}

async function finishEditing(isStale: () => boolean = () => false) {
  if (reloadLock.value) return;
  const saved = await flushSave();
  if (reloadLock.value || isStale() || saveState.value === "error") return;
  if (!saved) {
    if (isPinnedWindow.value) {
      if (activeNote.value) {
        draftTarget.value = null;
        mode.value = "preview";
        void resizePinnedWindowForMode("preview");
      }
      return;
    }
    mode.value = "closed";
    open.value = false;
    requestClose();
    return;
  }
  activeNote.value = saved;
  draftTarget.value = null;
  isNew.value = false;
  mode.value = "preview";
  if (isPinnedWindow.value) void resizePinnedWindowForMode("preview");
  await nextTick();
  if (isStale()) return;
  const panel = root.value?.querySelector<HTMLElement>(".note-panel");
  if (panel) {
    const pop = gsap.fromTo(panel, { autoAlpha: .7, scale: .96 }, { autoAlpha: 1, scale: 1, duration: isReducedMotion() ? 0 : .24, ease: "power2.out", clearProps: "transform,opacity,visibility" });
    void hitRegion.run(runMotion(pop));
  }
}

// ---------------------------------------------------------------------------
// Shared CodeMirror surface (also used by the library editor)
// ---------------------------------------------------------------------------

function updateBody(body: string) {
  draftBody.value = body;
  scheduleSave();
}

function updateColor(color: NoteColorId) {
  if (draftColor.value === color) return;
  draftColor.value = color;
  scheduleSave();
}

function setTitleComposing(composing: boolean) {
  titleComposing = composing;
}

function onTitleKeydown(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter') {
    event.preventDefault();
    editorBody.value?.focusStart();
  }
}

function onWindowKeydown(event: KeyboardEvent) {
  if (reloadLock.value || event.isComposing || event.keyCode === 229) return;
  if (event.key === "Escape") {
    if (isPinnedWindow.value) {
      if (mode.value === "edit") void finishEditing();
      return;
    }
    requestClose();
  }
  if (mode.value === "edit" && event.ctrlKey && event.key === "Enter") {
    event.preventDefault();
    void flushSave();
  }
}

async function insertDockImage() {
  if (imageDialogOpen) return;
  imageDialogOpen = true;
  try {
    await editorBody.value?.insertImage();
  } finally {
    imageDialogOpen = false;
  }
}

// ---------------------------------------------------------------------------
// Markdown preview
// ---------------------------------------------------------------------------

function escapeHtml(value: string) {
  return value.replace(/[&<>\"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[character]!);
}

function renderLine(value: string) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function parseMarkdown(body: string): PreviewLine[] {
  return body.split("\n").map((line, index) => {
    const image = line.match(/^\s*!\[([^\]]*)\]\((flank-asset:\/\/[a-f\d]{64}|https?:\/\/[^\s)]+)\)\s*$/i);
    if (image) return { kind: "image", html: "", alt: image[1], src: image[2], index };
    const task = line.match(/^\s*(☐|☑)\s?(.*)$/) || line.match(/^\s*-\s*\[([ xX])\]\s?(.*)$/);
    if (task) return { kind: "task", html: renderLine(task[2] || ""), checked: task[1] === "☑" || /x/i.test(task[1]), index };
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) return { kind: "heading", html: renderLine(heading[2]), level: heading[1].length as 1 | 2 | 3, index };
    const list = line.match(/^\s*[-*+]\s+(.*)$/);
    if (list) return { kind: "list", html: renderLine(list[1]), index };
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) return { kind: "quote", html: renderLine(quote[1]), index };
    return { kind: "paragraph", html: renderLine(line), index };
  });
}

async function onPreviewClick(event: MouseEvent) {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
  if (!link) return;
  event.preventDefault();
  await openExternalUrl(link.href);
}

/**
 * Toggle one task line. Clicks are serialised: each run re-reads the note as the
 * previous save left it, so rapid clicks chain revisions instead of colliding
 * on a stale `expectedRevision`.
 */
function toggleTask(index: number) {
  previewQueue = previewQueue.then(async () => {
    const current = activeNote.value;
    if (!current || isPlaceholder.value || mode.value === "edit") return;
    const lines = current.body.split("\n");
    if (/^\s*☐/.test(lines[index])) lines[index] = lines[index].replace("☐", "☑");
    else if (/^\s*☑/.test(lines[index])) lines[index] = lines[index].replace("☑", "☐");
    else if (/^\s*-\s*\[\s\]/.test(lines[index])) lines[index] = lines[index].replace(/\[\s\]/, "[x]");
    else lines[index] = lines[index].replace(/\[[xX]\]/, "[ ]");
    const body = lines.join("\n");
    try {
      const saved = isTauriRuntime()
        ? await noteService.update({ id: current.id, title: current.title, body, color: current.color, textDirection: current.textDirection, expectedRevision: current.revision })
        : { ...current, body, updatedAtMs: Date.now(), revision: current.revision + 1 };
      // The user may have switched notes while the write was in flight.
      if (activeNote.value?.id === saved.id) activeNote.value = saved;
      await emitToDock(DOCK_BRIDGE.save, { note: saved, isNew: false });
    } catch (cause) {
      console.error("Flank: toggling the task failed", { color: current.color, cause });
      setSaveState("error", cause);
    }
  });
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

onMounted(async () => {
  document.documentElement.classList.add("dock-document");
  document.body.classList.add("dock-document");
  if (!isPinnedWindow.value && root.value && isTauriRuntime() && /Windows NT/i.test(navigator.userAgent)) {
    hitRegion = observePanelHitRegion(root.value);
  }

  const whileEditable = <T,>(handler: (payload: T) => Promise<void>) => (payload: T) => {
    if (!reloadLock.value) void handler(payload);
  };
  if (isPinnedWindow.value) {
    unlistenPinnedInit = await listenOnWebview(DOCK_BRIDGE.pinnedInit, whileEditable(applyPinnedInit));
    unlistenPinnedToggleMode = await listenOnWebview(DOCK_BRIDGE.pinnedToggleMode, whileEditable(handlePinnedToggleMode));
    unlistenPinnedVisibility = await listenOnWebview(DOCK_BRIDGE.pinnedVisibility, whileEditable(handlePinnedVisibility));
  } else {
    unlistenOpen = await listenOnWebview(DOCK_BRIDGE.open, whileEditable(handleOpen));
    unlistenClose = await listenOnWebview(DOCK_BRIDGE.close, whileEditable(handleClose));
    unlistenRailResize = await listenOnWebview<DockRailResizePayload>(DOCK_BRIDGE.railResize, (payload) => { railWidth.value = payload.railWidth; });
  }
  unlistenDiscard = await listenOnWebview(DOCK_BRIDGE.discard, whileEditable(handleDiscard));
  unlistenReloadCancel = await listenOnWebview<DockReloadRequest>(DOCK_BRIDGE.reloadCancel, ({ requestId }) => {
    if (reloadLock.value !== requestId) return;
    reloadLock.value = null;
    if (saveState.value === "typing") scheduleSave();
  });
  unlistenReloadPrepare = await listenOnWebview<DockReloadRequest>(DOCK_BRIDGE.reloadPrepare, (request) => {
    void prepareReload(request).catch((error) => console.error("Unable to prepare Dock panel for reload", error));
  });
  window.addEventListener("keydown", onWindowKeydown);

  try {
    const { listen } = await import("@tauri-apps/api/event");
    unlistenNotesChanged = await listen("notes:changed", async () => {
      if (!open.value || !activeNote.value || mode.value === "edit") return;
      const persisted = await noteService.list({ scope: "active", query: "" });
      const current = persisted.find((note) => note.id === activeNote.value?.id);
      if (current) activeNote.value = current;
      else if (isPinnedWindow.value) {
        void emitToDock(DOCK_BRIDGE.pinnedUnpin, { noteId: activeNote.value.id });
      } else {
        requestClose();
      }
    });
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const panelWindow = getCurrentWindow();
    if (isPinnedWindow.value) {
      unlistenFocus = await panelWindow.onFocusChanged(({ payload: focused }) => {
        const noteId = draftTarget.value?.id ?? activeNote.value?.id ?? pinnedNoteId.value;
        if (!open.value || !noteId) return;
        void emitToDock(DOCK_BRIDGE.pinnedFocus, { noteId, focused });
      });
      unlistenScale = await panelWindow.onScaleChanged(() => {
        if (!open.value) return;
        void resizePinnedWindowForMode(mode.value === "edit" ? "edit" : "preview");
      });
    } else {
      unlistenFocus = await panelWindow.onFocusChanged(({ payload: focused }) => {
        // Opening the native image picker temporarily blurs its owner window.
        // It is not an outside click: keep the editor mounted so the selected
        // asset can be inserted into the original CodeMirror selection.
        if (!open.value || imageDialogOpen) return;
        // Regaining focus cancels the close the rail schedules after a blur, so
        // a quick Alt-Tab away and back never dismisses the panel.
        void emitToDock(focused ? DOCK_BRIDGE.focused : DOCK_BRIDGE.blurred, null);
      });
    }
  } catch {
    // Browser preview has no native panel window.
  }

  if (isPinnedWindow.value && pinnedNoteId.value) {
    await emitToDock(DOCK_BRIDGE.pinnedReady, { noteId: pinnedNoteId.value });
    // Safety fallback if the pinned window was refreshed directly without a Dock handshake.
    pinnedFallbackTimer = window.setTimeout(async () => {
      if (pinnedInitialized || !pinnedNoteId.value || !isTauriRuntime()) return;
      try {
        const persisted = await noteService.list({ scope: "active", query: "" });
        const found = persisted.find((note) => note.id === pinnedNoteId.value);
        if (found) {
          await applyPinnedInit({ note: found, mode: pinnedParams.initialMode, anchorSide: pinnedParams.initialSide });
        }
      } catch {
        // Ignore fallback lookup errors.
      }
    }, 350);
  }
});

onUnmounted(() => {
  document.documentElement.classList.remove("dock-document");
  document.body.classList.remove("dock-document");
  window.clearTimeout(saveTimer);
  window.clearTimeout(saveStateTimer);
  window.clearTimeout(pinnedFallbackTimer);
  unlistenOpen?.();
  unlistenClose?.();
  unlistenFocus?.();
  unlistenScale?.();
  unlistenNotesChanged?.();
  unlistenRailResize?.();
  unlistenDiscard?.();
  unlistenPinnedInit?.();
  unlistenPinnedToggleMode?.();
  unlistenPinnedVisibility?.();
  unlistenReloadPrepare?.();
  unlistenReloadCancel?.();
  reloadLock.value = null;
  hitRegion.dispose();
  window.removeEventListener("keydown", onWindowKeydown);
  stopPanelMotion();
  if (root.value) gsap.killTweensOf(root.value.querySelectorAll("*"));
});
</script>

<template>
  <main ref="root" class="dock-panel-window" :class="[`dock-${side}`, { open, 'edge-staged': edgeStaged, macos: macOS, 'pinned-window': isPinnedWindow }]" :style="{ '--dock-rail': `${railWidth}px` }" :inert.attr="reloadLock ? 'true' : undefined">
    <button v-if="open && !isPinnedWindow" class="panel-dismiss-layer" type="button" :aria-label="t('关闭便签')" @click="requestClose"></button>
    <article v-if="open && mode !== 'closed'" class="note-panel" :class="[mode, { placeholder: isPlaceholder, pinned: isPinnedWindow }]" :style="paperStyle">
      <template v-if="mode === 'preview' && activeNote">
        <header class="panel-header" :title="isPinnedWindow ? t('拖动顶部栏移动便签') : undefined" @pointerdown="onHeaderPointerDown">
          <h1>{{ activeNote.title }}</h1>
          <div v-if="!isPlaceholder" class="panel-actions">
            <button
              class="pin-button"
              :class="{ pinned: isPinnedWindow }"
              data-action="pin"
              type="button"
              :aria-pressed="isPinnedWindow ? 'true' : 'false'"
              :aria-label="isPinnedWindow ? t('取消钉住') : t('钉在桌面')"
              :title="isPinnedWindow ? t('取消钉住') : t('钉在桌面')"
              @click="void togglePin()"
            ><Pin :size="16" :stroke-width="1.9" /></button>
            <button data-action="edit" type="button" :aria-label="t('编辑便签')" :title="t('编辑')" @click="editNote"><svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg></button>
          </div>
        </header>
        <div class="preview-body" @click="onPreviewClick">
          <template v-for="line in previewLines" :key="line.index">
            <component :is="`h${line.level}`" v-if="line.kind === 'heading'" v-html="line.html" />
            <div v-else-if="line.kind === 'task'" class="preview-task" :class="{ done: line.checked }"><button type="button" :disabled="isPlaceholder" :aria-label="line.checked ? t('标记未完成') : t('标记完成')" @click="void toggleTask(line.index)"></button><span v-html="line.html"></span></div>
            <div v-else-if="line.kind === 'list'" class="preview-list"><i></i><span v-html="line.html"></span></div>
            <blockquote v-else-if="line.kind === 'quote'" v-html="line.html" />
            <MarkdownImage v-else-if="line.kind === 'image'" :src="line.src!" :alt="line.alt ?? ''" />
            <p v-else v-html="line.html || '&nbsp;'" />
          </template>
        </div>
      </template>
      <template v-else>
        <header class="editor-header" :title="isPinnedWindow ? t('拖动顶部栏移动便签') : undefined" @pointerdown="onHeaderPointerDown">
          <div><b>{{ isNew ? t('新便签') : t('编辑便签') }}</b><span class="save-state" :class="saveState"><i></i>{{ saveState === "saving" ? t('自动保存中…') : saveState === "saved" ? t('已自动保存') : saveState === "error" ? t('保存失败') : t('自动保存') }}</span></div>
          <div class="editor-header-actions">
            <NoteColorPicker class="dock-color-picker" :model-value="draftColor" :colors="palette" @update:model-value="updateColor" />
            <button
              v-if="!isPlaceholder"
              class="header-icon-button pin-button"
              :class="{ pinned: isPinnedWindow }"
              data-action="pin"
              type="button"
              :aria-pressed="isPinnedWindow ? 'true' : 'false'"
              :aria-label="isPinnedWindow ? t('取消钉住') : t('钉在桌面')"
              :title="isPinnedWindow ? t('取消钉住') : t('钉在桌面')"
              @click="void togglePin()"
            ><Pin :size="16" :stroke-width="1.9" /></button>
            <button
              v-if="isPinnedWindow"
              class="header-icon-button"
              data-action="finish-edit"
              type="button"
              :aria-label="t('完成编辑')"
              :title="t('完成编辑')"
              @click="void finishEditing()"
            ><Check :size="16" :stroke-width="2" /></button>
          </div>
        </header>
        <input v-model="draftTitle" class="editor-title" maxlength="28" :placeholder="t('标题')" @input="scheduleSave" @keydown="onTitleKeydown" @compositionstart="setTitleComposing(true)" @compositionend="setTitleComposing(false)">
        <div class="editor-body-shell">
          <MarkdownEditor ref="editorBody" :key="editorSession" class="editor-body" :model-value="draftBody" @update:model-value="updateBody" />
        </div>
        <footer class="format-bar" @mousedown.prevent>
          <button type="button" :title="t('插入任务')" @click="editorBody?.insertTask()"><ListChecks /></button><i></i>
          <button type="button" :title="t('标题')" @click="editorBody?.format('heading')"><Heading2 /></button>
          <button type="button" :title="t('粗体（在星号中输入）')" @click="editorBody?.format('bold')"><Bold /></button>
          <button type="button" :title="t('斜体（选中文字，或点击后直接输入）')" @click="editorBody?.format('italic')"><Italic /></button>
          <button type="button" :title="t('切换列表')" @click="editorBody?.format('list')"><List /></button>
          <button type="button" :title="t('行内代码（选中文字，或点击后直接输入）')" @click="editorBody?.format('code')"><Code2 /></button><i></i>
          <button type="button" :title="t('插入链接')" @click="editorBody?.insertLink()"><Link2 /></button>
          <button type="button" :title="t('插入本地图片')" @click="insertDockImage"><ImagePlus /></button>
        </footer>
      </template>
    </article>
  </main>
</template>

<style scoped>
.dock-panel-window{width:100vw;height:100vh;position:relative;overflow:hidden;background:transparent;pointer-events:none;user-select:none;-webkit-user-select:none;font-family:var(--note-font,"Noty Display","Microsoft YaHei",Geist,"Segoe UI",sans-serif)}
.note-panel,.note-panel *{pointer-events:auto}
.panel-dismiss-layer{position:absolute;z-index:2;inset:0;padding:0;border:0;background:transparent;pointer-events:auto;cursor:default}
.note-panel{position:absolute;z-index:3;top:50%;right:0;width:380px;overflow:hidden;will-change:transform,opacity;border:1px solid rgba(255,255,255,.28);border-radius:20px;color:var(--paper-ink,#2c2930);background:var(--paper,#ffe78a);box-shadow:none;transform:translateY(-50%);transform-origin:right center}.macos .note-panel{-webkit-backface-visibility:hidden;backface-visibility:hidden}.dock-left .note-panel{left:0;right:auto;transform-origin:left center}.edge-staged.dock-right .note-panel{right:var(--dock-rail,104px)}.edge-staged.dock-left .note-panel{left:var(--dock-rail,104px)}.note-panel::before{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(145deg,rgba(255,255,255,.26),transparent 26%,rgba(107,73,25,.05))}
.note-panel.preview{height:min(490px,72vh)}.note-panel.edit{height:min(560px,78vh)}
.pinned-window .note-panel{position:relative;top:auto;left:auto;right:auto;width:100%;height:100%;box-sizing:border-box;transform:none;transform-origin:center center}
.pinned-window .panel-header,.pinned-window .editor-header{cursor:grab}
.pinned-window .panel-header:active,.pinned-window .editor-header:active{cursor:grabbing}
.pinned-window .panel-header h1{user-select:none;-webkit-user-select:none}
.panel-header{position:relative;z-index:1;height:64px;padding:0 15px 0 19px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid rgba(70,55,30,.11)}.panel-header h1{min-width:0;margin:0;overflow:hidden;color:var(--paper-ink,#29262b);font-size:22px;line-height:1.2;letter-spacing:-.025em;text-overflow:ellipsis;white-space:nowrap;user-select:text;-webkit-user-select:text}.panel-actions,.editor-header-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto}.panel-actions button,.header-icon-button,.panel-close{width:30px;height:30px;padding:0;display:grid;place-items:center;border:0;border-radius:50%;color:var(--paper-ink-soft,rgba(40,35,31,.58));background:rgba(255,255,255,.22);cursor:pointer;transition:background .18s ease,color .18s ease,transform .18s ease,box-shadow .18s ease}.panel-actions button:hover,.header-icon-button:hover,.panel-close:hover{background:rgba(255,255,255,.42);transform:scale(1.06)}.panel-actions svg,.header-icon-button svg,.panel-close svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.pin-button svg{width:15px;height:15px;transform:rotate(32deg);transition:transform .2s cubic-bezier(.22,1,.36,1),fill .18s ease}
.pin-button.pinned{color:var(--paper-ink,#29262b);background:rgba(44,41,48,.16);box-shadow:inset 0 0 0 1px rgba(44,41,48,.2)}
.pin-button.pinned:hover{background:rgba(44,41,48,.24)}
.pin-button.pinned svg{transform:rotate(0deg);fill:currentColor}
.preview-body{position:relative;z-index:1;height:calc(100% - 64px);padding:18px 22px 30px;overflow-y:auto;font-size:var(--note-body-font-size,16px);line-height:1.85;font-synthesis:weight style;user-select:text;-webkit-user-select:text;scrollbar-width:thin;scrollbar-color:rgba(70,55,30,.22) transparent}.preview-body p{min-height:1.7em;margin:2px 0}.preview-body h1,.preview-body h2,.preview-body h3{margin:19px 0 8px;color:var(--paper-ink,#29262b);font-weight:800;line-height:1.3}.preview-body h1{font-size:1.55em}.preview-body h2{font-size:1.35em}.preview-body h3{font-size:1.18em}.preview-body :deep(strong){color:var(--paper-ink,#29262b);font-weight:800}.preview-body :deep(em){font-style:italic}.preview-body :deep(code){padding:2px 5px;border-radius:5px;background:rgba(255,255,255,.28);font-family:"Cascadia Code",Consolas,monospace;font-size:.9em}.preview-body :deep(a){color:#315f9f;text-decoration-thickness:1px;text-underline-offset:2px}.preview-body blockquote{margin:8px 0;padding-left:12px;border-left:3px solid var(--paper-ink-soft,rgba(54,48,53,.3));color:var(--paper-ink-soft,rgba(54,48,53,.72))}
.preview-task,.preview-list{display:flex;align-items:flex-start;gap:9px;margin:5px 0}.preview-task button{width:19px;height:19px;flex:0 0 auto;margin-top:6px;padding:0;display:grid;place-items:center;border:1.6px solid var(--paper-ink-soft,rgba(54,48,53,.48));border-radius:6px;color:var(--paper-ink,#fff);background:rgba(255,255,255,.2);cursor:pointer}.preview-task.done button{border-color:#3d985c;background:#4cab69}.preview-task.done button::after{content:"✓";font-size:13px;font-weight:800;line-height:1}.preview-task.done span{opacity:.55;text-decoration:line-through}.preview-list i{width:5px;height:5px;flex:0 0 auto;margin:10px 5px 0 6px;border-radius:50%;background:currentColor;opacity:.58}
.editor-header{position:relative;z-index:3;height:56px;padding:0 14px 0 19px;display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid rgba(70,55,30,.11)}.editor-header>div:first-child{display:flex;align-items:center;gap:9px;white-space:nowrap}.editor-header b{font-size:13px}.save-state{display:inline-flex;align-items:center;gap:6px;color:var(--paper-ink-soft,rgba(45,39,34,.58));font-size:11px;font-weight:650;transition:opacity .18s ease}.save-state.idle,.save-state.typing{opacity:0}.save-state i{width:6px;height:6px;border-radius:50%;background:var(--paper-ink-soft,rgba(45,39,34,.28))}.save-state.saving i{background:#4e7fc9;animation:panel-pulse .7s ease-in-out infinite alternate}.save-state.saved i{background:#3e9b5d}.save-state.error{color:#a33f3f}.save-state.error i{background:#d34f4f}.dock-color-picker{--color-picker-border:rgba(64,54,45,.18);--color-picker-border-active:rgba(64,54,45,.34);--color-picker-ink:var(--paper-ink-soft,rgba(45,39,34,.62));--color-picker-control:rgba(255,255,255,.18);--color-picker-control-hover:rgba(255,255,255,.32)}
.editor-title{position:relative;z-index:1;width:100%;height:78px;padding:20px 22px 10px;border:0;outline:0;color:var(--paper-ink,#29262b);background:transparent;font-size:27px;font-weight:700;line-height:1.2;letter-spacing:-.035em}.editor-title::placeholder{color:var(--paper-ink-soft,rgba(45,39,34,.4))}.editor-body-shell{position:relative;z-index:1;height:calc(100% - 188px);min-height:0}.editor-title,.editor-body{user-select:text;-webkit-user-select:text}.editor-body{position:absolute;inset:0;font-size:var(--note-body-font-size,16px);line-height:1.85;--editor-padding-top:10px;--editor-padding-x:22px;--editor-placeholder:var(--paper-ink-soft,rgba(45,39,34,.4));--editor-scrollbar:rgba(70,55,30,.28)}
.format-bar{position:absolute;z-index:2;left:0;right:0;bottom:0;height:54px;padding:0 18px;display:flex;align-items:center;gap:5px;border-top:1px solid rgba(70,55,30,.1);background:rgba(255,255,255,.12)}.format-bar button{width:32px;height:32px;padding:0;display:grid;place-items:center;border:0;border-radius:8px;color:var(--paper-ink-soft,rgba(43,38,42,.66));background:transparent;cursor:pointer;font-weight:750}.format-bar button:hover{color:#29242a;background:rgba(255,255,255,.36)}.format-bar svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.format-bar>i{width:1px;height:20px;margin:0 3px;background:rgba(70,55,30,.13)}.format-bar>span{margin-left:auto;color:rgba(45,39,34,.5);font-size:10px;white-space:nowrap}
@keyframes panel-pulse{to{opacity:.35;transform:scale(.72)}}
@media(max-width:500px){.format-bar>span{display:none}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style>
