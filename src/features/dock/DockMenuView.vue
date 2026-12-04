<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { Plus, RotateCw } from "lucide-vue-next";
import { invoke } from "@tauri-apps/api/core";
import { t } from "../../services/i18n";

type MenuAction = "dismiss" | "create-note" | "reload";

const surface = ref<HTMLElement | null>(null);
const opened = ref(false);
let closing = false;

function onFocus() {
  if (opened.value) return;
  closing = false;
  surface.value?.focus({ preventScroll: true });
  opened.value = true;
}

function moveFocus(direction: 1 | -1) {
  const items = Array.from(surface.value?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
  if (!items.length) return;
  const current = items.findIndex((item) => item === document.activeElement);
  const next = current < 0 ? (direction === 1 ? 0 : items.length - 1) : (current + direction + items.length) % items.length;
  items[next]?.focus({ preventScroll: true });
}

async function dismiss(action: MenuAction = "dismiss") {
  if (closing) return;
  closing = true;
  try {
    await invoke("dismiss_dock_context_menu", { action });
    opened.value = false;
  } catch (error) {
    closing = false;
    console.error("Unable to dismiss the Dock menu", error);
  }
}

function onBlur() { void dismiss(); }

onMounted(() => {
  window.addEventListener("focus", onFocus);
  window.addEventListener("blur", onBlur);
  if (document.hasFocus()) onFocus();
});
onUnmounted(() => {
  window.removeEventListener("focus", onFocus);
  window.removeEventListener("blur", onBlur);
});
</script>

<template>
  <main class="dock-menu-window" @contextmenu.prevent @keydown.esc.stop.prevent="dismiss()" @pointerdown.self="dismiss()">
    <div ref="surface" class="note-context-menu dock-context-menu" :class="{ 'is-open': opened }" role="menu" tabindex="-1" :aria-label="t('便签栏')" @keydown.down.prevent="moveFocus(1)" @keydown.up.prevent="moveFocus(-1)">
      <button type="button" role="menuitem" data-action="create-note" @click="dismiss('create-note')"><Plus aria-hidden="true" />{{ t('新建便签') }}</button>
      <button type="button" role="menuitem" data-action="reload" @click="dismiss('reload')"><RotateCw aria-hidden="true" />{{ t('重新加载') }}</button>
    </div>
  </main>
</template>

<style scoped>
.dock-menu-window { position: fixed; inset: 0; overflow: hidden; pointer-events: auto; }
.note-context-menu.dock-context-menu { inset: 24px; min-width: 0; box-shadow: none; outline: none; opacity: 0; animation: none; }
.dock-context-menu.is-open { opacity: 1; animation: dock-menu-enter .16s ease-out; }
.dock-context-menu button { flex: 1; white-space: nowrap; transition: background-color .12s ease-out; }
.dock-context-menu button :deep(svg) { width: 20px; height: 20px; flex: 0 0 20px; }
.dock-context-menu button:focus-visible { outline: none; background: var(--surface-subtle, var(--soft)); }
@keyframes dock-menu-enter { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .dock-context-menu.is-open { animation: none; }
  .dock-context-menu button { transition: none; }
}
</style>
