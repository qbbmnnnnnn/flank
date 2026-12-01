import { flushPromises, mount, type VueWrapper } from "@vue/test-utils";
import { createPinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { router } from "../../app/router";
import { defaultSettings } from "../../contracts/settings";
import { disposeSettings, initializeSettings, savedSettings } from "../../services/settingsService";
import { installNoteColors } from "../../services/noteColorService";
import { showNotification } from "../../services/notificationService";
import SettingsView from "./SettingsView.vue";

const runtime = vi.hoisted(() => ({ desktop: false }));
const native = vi.hoisted(() => ({
  getInfo: vi.fn(),
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  toggleDockWindow: vi.fn(),
  newNoteShortcutRegistered: vi.fn(),
  registerNewNoteShortcut: vi.fn(),
  listen: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: () => runtime.desktop,
  invoke: () => Promise.reject(new Error("desktop only")),
}));
vi.mock("../../services/appService", () => ({ appService: native }));
vi.mock("@tauri-apps/api/event", () => ({ listen: native.listen }));
vi.mock("../../services/notificationService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../services/notificationService")>()),
  showNotification: vi.fn(),
}));

let wrapper: VueWrapper | undefined;

async function mountGeneral() {
  await router.push("/settings");
  await router.isReady();
  wrapper = mount(SettingsView, { global: { plugins: [createPinia(), router] } });
  await flushPromises();
  return wrapper;
}

function recorderView() {
  const recorder = wrapper!.find('[data-testid="shortcut-recorder"]');
  return recorder.findAll("kbd").map((key) => key.text()).join(" ");
}

async function press(keys: KeyboardEventInit) {
  wrapper!.find('[data-testid="shortcut-recorder"]').element.dispatchEvent(
    new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...keys }),
  );
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  runtime.desktop = false;
  native.listen.mockResolvedValue(() => undefined);
  native.getInfo.mockResolvedValue({ name: "Flank", version: "0.1.6", databaseReady: true });
  native.newNoteShortcutRegistered.mockResolvedValue(true);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  disposeSettings();
});

describe("SettingsView", () => {
  it("adds, renames and removes pool colors", async () => {
    await initializeSettings();
    installNoteColors();
    const wrapper = await mountGeneral();
    await flushPromises();
    const dockNav = wrapper.findAll(".nav-item").find((item) => item.text().includes("便签栏"))!;
    await dockNav.trigger("click");
    await flushPromises();
    expect(wrapper.findAll(".pool-item")).toHaveLength(7);

    const picker = wrapper.find(".pool-item.add input");
    await picker.setValue("#123456");
    await flushPromises();
    expect(savedSettings.value.customColors).toHaveLength(1);
    expect(savedSettings.value.customColors[0]!.value).toBe("#123456");
    expect(document.documentElement.style.getPropertyValue(`--note-${savedSettings.value.customColors[0]!.id}`)).toBe("#123456");
    expect(wrapper.findAll(".pool-item")).toHaveLength(8);

    const name = wrapper.find(".pool-name");
    await name.setValue("Ocean");
    await name.trigger("change");
    await flushPromises();
    expect(savedSettings.value.customColors[0]!.name).toBe("Ocean");

    await wrapper.find(".pool-action.danger").trigger("click");
    await flushPromises();
    expect(savedSettings.value.customColors).toHaveLength(0);
    expect(wrapper.findAll(".pool-item")).toHaveLength(7);
  });
});

describe("SettingsView new-note shortcut", () => {
  it("shows the platform default and keeps it until a valid combo is recorded", async () => {
    const wrapper = await mountGeneral();
    expect(wrapper.find('[data-testid="shortcut-settings"]').exists()).toBe(true);
    expect(recorderView()).toBe("Ctrl Alt N");
    expect(wrapper.find('[data-testid="shortcut-reset"]').attributes("disabled")).toBeDefined();
    expect(wrapper.find('[data-testid="shortcut-status"]').exists()).toBe(false);

    await wrapper.find('[data-testid="shortcut-recorder"]').trigger("click");
    await press({ code: "Tab", key: "Tab", altKey: true });
    expect(wrapper.find('[data-testid="shortcut-status"]').text()).toContain("已被 Windows 保留");
    expect(savedSettings.value.newNoteShortcut).toBe("");
    expect(wrapper.find('[data-testid="shortcut-recorder"]').attributes("aria-pressed")).toBe("false");

    await wrapper.find('[data-testid="shortcut-recorder"]').trigger("click");
    await press({ code: "KeyN", key: "n" });
    expect(wrapper.find('[data-testid="shortcut-status"]').text()).toContain("需包含 Ctrl");
    expect(savedSettings.value.newNoteShortcut).toBe("");
  });

  it("cancels recording with Escape without touching the shortcut", async () => {
    const wrapper = await mountGeneral();
    await wrapper.find('[data-testid="shortcut-recorder"]').trigger("click");
    expect(wrapper.find('[data-testid="shortcut-recorder"]').attributes("aria-pressed")).toBe("true");
    await press({ code: "Escape", key: "Escape" });
    expect(wrapper.find('[data-testid="shortcut-recorder"]').attributes("aria-pressed")).toBe("false");
    expect(wrapper.find('[data-testid="shortcut-reset"]').attributes("disabled")).toBeDefined();
  });

  it("saves a recorded combo through the settings queue and resets to the default", async () => {
    runtime.desktop = true;
    native.getSettings.mockResolvedValue({ ...defaultSettings, newNoteShortcut: "" });
    native.updateSettings
      .mockResolvedValueOnce({ ...defaultSettings, newNoteShortcut: "Ctrl+Alt+K" })
      .mockResolvedValueOnce({ ...defaultSettings, newNoteShortcut: "" });
    const wrapper = await mountGeneral();
    await wrapper.find('[data-testid="shortcut-recorder"]').trigger("click");
    await press({ code: "KeyK", key: "k", ctrlKey: true, altKey: true });
    expect(native.updateSettings).toHaveBeenLastCalledWith({ newNoteShortcut: "Ctrl+Alt+K" });
    expect(recorderView()).toBe("Ctrl Alt K");
    expect(wrapper.find('[data-testid="shortcut-reset"]').attributes("disabled")).toBeUndefined();

    await wrapper.find('[data-testid="shortcut-reset"]').trigger("click");
    await flushPromises();
    expect(native.updateSettings).toHaveBeenLastCalledWith({ newNoteShortcut: "" });
    expect(recorderView()).toBe("Ctrl Alt N");
    expect(wrapper.find('[data-testid="shortcut-reset"]').attributes("disabled")).toBeDefined();
  });

  it("keeps the previous shortcut and explains when the OS refuses the new combo", async () => {
    runtime.desktop = true;
    native.getSettings.mockResolvedValue({ ...defaultSettings, newNoteShortcut: "Ctrl+Alt+J" });
    native.updateSettings.mockRejectedValue({ code: "shortcut_conflict", message: "HotKey already registered", retryable: true });
    const wrapper = await mountGeneral();
    expect(recorderView()).toBe("Ctrl Alt J");
    await wrapper.find('[data-testid="shortcut-recorder"]').trigger("click");
    await press({ code: "KeyK", key: "k", ctrlKey: true, altKey: true });
    expect(native.updateSettings).toHaveBeenCalledWith({ newNoteShortcut: "Ctrl+Alt+K" });
    expect(recorderView()).toBe("Ctrl Alt J");
    expect(wrapper.find('[data-testid="shortcut-status"]').text()).toContain("已被系统或其他应用占用");
    expect(vi.mocked(showNotification)).toHaveBeenCalledWith(expect.stringContaining("已被系统或其他应用占用"), "error");
    expect(wrapper.find('[data-testid="shortcut-recorder"]').attributes("disabled")).toBeUndefined();
  });

  it("warns when the saved shortcut is not registered with the OS", async () => {
    runtime.desktop = true;
    native.getSettings.mockResolvedValue({ ...defaultSettings, newNoteShortcut: "" });
    native.newNoteShortcutRegistered.mockResolvedValue(false);
    const wrapper = await mountGeneral();
    expect(wrapper.find('[data-testid="shortcut-status"]').text()).toContain("未能生效");
  });

  it("asks the OS again when the unavailable combo is re-recorded", async () => {
    runtime.desktop = true;
    native.getSettings.mockResolvedValue({ ...defaultSettings, newNoteShortcut: "Ctrl+Alt+K" });
    native.newNoteShortcutRegistered.mockResolvedValueOnce(false).mockResolvedValue(true);
    native.registerNewNoteShortcut.mockResolvedValue(undefined);
    const wrapper = await mountGeneral();
    expect(recorderView()).toBe("Ctrl Alt K");
    expect(wrapper.find('[data-testid="shortcut-status"]').text()).toContain("未能生效");
    await wrapper.find('[data-testid="shortcut-recorder"]').trigger("click");
    await press({ code: "KeyK", key: "k", ctrlKey: true, altKey: true });
    expect(native.registerNewNoteShortcut).toHaveBeenCalledTimes(1);
    expect(native.updateSettings).not.toHaveBeenCalled();
    expect(wrapper.find('[data-testid="shortcut-status"]').exists()).toBe(false);
  });
});
