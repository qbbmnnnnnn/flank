// Global hotkeys: accelerators are recorded from `KeyboardEvent.code` (layout independent)
// and stored in the `Mod+Key` form that the native global-hotkey layer parses.

export type ShortcutPlatform = "macos" | "windows";

export function shortcutPlatform(userAgent = navigator.userAgent): ShortcutPlatform {
  return /Macintosh|Mac OS X/i.test(userAgent) ? "macos" : "windows";
}

/** Platform default in canonical order. An empty saved value means "use the default". */
export function defaultNewNoteShortcut(platform: ShortcutPlatform): string {
  return platform === "macos" ? "Option+Cmd+N" : "Ctrl+Alt+N";
}

export function resolveShortcut(saved: string, platform: ShortcutPlatform): string {
  return saved.trim() || defaultNewNoteShortcut(platform);
}

export interface RecordedKeys {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  code: string;
}

export type Recording =
  | { kind: "waiting" }
  | { kind: "unsupported" }
  | { kind: "combo"; accelerator: string };

const MODIFIER_CODE = /^(?:Control|Alt|Shift|Meta|OS)(?:Left|Right)$|^(?:AltGraph|Fn|FnLock)$/;
/** Keys the native parser accepts besides letters and digits (F1–F24). */
const MAIN_KEY = /^F(?:[1-9]|1\d|2[0-4])$|^(?:Space|Enter|Tab|Backquote|Minus|Equal|Comma|Period|Slash|Backslash|Semicolon|Quote|BracketLeft|BracketRight|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Home|End|PageUp|PageDown|Insert|Delete|Numpad(?:[0-9]|Add|Subtract|Multiply|Divide|Decimal|Enter))$/;

function mainKey(code: string): string | null {
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1]!;
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return digit[1]!;
  return MAIN_KEY.test(code) ? code : null;
}

/** Canonical order is `Ctrl+Alt/Option+Shift+Cmd/Super`, then the main key. */
export function recordShortcut(keys: RecordedKeys, platform: ShortcutPlatform): Recording {
  const key = mainKey(keys.code);
  if (key === null) return { kind: MODIFIER_CODE.test(keys.code) ? "waiting" : "unsupported" };
  const modifiers: string[] = [];
  if (keys.ctrlKey) modifiers.push("Ctrl");
  if (keys.altKey) modifiers.push(platform === "macos" ? "Option" : "Alt");
  if (keys.shiftKey) modifiers.push("Shift");
  if (keys.metaKey) modifiers.push(platform === "macos" ? "Cmd" : "Super");
  return { kind: "combo", accelerator: [...modifiers, key].join("+") };
}

/** Platform notation: `⌃⌥⇧⌘` on macOS, `Ctrl/Alt/Shift/Win` elsewhere. */
export function shortcutTokens(accelerator: string, platform: ShortcutPlatform): string[] {
  return accelerator.split("+").filter(Boolean).map((token) => {
    switch (token.toUpperCase()) {
      case "CTRL":
      case "CONTROL":
        return platform === "macos" ? "⌃" : "Ctrl";
      case "ALT":
      case "OPTION":
        return platform === "macos" ? "⌥" : "Alt";
      case "SHIFT":
        return platform === "macos" ? "⇧" : "Shift";
      case "CMD":
      case "COMMAND":
      case "SUPER":
        return platform === "macos" ? "⌘" : "Win";
      default:
        return token;
    }
  });
}

export type ShortcutProblem = "modifiers" | "reserved" | "app";

const WINDOWS_RESERVED = new Set([
  "ALT+TAB", "ALT+ESCAPE", "ALT+F4", "CTRL+ALT+DELETE", "CTRL+SHIFT+ESCAPE",
  "CMD+L", "CMD+D", "CMD+E", "CMD+R", "CMD+TAB", "CMD+ENTER",
]);
const MACOS_RESERVED = new Set([
  "CMD+SPACE", "CMD+TAB", "CMD+Q", "CMD+W", "CMD+H", "CMD+M",
  "CTRL+SPACE", "ALT+SPACE", "CTRL+ARROWUP", "CTRL+ARROWDOWN", "CTRL+ARROWLEFT", "CTRL+ARROWRIGHT",
]);
/** FLANK's own in-window keys: focusing the library search and finishing an edit. */
const APP_RESERVED = new Set(["CTRL+K", "CMD+K", "CTRL+ENTER"]);

/** Platform-neutral uppercase signature in canonical order, e.g. `CTRL+ALT+K`. */
function signature(accelerator: string): string {
  const names = accelerator.split("+").filter(Boolean).map((token) => token.toUpperCase());
  const key = names.pop() ?? "";
  const modifiers = new Set(names.map((name) => {
    if (name === "OPTION") return "ALT";
    if (name === "CONTROL") return "CTRL";
    return name === "COMMAND" || name === "SUPER" ? "CMD" : name;
  }));
  return ["CTRL", "ALT", "SHIFT", "CMD"].filter((name) => modifiers.has(name)).concat(key).join("+");
}

/**
 * Combos FLANK refuses before asking the OS. Whether another app owns a combo is only
 * known when the OS is asked to register it; the native layer reports that separately.
 */
export function shortcutProblem(accelerator: string, platform: ShortcutPlatform): ShortcutProblem | null {
  const name = signature(accelerator);
  const parts = name.split("+");
  const key = parts.pop() ?? "";
  const modifiers = new Set(parts);
  // Shift alone still types a character, so require another modifier unless the key is an F-key.
  if (!modifiers.has("CTRL") && !modifiers.has("ALT") && !modifiers.has("CMD") && !/^F\d+$/.test(key)) {
    return "modifiers";
  }
  if (APP_RESERVED.has(name)) return "app";
  if ((platform === "macos" ? MACOS_RESERVED : WINDOWS_RESERVED).has(name)) return "reserved";
  return null;
}
