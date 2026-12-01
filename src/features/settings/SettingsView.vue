<script setup lang="ts">
import { t } from '../../services/i18n';
import { failureReason, showNotification as showToast } from "../../services/notificationService";
import { dockLayout } from "../dock/layout";
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from "vue";
import { isTauri } from "@tauri-apps/api/core";
import type { Update } from "@tauri-apps/plugin-updater";
import { savedSettings, settingsLoaded, settingsPending, settingsError, initializeSettings, saveSettingsPatch, flushSettings } from "../../services/settingsService";
import {
  availableVersion,
  checkForUpdate,
  downloadInstallAndRelaunch,
  manualUpdateCheckRequested,
  takeManualUpdateCheckRequest,
} from "../../services/updateService";
import {
  ArrowLeft,
  ChevronDown,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-vue-next";
import { useAppStore } from "../../app/stores/app";
import SegmentedControl from "../../components/SegmentedControl.vue";
import type { AppSettings } from "../../contracts/app";
import { MAX_CUSTOM_NOTE_COLORS, type NoteColorOption } from "../../contracts/note";
import { appService } from "../../services/appService";
import { openExternalUrl } from "../../services/assetService";
import { noteFontOptions, noteFontStack } from "../../contracts/fonts";
import {
  defaultNewNoteShortcut,
  recordShortcut,
  resolveShortcut,
  shortcutPlatform,
  shortcutProblem,
  shortcutTokens,
  type ShortcutProblem,
} from "./shortcutRecorder";
import {
  builtinNoteColors,
  createNoteColorId,
  isBuiltinNoteColor,
  noteColorCss,
} from "../../services/noteColorService";

type SectionId = "general" | "shortcuts" | "dock" | "privacy" | "updates";

const emit = defineEmits<{ close: [] }>();

const app = useAppStore();
const activeSection = ref<SectionId>("general");
const settingsRoot = ref<HTMLElement | null>(null);
const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

function handleSettingsKey(event: KeyboardEvent) {
  if (event.key === "Escape") {
    event.stopPropagation();
    void closeSettings();
  }
  if (event.key !== "Tab") return;
  const controls = [...(settingsRoot.value?.querySelectorAll<HTMLElement>('button:not(:disabled),select:not(:disabled),input:not(:disabled),[tabindex="0"]') ?? [])].filter(el => el.getClientRects().length && !el.closest('fieldset:disabled'));
  const first = controls[0], last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}

// ---------------------------------------------------------------------------
// Select fields
// ---------------------------------------------------------------------------
/**
 * A <select> receives a trailing focus/click event once its native popup closes,
 * so opening is driven by the pointer/key press that actually opens the menu and
 * closing by a committed choice or by leaving the field.
 */
const openSelect = ref<string | null>(null);

function selectHandlers(id: string) {
  return {
    onPointerdown: () => { openSelect.value = id; },
    onKeydown: (event: KeyboardEvent) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) openSelect.value = id;
    },
    onChange: () => { openSelect.value = null; },
    onBlur: () => { openSelect.value = null; },
  };
}

const themeOptions = computed<{ value: AppSettings["theme"]; label: string }[]>(() => [
  { value: "system", label: t('跟随系统') },
  { value: "light", label: t('浅色') },
  { value: "dark", label: t('深色') },
]);

const dockSideOptions = computed<{ value: AppSettings["dockSide"]; label: string }[]>(() => [
  { value: "left", label: t('左侧') },
  { value: "right", label: t('右侧') },
]);

const dockSizeOptions = computed<{ value: AppSettings["dockSize"]; label: string }[]>(() => [
  { value: "small", label: t('紧凑') },
  { value: "medium", label: t('标准') },
  { value: "large", label: t('宽松') },
]);

const dockCountOptions: { value: number; label: string }[] = [5, 7, 9, 12].map((count) => ({ value: count, label: String(count) }));


const settings = reactive<AppSettings>({ ...savedSettings.value });
const recommendedDockCount = ref(7);
const desktop = isTauri();
let syncing = false;
let previous = { ...settings };

function syncSavedSettings() {
  syncing = true;
  Object.assign(settings, savedSettings.value);
  customColors.value = (settings.customColors ?? []).map((color) => ({ ...color }));
  previous = { ...settings };
  syncing = false;
}
let savedToastTimer: ReturnType<typeof setTimeout> | undefined;
watch(savedSettings, () => { if (!settingsPending.value) syncSavedSettings(); }, { deep: true });
watch(settingsPending, (count, previous) => {
  if (!count) syncSavedSettings();
  clearTimeout(savedToastTimer);
  if (count || !previous) return;
  savedToastTimer = setTimeout(() => {
    if (!settingsPending.value && !settingsError.value) showToast(t('设置已保存'), "success");
  }, 500);
});

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------
type UpdateState = "idle" | "checking" | "available" | "downloading" | "error";
const updateState = ref<UpdateState>("idle");
// The Update handle owns a backend resource, so it must not be made deeply reactive.
const pendingUpdate = shallowRef<Update | null>(null);
const updatePercent = ref(0);

const platformLabel = /Mac/i.test(navigator.userAgent) ? "macOS" : "Windows x64";

/** GitHub Releases is the single source of truth for published release notes. */
const RELEASES_URL = "https://github.com/qbbmnnnnnn/flank/releases";

async function openReleaseNotes() {
  if (await openExternalUrl(RELEASES_URL)) return;
  showToast(t('无法打开浏览器，请手动访问 GitHub 发布页面'), "error");
}

const updateTitle = computed(() => {
  switch (updateState.value) {
    case "checking": return t('正在检查更新…');
    case "available": return t('发现新版本 {version}', { version: availableVersion.value ?? '' });
    case "downloading": return t('正在下载新版本…');
    case "error": return t('检查更新失败，请稍后重试');
    default: return t('当前已是最新版本');
  }
});

const updateBadge = computed(() => {
  switch (updateState.value) {
    case "checking": return t('检查中');
    case "available": return t('可更新');
    case "downloading": return `${updatePercent.value}%`;
    case "error": return t('检查失败');
    default: return t('已是最新');
  }
});

const updateBadgeClass = computed(() => {
  switch (updateState.value) {
    case "available": return "available";
    case "checking":
    case "downloading": return "busy";
    case "error": return "error";
    default: return "";
  }
});

async function runUpdateCheck(options: { silent?: boolean } = {}) {
  if (updateState.value === "checking" || updateState.value === "downloading") return;
  updateState.value = "checking";
  try {
    const update = await checkForUpdate();
    if (!update) {
      pendingUpdate.value = null;
      updateState.value = "idle";
      if (!options.silent) showToast(t('当前已是最新版本'), "success");
      return;
    }
    pendingUpdate.value = update;
    updateState.value = "available";
  } catch (cause) {
    updateState.value = "error";
    console.error("Flank: update check failed", cause);
    const reason = failureReason(cause);
    if (!options.silent) showToast(reason ? `${t('检查更新失败，请稍后重试')} · ${reason}` : t('检查更新失败，请稍后重试'), "error");
  }
}

function consumeManualUpdateCheckRequest() {
  if (!takeManualUpdateCheckRequest()) return;
  activeSection.value = "updates";
  void runUpdateCheck();
}

watch(manualUpdateCheckRequested, (requested) => {
  if (requested) consumeManualUpdateCheckRequest();
});

async function installUpdate() {
  if (updateState.value === "downloading") return;
  let update = pendingUpdate.value;
  if (!update) {
    // The background checker only announced a version; obtain our own handle.
    try {
      update = await checkForUpdate();
    } catch {
      update = null;
    }
    if (!update) {
      updateState.value = "idle";
      showToast(t('检查更新失败，请稍后重试'), "error");
      return;
    }
    pendingUpdate.value = update;
  }
  updatePercent.value = 0;
  updateState.value = "downloading";
  try {
    await downloadInstallAndRelaunch(update, ({ downloaded, total }) => {
      updatePercent.value = total ? Math.min(100, Math.round((downloaded / total) * 100)) : 0;
    });
    // Windows exits the app from inside the installer, so this is unreachable there.
    updateState.value = "idle";
  } catch (cause) {
    updateState.value = "error";
    console.error("Flank: update install failed", cause);
    const reason = failureReason(cause);
    showToast(reason ? `${t('更新安装失败，请稍后重试')} · ${reason}` : t('更新安装失败，请稍后重试'), "error");
  }
}

const dockCountWarning = computed(() => settings.dockVisibleCount > recommendedDockCount.value);

// Larger cards leave less room, so the recommendation follows the chosen size.
watch(() => settings.dockSize, () => void updateDockRecommendation());

function clampDockCount() {
  settings.dockVisibleCount = Math.min(12, Math.max(5, Math.round(Number(settings.dockVisibleCount) || 5)));
}

async function updateDockRecommendation() {
  try {
    const [{ currentMonitor, monitorFromPoint }, { getAllWebviewWindows }] = await Promise.all([
      import("@tauri-apps/api/window"),
      import("@tauri-apps/api/webviewWindow"),
    ]);
    const dock = (await getAllWebviewWindows()).find((item) => item.label === "dock");
    let monitor = await currentMonitor();
    if (dock) {
      const [position, size] = await Promise.all([dock.outerPosition(), dock.outerSize()]);
      monitor = await monitorFromPoint(position.x + size.width / 2, position.y + size.height / 2) ?? monitor;
    }
    const logicalHeight = monitor ? monitor.size.height / monitor.scaleFactor : window.screen.availHeight;
    recommendedDockCount.value = dockLayout(12, 12, logicalHeight, settings.dockSize).count;
  } catch {
    const logicalHeight = window.screen.availHeight || 1080;
    recommendedDockCount.value = dockLayout(12, 12, logicalHeight, settings.dockSize).count;
  }
}

async function loadSettings() {
  await initializeSettings();
  syncSavedSettings();
  if (settingsError.value) showToast(t(settingsError.value), "error");
}

watch(settings, () => {
  if (syncing || !settingsLoaded.value) return;
  const patch = Object.fromEntries(Object.entries(settings).filter(([key, value]) => value !== previous[key as keyof AppSettings])) as Partial<AppSettings>;
  previous = { ...settings };
  if (!Object.keys(patch).length) return;
  void saveSettingsPatch(patch).catch((cause: unknown) => {
    const reason = failureReason(cause);
    console.error("Flank: saving settings failed", cause);
    showToast(reason ? `${t('设置保存失败，已恢复为已保存的设置')} · ${reason}` : t('设置保存失败，已恢复为已保存的设置'), "error");
  });
}, { deep: true, flush: "sync" });

const sections = [
  { id: "general", label: "通用", title: "通用设置", eyebrow: "GENERAL", subtitle: "定制 FLANK 的显示方式、启动行为与全局快捷键。", caption: "外观与启动", icon: Settings2 },
  { id: "dock", label: "便签栏", title: "便签栏", eyebrow: "DOCK", subtitle: "调整便签栏的位置、数量，以及新建便签的默认外观。", caption: "位置与外观", icon: PanelRight },
  // { id: "privacy", label: "数据与隐私", title: "数据与隐私", eyebrow: "PRIVACY", subtitle: "管理本地数据、导入、导出与备份。", caption: "本地存储", icon: ShieldCheck },
  { id: "updates", label: "更新", title: "更新", eyebrow: "UPDATES", subtitle: "查看版本信息与更新偏好。", caption: "版本与发布", icon: RefreshCw },
] satisfies Array<{ id: SectionId; label: string; title: string; eyebrow: string; subtitle: string; caption: string; icon: unknown }>;

const activeMeta = computed(() => sections.find((section) => section.id === activeSection.value)!);

// New notes always take a random color from the pool; only its contents are editable.
const customColors = ref<NoteColorOption[]>([]);
const nextColorValue = ref("#a9e5d1");
const colorPool = computed(() => [...builtinNoteColors, ...customColors.value]);
const canAddColor = computed(() => customColors.value.length < MAX_CUSTOM_NOTE_COLORS);

function swatch(color: NoteColorOption): string {
  return color.value ?? noteColorCss(color.id);
}

function commitCustomColors() {
  settings.customColors = customColors.value.map((color) => ({ ...color }));
}

function addCustomColor(event: Event) {
  const value = (event.target as HTMLInputElement).value.toLowerCase();
  if (!canAddColor.value) {
    showToast(t('颜色池最多可添加 {count} 种颜色', { count: MAX_CUSTOM_NOTE_COLORS }), "error");
    return;
  }
  customColors.value = [...customColors.value, { id: createNoteColorId(), name: `${t('自定义')} ${customColors.value.length + 1}`, value }];
  commitCustomColors();
}

function updateCustomColor(id: string, event: Event) {
  const value = (event.target as HTMLInputElement).value.toLowerCase();
  const target = customColors.value.find((color) => color.id === id);
  if (!target) return;
  target.value = value;
  commitCustomColors();
}

function removeCustomColor(id: string) {
  customColors.value = customColors.value.filter((color) => color.id !== id);
  commitCustomColors();
}



async function closeSettings() {
  await flushSettings();
  emit("close");
}

function chooseSection(id: SectionId) {
  activeSection.value = id;
  stopShortcutRecording();
}

async function openDockWindow() {
  try {
    const visible = await appService.toggleDockWindow();
    showToast(visible ? t('便签栏已显示') : t('便签栏已隐藏'), "success");
  } catch {
    showToast(t('浏览器预览中可通过 /#/dock 查看便签栏'), "info");
  }
}

// ---------------------------------------------------------------------------
// Global shortcuts
// ---------------------------------------------------------------------------

const shortcutPlatformName = shortcutPlatform();
const recordingShortcut = ref(false);
const shortcutSaving = ref(false);
/** `null` until the desktop reports; `false` when the OS refused the saved combo. */
const shortcutRegistered = ref<boolean | null>(null);
const shortcutFailure = ref("");

const newNoteShortcut = computed(() => resolveShortcut(settings.newNoteShortcut, shortcutPlatformName));
const newNoteTokens = computed(() => shortcutTokens(newNoteShortcut.value, shortcutPlatformName));
const newNoteIsDefault = computed(() => !settings.newNoteShortcut.trim());

const SHORTCUT_PROBLEMS: Record<ShortcutProblem, string> = {
  modifiers: shortcutPlatformName === "macos"
    ? "快捷键需包含 ⌘、⌥ 或 ⌃，F 键可单独使用"
    : "快捷键需包含 Ctrl、Alt 或 Win，F 键可单独使用",
  reserved: shortcutPlatformName === "macos"
    ? "该组合已被 macOS 保留，请换一个组合"
    : "该组合已被 Windows 保留，请换一个组合",
  app: "该组合与 FLANK 内的搜索或编辑快捷键冲突，请换一个组合",
};

function stopShortcutRecording() {
  recordingShortcut.value = false;
}

function toggleShortcutRecording() {
  if (shortcutSaving.value) return;
  shortcutFailure.value = "";
  recordingShortcut.value = !recordingShortcut.value;
  if (recordingShortcut.value) showToast(t('请按下新的快捷键组合'), "info");
}

async function onShortcutKeydown(event: KeyboardEvent) {
  if (!recordingShortcut.value) return;
  // Escape cancels the recording instead of closing Settings; Tab stays on the recorder.
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape" && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
    stopShortcutRecording();
    return;
  }
  const recorded = recordShortcut(event, shortcutPlatformName);
  if (recorded.kind === "waiting") return;
  stopShortcutRecording();
  if (recorded.kind === "unsupported") {
    shortcutFailure.value = t('不支持该按键，请换一个组合');
    return;
  }
  const problem = shortcutProblem(recorded.accelerator, shortcutPlatformName);
  if (problem) {
    shortcutFailure.value = t(SHORTCUT_PROBLEMS[problem]);
    return;
  }
  await saveShortcut(recorded.accelerator);
}

async function saveShortcut(accelerator: string) {
  // The platform default is stored empty so it follows the OS the app runs on.
  const saved = accelerator === defaultNewNoteShortcut(shortcutPlatformName) ? "" : accelerator;
  shortcutFailure.value = "";
  if (saved === settings.newNoteShortcut) {
    // Re-recording the current combo asks the OS for it again (it may have been taken at startup).
    if (shortcutRegistered.value === false) await retryShortcut();
    return;
  }
  shortcutSaving.value = true;
  try {
    await saveSettingsPatch({ newNoteShortcut: saved });
  } catch (cause) {
    // The native layer refuses the change before saving, so the previous shortcut stays active.
    reportShortcutFailure(cause);
  } finally {
    shortcutSaving.value = false;
    await refreshShortcutStatus();
  }
}

async function retryShortcut() {
  shortcutSaving.value = true;
  try {
    await appService.registerNewNoteShortcut();
  } catch (cause) {
    reportShortcutFailure(cause);
  } finally {
    shortcutSaving.value = false;
    await refreshShortcutStatus();
  }
}

function reportShortcutFailure(cause: unknown) {
  const code = (cause as { code?: unknown } | null)?.code;
  shortcutFailure.value = t(code === "shortcut_conflict"
    ? '快捷键已被系统或其他应用占用，已保留原快捷键'
    : code === "validation_error" ? '不支持该快捷键组合，已保留原快捷键' : '快捷键保存失败，已保留原快捷键');
  showToast(shortcutFailure.value, "error");
}

async function resetShortcut() {
  await saveShortcut(defaultNewNoteShortcut(shortcutPlatformName));
}

async function refreshShortcutStatus() {
  try {
    shortcutRegistered.value = desktop ? await appService.newNoteShortcutRegistered() : null;
  } catch {
    shortcutRegistered.value = null;
  }
}

onMounted(async () => {
  await Promise.all([app.initialize(), loadSettings(), updateDockRecommendation(), refreshShortcutStatus()]);
  // The Rust-side checker may have announced an update before this page mounted.
  if (availableVersion.value) updateState.value = "available";
  consumeManualUpdateCheckRequest();
  await nextTick();
  settingsRoot.value?.querySelector<HTMLElement>('.settings-modal-close')?.focus();
});
onUnmounted(() => {
  clearTimeout(savedToastTimer);
  if (returnFocus?.isConnected) returnFocus.focus();
});
</script>

<template>
  <main ref="settingsRoot" class="settings-app embedded" role="dialog" aria-modal="true" aria-labelledby="settings-heading" @keydown="handleSettingsKey">
    <button class="settings-modal-close" type="button" :aria-label="t('关闭设置')" @click="closeSettings"><X /></button>
    <aside class="sidebar" :aria-label="t('设置分类')">
      <!-- <div class="brand settings-brand">
        <img src="/noty-logo.png" alt="" />
        <div><strong>NOTY</strong><small>灵感停靠站</small></div>
      </div> -->

      <nav class="settings-nav">
        <button
          v-for="section in sections"
          :key="section.id"
          class="nav-item"
          :class="{ active: activeSection === section.id }"
          type="button"
          :aria-current="activeSection === section.id ? 'page' : undefined"
          @click="chooseSection(section.id)"
        >
          <component :is="section.icon" aria-hidden="true" />
          <span><b>{{ t(section.label) }}</b><small>{{ t(section.caption) }}</small></span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <button type="button" class="library-link" @click="closeSettings">
          <ArrowLeft aria-hidden="true" />
          <span>{{ t('返回便签库') }}</span><kbd>Ctrl Alt L</kbd>
        </button>
        <div class="runtime-state" :class="{ ready: app.ready, error: app.error }">
          <span class="runtime-dot"></span>
          <span v-if="app.loading">{{ t('正在连接本地数据…') }}</span>
          <span v-else-if="app.error">{{ t('界面预览模式') }}</span>
          <span v-else>{{ t('本地数据已就绪') }}</span>
        </div>
      </div>
    </aside>

    <section class="settings-main">
      <header class="content-header">
        <div>
          <p>{{ activeMeta.eyebrow }}</p>
          <h1 id="settings-heading">{{ t(activeMeta.title) }}</h1>
          <span class="content-subtitle">{{ t(activeMeta.subtitle) }}</span>
        </div>
        <button class="dock-launch" type="button" @click="openDockWindow">
          <span class="dock-launch-icon" aria-hidden="true"><i></i><i></i><i></i></span>
          {{ t('显示便签栏') }}
          <kbd>Ctrl Alt N</kbd>
        </button>
      </header>

      <fieldset class="settings-fields" :disabled="!settingsLoaded">
      <div class="content-scroll">
        <div v-if="activeSection === 'general'" class="settings-page general-page">
          <section class="settings-group appearance-group">
            <div class="group-heading"><div><h2>{{ t('外观与语言') }}</h2><p>{{ t('界面语言与整体颜色模式') }}</p></div></div>
            <div class="setting-row">
              <div class="setting-copy"><b>{{ t('界面语言') }}</b><span>{{ t('更改后应用到所有窗口') }}</span></div>
              <span class="select-field" :class="{ open: openSelect === 'language' }"><select v-model="settings.language" v-bind="selectHandlers('language')" :aria-label="t('界面语言')"><option value="zh-CN">简体中文</option><option value="en-US">English</option></select><ChevronDown class="select-chevron" aria-hidden="true" /></span>
            </div>
            <div class="setting-row">
              <div class="setting-copy"><b>{{ t('颜色主题') }}</b></div>
              <SegmentedControl v-model="settings.theme" :options="themeOptions" :aria-label="t('颜色主题')" />
            </div>
          </section>

          <section class="settings-group startup-group">
            <div class="group-heading"><div><h2>{{ t('启动与关闭') }}</h2><p>{{ t('控制 FLANK 在系统中的运行方式。') }}</p></div></div>
            <label class="setting-row clickable">
              <div class="setting-copy"><b>{{ t('登录时启动 FLANK') }}</b><span>{{ desktop ? t('启动后保持在后台，不主动打开窗口') : t('请在桌面应用中设置登录启动') }}</span></div>
              <input v-model="settings.launchAtLogin" :disabled="!desktop" class="switch-input" type="checkbox"><span class="switch" aria-hidden="true"></span>
            </label>
            <div class="setting-row">
              <div class="setting-copy"><b>{{ t('关闭主窗口时') }}</b></div>
              <span class="select-field" :class="{ open: openSelect === 'closeBehavior' }"><select v-model="settings.closeBehavior" v-bind="selectHandlers('closeBehavior')" :aria-label="t('关闭主窗口时')"><option value="background">{{ t('后台运行') }}</option><option value="quit">{{ t('退出 FLANK') }}</option></select><ChevronDown class="select-chevron" aria-hidden="true" /></span>
            </div>
          </section>

          <section class="settings-group" data-testid="shortcut-settings">
            <div class="group-heading"><div><h2>{{ t('快捷键') }}</h2><p>{{ t('全局快捷键在任意应用中生效；点击组合键后按下新的按键，Esc 取消录制。') }}</p></div></div>
            <div class="shortcut-row">
              <div class="setting-copy">
                <b>{{ t('新建便签') }}</b>
                <span>{{ t('按下后立即弹出新建便签窗口并进入编辑') }}</span>
                <em v-if="shortcutFailure || shortcutRegistered === false" class="setting-warning" data-testid="shortcut-status" role="alert">{{ shortcutFailure || t('当前快捷键未能生效，可能已被其他应用占用；请重新设置或恢复默认。') }}</em>
              </div>
              <div class="shortcut-actions">
                <button class="key-recorder" :class="{ recording: recordingShortcut }" type="button" data-testid="shortcut-recorder" :aria-label="t('新建便签快捷键')" :aria-pressed="recordingShortcut ? 'true' : 'false'" :disabled="shortcutSaving" @click="toggleShortcutRecording" @keydown="onShortcutKeydown" @blur="stopShortcutRecording">
                  <template v-if="recordingShortcut"><span class="recording-dot"></span>{{ t('请按快捷键') }}</template>
                  <template v-else><kbd v-for="token in newNoteTokens" :key="token">{{ token }}</kbd></template>
                </button>
                <button class="text-button" type="button" data-testid="shortcut-reset" :disabled="newNoteIsDefault || shortcutSaving" @click="resetShortcut">{{ t('恢复默认') }}</button>
              </div>
            </div>
          </section>
        </div>

        <div v-else-if="activeSection === 'dock'" class="settings-page dock-page">
          <section class="dock-preview-card">
            <div class="preview-copy"><span>{{ t('实时预览') }}</span><h2>{{ t('让便签栏待在') }}<br>{{ t('最顺手的位置。') }}</h2><p>{{ t('它会贴附在屏幕边缘，悬停时安静展开。') }}</p></div>
            <div class="mini-screen" :class="`side-${settings.dockSide}`">
              <div class="mini-wallpaper"></div><div class="mini-dock" :class="`size-${settings.dockSize}`"><i style="--paper:var(--note-lemon)">{{ t('今') }}</i><i style="--paper:var(--note-peach)">{{ t('待') }}</i><i style="--paper:var(--note-mint)">{{ t('读') }}</i><span>＋</span></div>
            </div>
          </section>
          <section class="settings-group">
            <label class="setting-row clickable"><div class="setting-copy"><b>{{ t('启用 Dock') }}</b><span>{{ t('关闭后仍可通过系统托盘、菜单栏或主窗口重新启用') }}</span></div><input v-model="settings.dockEnabled" class="switch-input" type="checkbox"><span class="switch"></span></label>
            <div class="setting-row align-start">
              <div class="setting-copy"><b>{{ t('每次展示数量') }}</b><span>{{ t('默认最多显示 5 个完整便签；不足上限时随数量增高，超出后滚动') }}<br>{{ t('当前屏幕最多容纳') }} {{ recommendedDockCount }} {{ t('个') }}<br><em v-if="dockCountWarning" class="setting-warning">{{ t('设置已保留，实际数量会按屏幕安全空间调整') }}</em></span></div>
              <div class="dock-count-control"><SegmentedControl v-model="settings.dockVisibleCount" :options="dockCountOptions" :aria-label="t('每次展示数量')" /><label>{{ t('自定义') }} <input v-model.number="settings.dockVisibleCount" type="number" min="5" max="12" step="1" @change="clampDockCount"></label></div>
            </div>
            <div class="setting-row">
              <div class="setting-copy"><b>{{ t('屏幕边缘') }}</b><span>{{ t('固定在所选屏幕边缘的居中位置') }}</span></div>
              <SegmentedControl v-model="settings.dockSide" :options="dockSideOptions" :aria-label="t('屏幕边缘')" />
            </div>
            <!-- <div class="setting-row">
              <div class="setting-copy"><b>{{ t('垂直位置') }}</b><span>{{ t('始终居中，随便签栏高度自动调整') }}</span></div>
            </div> -->
            <div class="setting-row">
              <div class="setting-copy"><b>{{ t('便签栏大小') }}</b><span>{{ t('不会改变便签正文的字体大小') }}</span></div>
              <SegmentedControl v-model="settings.dockSize" :options="dockSizeOptions" :aria-label="t('便签栏大小')" />
            </div>
          </section>
          <!-- <section class="settings-group">
            <label class="setting-row clickable"><div class="setting-copy"><b>{{ t('悬停动画') }}</b><span>{{ t('按指针距离放大当前便签和相邻便签') }}</span></div><input v-model="settings.hoverAnimation" class="switch-input" type="checkbox"><span class="switch"></span></label>
            <div class="setting-row"><div class="setting-copy"><b>{{ t('快捷操作延迟') }}</b><span>{{ t('持续悬停后显示归档与删除') }}</span></div><select v-model="settings.actionDelay"><option :value="0.6">{{ t('0.6 秒') }}</option><option :value="1">{{ t('1 秒') }}</option><option :value="1.5">{{ t('1.5 秒') }}</option></select></div>
            <div class="setting-row"><div class="setting-copy"><b>{{ t('全屏应用') }}</b><span>{{ t('播放视频、演示或游戏时的行为') }}</span></div><select v-model="settings.fullscreenBehavior"><option value="hide">{{ t('自动隐藏') }}</option><option value="show">{{ t('保持可见') }}</option></select></div>
            <div class="setting-row"><div class="setting-copy"><b>{{ t('召出时显示器') }}</b><span>{{ t('多显示器环境中的优先规则') }}</span></div><select v-model="settings.displayPreference"><option value="cursor">{{ t('鼠标所在屏幕') }}</option><option value="active">{{ t('活动窗口所在屏幕') }}</option><option value="primary">{{ t('主显示器') }}</option></select></div>
          </section> -->
          <section class="settings-group">
            <div class="group-heading"><div><h2>{{ t('编辑体验') }}</h2><p>{{ t('设置所有新建和已有便签的阅读体验。') }}</p></div></div>
            <div class="setting-row"><div class="setting-copy"><b>{{ t('字体') }}</b><span>{{ t('便签正文、Markdown 预览与整个界面统一使用的字体') }}</span></div><div class="font-picker"><span class="select-field" :class="{ open: openSelect === 'font' }"><select v-model="settings.font" v-bind="selectHandlers('font')" class="font-select" :style="{ fontFamily: noteFontStack(settings.font) }" :aria-label="t('字体')"><option v-for="option in noteFontOptions" :key="option.id" :value="option.id" :style="{ fontFamily: option.stack }">{{ t(option.name) }}</option></select><ChevronDown class="select-chevron" aria-hidden="true" /></span></div></div>
            <div class="setting-row"><div class="setting-copy"><b>{{ t('正文字号') }}</b><span>{{ settings.fontSize }} px</span></div><input v-model.number="settings.fontSize" class="range short" type="range" min="13" max="22" step="1"></div>
            <!-- <div class="setting-row"><div class="setting-copy"><b>{{ t('默认文字方向') }}</b><span>{{ t('支持 Arabic / Hebrew 基础 RTL') }}</span></div><select v-model="settings.textDirection"><option value="automatic">{{ t('自动检测') }}</option><option value="ltr">{{ t('从左到右') }}</option><option value="rtl">{{ t('从右到左') }}</option></select></div> -->
            <!-- <label class="setting-row clickable"><div class="setting-copy"><b>{{ t('启用 Markdown') }}</b><span>{{ t('支持标题、粗体、列表、任务与行内代码') }}</span></div><input v-model="settings.markdown" class="switch-input" type="checkbox"><span class="switch"></span></label> -->
          </section>
          <section class="settings-group color-settings">
            <div class="group-heading"><div><h2>{{ t('新便签颜色') }}</h2><p>{{ t('新建便签会从颜色池中随机选取一种颜色，之后可在编辑器中更改。') }}</p></div><span class="pool-count">{{ customColors.length }} / {{ MAX_CUSTOM_NOTE_COLORS }}</span></div>
            <!-- <div class="color-option">
              <span class="color-random"><i v-for="color in colorPool" :key="color.id" :style="{ background: swatch(color) }"></i></span>
              <div><b>{{ t('每次随机选择') }}</b><small>{{ t('颜色池共 {count} 种颜色，内置 6 种不可修改', { count: colorPool.length }) }}</small></div>
              <em>{{ t('固定') }}</em>
            </div> -->
            <div class="color-pool">
              <div v-for="color in colorPool" :key="color.id" class="pool-item" :class="{ custom: !isBuiltinNoteColor(color.id) }">
                <span class="pool-chip" :style="{ background: swatch(color) }"></span>
                <template v-if="isBuiltinNoteColor(color.id)">
                  <b>{{ color.name }}</b><small class="pool-tag">{{ t('内置') }}</small>
                </template>
                <template v-else>
                  <input v-model="color.name" class="pool-name" maxlength="24" :aria-label="t('颜色名称')" @change="commitCustomColors">
                  <div class="pool-actions">
                    <label class="pool-action" :title="t('编辑颜色')">
                      <input type="color" :value="color.value" :aria-label="t('编辑颜色')" @change="updateCustomColor(color.id, $event)">
                      <Pencil aria-hidden="true" />
                    </label>
                    <button class="pool-action danger" type="button" :title="t('删除颜色')" :aria-label="t('删除颜色')" @click="removeCustomColor(color.id)"><Trash2 aria-hidden="true" /></button>
                  </div>
                </template>
              </div>
              <label v-if="canAddColor" class="pool-item add">
                <input type="color" :value="nextColorValue" :aria-label="t('添加颜色')" @change="addCustomColor($event)">
                <span class="pool-chip add-chip"><Plus aria-hidden="true" /></span>
                <b>{{ t('添加颜色') }}</b>
              </label>
            </div>
          </section>
        </div>

        <!-- <div v-else-if="activeSection === 'privacy'" class="settings-page">
          <div class="privacy-hero"><div class="shield"><svg viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.7 2.9 8.2 7 10 4.1-1.8 7-5.3 7-10V6Z"/><path d="m9 12 2 2 4-5"/></svg></div><div><span>LOCAL-FIRST</span><h2>你的便签，默认只属于你。</h2><p>正文加密保存在本机。Flank 无账号、无产品遥测，也不会上传你的便签内容。</p></div></div>
          <section class="settings-group">
            <div class="setting-row"><div class="setting-copy path-copy"><b>数据位置</b><span>%APPDATA%\Flank\data</span></div><button class="secondary-button" type="button" @click="showToast('数据目录将在 Tauri 接口接入后打开')">打开文件夹</button></div>
            <div class="privacy-facts"><div><i class="green"></i><p><b>正文</b><span>使用设备密钥加密</span></p></div><div><i class="amber"></i><p><b>标题与元数据</b><span>为检索与排序明文保存</span></p></div><div><i class="blue"></i><p><b>网络</b><span>仅用于可关闭的更新检查</span></p></div></div>
          </section>
          <section class="action-grid">
            <button type="button" @click="showToast('选择要导入的 .stickies、Markdown 或 TXT 文件')"><span class="action-symbol">↘</span><b>导入便签</b><small>.stickies v2、Markdown、TXT</small></button>
            <button type="button" @click="showToast('导出前将提示明文文件风险')"><span class="action-symbol">↗</span><b>导出便签</b><small>兼容文件为明文格式</small></button>
            <button type="button" @click="showToast('完整备份将使用独立密码加密')"><span class="action-symbol">◇</span><b>创建完整备份</b><small>加密的 .flankbackup 文件</small></button>
            <button type="button" @click="showToast('诊断包不会包含便签内容')"><span class="action-symbol">···</span><b>生成诊断包</b><small>默认移除内容与个人路径</small></button>
          </section>
          <section class="danger-zone"><div><b>删除所有本地数据</b><span>删除数据库、密钥、备份、日志与启动项。此操作不可撤销。</span></div><button type="button" @click="showToast('需要二次确认后才能删除')">删除数据…</button></section>
        </div> -->

        <div v-else class="settings-page">
          <section class="update-hero">
            <img class="app-icon" src="/noty-logo.png" alt="" aria-hidden="true" />
            <div>
              <p>FLANK DESKTOP</p>
              <h2>{{ updateTitle }}</h2>
              <span>{{ t('版本') }} {{ app.info?.version ?? '0.1.0' }} · {{ platformLabel }}</span>
              <div v-if="updateState === 'downloading'" class="update-progress" role="progressbar" :aria-valuenow="updatePercent" aria-valuemin="0" aria-valuemax="100"><i :style="{ width: `${updatePercent}%` }"></i></div>
            </div>
            <div class="update-check" :class="updateBadgeClass"><i></i>{{ updateBadge }}</div>
          </section>
          <section class="settings-group">
            <label class="setting-row clickable"><div class="setting-copy"><b>{{ t('自动检查更新') }}</b><span>{{ t('每天检查一次，不携带便签或设备内容') }}</span></div><input v-model="settings.automaticUpdates" class="switch-input" type="checkbox"><span class="switch"></span></label>
            <div class="setting-row">
              <div class="setting-copy"><b>{{ t('立即检查') }}</b><span>{{ t('更新不会在你输入时强制重启应用') }}</span></div>
              <button v-if="updateState === 'available'" class="secondary-button update-cta" type="button" @click="installUpdate">{{ t('下载并安装 {version}', { version: availableVersion ?? '' }) }}</button>
              <button v-else class="secondary-button" type="button" :disabled="!desktop || updateState === 'checking' || updateState === 'downloading'" @click="runUpdateCheck()">{{ updateState === 'checking' ? t('正在检查更新…') : t('检查更新') }}</button>
            </div>
            <div class="setting-row"><div class="setting-copy"><b>{{ t('发布说明') }}</b><span>{{ t('查看当前版本的改进和已知问题') }}</span></div><button class="text-button" type="button" @click="openReleaseNotes">{{ t('查看发布说明 ↗') }}</button></div>
          </section>
          <div class="notice"><svg viewBox="0 0 24 24"><path d="M12 3 5 6v5c0 4.7 2.9 8.2 7 10 4.1-1.8 7-5.3 7-10V6Z"/><path d="m9 12 2 2 4-5"/></svg><p><b>{{ t('更新包经过签名验证') }}</b><span>{{ t('Flank 只安装同一发布者签名且版本递增的有效更新包。') }}</span></p></div>
        </div>
      </div>
      </fieldset>
    </section>


  </main>
</template>

<style scoped>
.shortcut-actions { display: flex; align-items: center; gap: 10px; }
.key-recorder:disabled { opacity: .6; cursor: default; }
.text-button:disabled { opacity: .45; cursor: default; }
.font-picker { display: grid; gap: 8px; }
/* Renders in the selected face so a pick is confirmed without leaving the row. */
.font-sample { margin: 0; color: var(--muted, #9a959e); font-size: 16px; line-height: 1.3; text-align: center; white-space: nowrap; }
.pool-count { margin-left: auto; padding: 3px 9px; border-radius: 99px; color: var(--muted, #7b7590); background: var(--soft, #f4f2ef); font-size: 9px; font-weight: 750; }
.color-option { cursor: default; }
.color-pool { padding: 20px 20px 20px; display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; }
.pool-item { min-height: 88px; padding: 10px 8px; display: grid; place-items: center; align-content: center; gap: 6px; position: relative; border: 1px solid var(--border, #e5e1dd); border-radius: 11px; background: var(--surface, #fff); }
.pool-item.custom { background: var(--soft, #fcfbf9); }
.pool-chip { width: 30px; height: 30px; border-radius: 9px; box-shadow: 0 4px 8px rgba(54,47,40,.1), inset 0 1px rgba(255,255,255,.55); }
.pool-item b { max-width: 100%; overflow: hidden; color: var(--muted, #77717b); font-size: 9px; text-overflow: ellipsis; white-space: nowrap; }
.pool-tag { color: var(--muted-2, #aaa5ad); font-size: 8px; }
.pool-name { width: 100%; height: 24px; padding: 0 6px; border: 1px solid var(--border, #e5e1dd); border-radius: 7px; color: var(--text, #57525c); background: var(--surface, #fbfaf8); text-align: center; font-size: 9px; }
.pool-name:focus { border-color: var(--accent, #8174d4); box-shadow: 0 0 0 3px rgba(101,88,200,.1); }
.pool-actions { display: flex; gap: 4px; }
.pool-action { width: 24px; height: 24px; display: grid; place-items: center; border: 1px solid var(--border, #e5e1dd); border-radius: 7px; color: var(--muted, #8a858e); background: var(--surface, #fff); cursor: pointer; }
.pool-action:hover { color: var(--text, #5f5964); border-color: var(--accent, #b9b0e4); }
.pool-action.danger:hover { color: #c0392b; border-color: #e2b6b2; background: #fdf3f2; }
.pool-action svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.pool-action input[type="color"], .pool-item.add input[type="color"] { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; pointer-events: none; }
.pool-item.add { border-style: dashed; color: var(--muted, #8a858e); cursor: pointer; }
.pool-item.add:hover { color: var(--accent, #6255be); border-color: var(--accent, #b9b0e4); background: var(--accent-soft, #faf8ff); }
.add-chip { display: grid; place-items: center; color: inherit; background: transparent; border: 1px dashed currentColor; box-shadow: none; }
.add-chip svg { width: 14px; height: 14px; stroke-width: 2; }
</style>
