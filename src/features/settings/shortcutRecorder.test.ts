import { describe, expect, it } from "vitest";

import {
  defaultNewNoteShortcut,
  recordShortcut,
  resolveShortcut,
  shortcutPlatform,
  shortcutProblem,
  shortcutTokens,
} from "./shortcutRecorder";

function keys(code: string, modifiers: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {}) {
  return { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...modifiers, code };
}

describe("shortcut platform and defaults", () => {
  it("detects the platform and resolves the stored value", () => {
    expect(shortcutPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("macos");
    expect(shortcutPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("windows");
    expect(defaultNewNoteShortcut("windows")).toBe("Ctrl+Alt+N");
    expect(defaultNewNoteShortcut("macos")).toBe("Option+Cmd+N");
    expect(resolveShortcut("", "windows")).toBe("Ctrl+Alt+N");
    expect(resolveShortcut(" Ctrl+Alt+K ", "windows")).toBe("Ctrl+Alt+K");
  });
});

describe("shortcut recording", () => {
  it("builds canonical accelerators from key codes", () => {
    expect(recordShortcut(keys("KeyK", { ctrlKey: true, altKey: true }), "windows")).toEqual({ kind: "combo", accelerator: "Ctrl+Alt+K" });
    expect(recordShortcut(keys("Digit7", { metaKey: true, shiftKey: true }), "windows")).toEqual({ kind: "combo", accelerator: "Shift+Super+7" });
    expect(recordShortcut(keys("KeyN", { altKey: true, metaKey: true }), "macos")).toEqual({ kind: "combo", accelerator: defaultNewNoteShortcut("macos") });
    expect(recordShortcut(keys("F4"), "windows")).toEqual({ kind: "combo", accelerator: "F4" });
    expect(recordShortcut(keys("Space", { ctrlKey: true }), "macos")).toEqual({ kind: "combo", accelerator: "Ctrl+Space" });
  });

  it("waits for the main key and rejects keys the native layer cannot register", () => {
    expect(recordShortcut(keys("ControlLeft", { ctrlKey: true }), "windows")).toEqual({ kind: "waiting" });
    expect(recordShortcut(keys("AltRight", { altKey: true, ctrlKey: true }), "windows")).toEqual({ kind: "waiting" });
    expect(recordShortcut(keys("CapsLock"), "windows")).toEqual({ kind: "unsupported" });
    expect(recordShortcut(keys("F25"), "windows")).toEqual({ kind: "unsupported" });
  });
});

describe("shortcut conflict rules", () => {
  it("requires a real modifier unless the key is an F-key", () => {
    expect(shortcutProblem("N", "windows")).toBe("modifiers");
    expect(shortcutProblem("Shift+A", "windows")).toBe("modifiers");
    expect(shortcutProblem("Shift+F2", "windows")).toBeNull();
    expect(shortcutProblem("Ctrl+Alt+K", "windows")).toBeNull();
    expect(shortcutProblem(defaultNewNoteShortcut("macos"), "macos")).toBeNull();
  });

  it("rejects combos that the OS or FLANK itself already uses", () => {
    expect(shortcutProblem("Alt+Tab", "windows")).toBe("reserved");
    expect(shortcutProblem("Ctrl+Alt+Delete", "windows")).toBe("reserved");
    expect(shortcutProblem("Super+L", "windows")).toBe("reserved");
    expect(shortcutProblem("Cmd+Q", "macos")).toBe("reserved");
    expect(shortcutProblem("Ctrl+Space", "macos")).toBe("reserved");
    expect(shortcutProblem("Ctrl+K", "windows")).toBe("app");
    expect(shortcutProblem("Cmd+K", "macos")).toBe("app");
    expect(shortcutProblem("Ctrl+Enter", "windows")).toBe("app");
  });
});

describe("shortcut display", () => {
  it("uses the platform notation", () => {
    expect(shortcutTokens("Ctrl+Alt+Shift+F2", "windows")).toEqual(["Ctrl", "Alt", "Shift", "F2"]);
    expect(shortcutTokens("Super+K", "windows")).toEqual(["Win", "K"]);
    expect(shortcutTokens("Option+Cmd+N", "macos")).toEqual(["⌥", "⌘", "N"]);
    expect(shortcutTokens("Ctrl+Shift+Space", "macos")).toEqual(["⌃", "⇧", "Space"]);
  });
});
