//! Global shortcuts. "New note" is the only action today; this module keeps the OS
//! registration and the persisted accelerator in sync and never drops a working combo
//! when the OS refuses a change.

use tauri::AppHandle;
use tauri_plugin_global_shortcut::{
    Code, Error as PluginError, GlobalShortcutExt, Modifiers, Shortcut, ShortcutEvent,
    ShortcutState,
};

/// Platform default for "new note", written in canonical order (Windows PRD FR-HOTKEY-001).
#[cfg(target_os = "macos")]
pub const DEFAULT_NEW_NOTE: &str = "Option+Cmd+N";
#[cfg(not(target_os = "macos"))]
pub const DEFAULT_NEW_NOTE: &str = "Ctrl+Alt+N";

/// Why a combo could not be registered.
#[derive(Debug, PartialEq)]
pub enum RegistrationError {
    /// Not in `Mod+Key` form: modifiers first, exactly one main key.
    Invalid(String),
    /// The OS refused the combo, normally because another app already owns it.
    Unavailable(String),
}

/// Canonical form: `Ctrl+Alt+Shift+Cmd/Super` in that order, then one key.
pub fn canonical(accelerator: &str) -> Option<String> {
    let shortcut = accelerator.trim().parse::<Shortcut>().ok()?;
    let mods = shortcut.mods;
    let mut tokens: Vec<&str> = Vec::new();
    if mods.contains(Modifiers::CONTROL) {
        tokens.push("Ctrl");
    }
    if mods.contains(Modifiers::ALT) {
        tokens.push(if cfg!(target_os = "macos") { "Option" } else { "Alt" });
    }
    if mods.contains(Modifiers::SHIFT) {
        tokens.push("Shift");
    }
    if mods.intersects(Modifiers::SUPER | Modifiers::META) {
        tokens.push(if cfg!(target_os = "macos") { "Cmd" } else { "Super" });
    }
    Some(format!("{}+{}", tokens.join("+"), key_label(shortcut.key)))
}

/// An empty saved value means "use the platform default".
pub fn resolve(saved: &str) -> String {
    let saved = saved.trim();
    if saved.is_empty() {
        DEFAULT_NEW_NOTE.to_string()
    } else {
        canonical(saved).unwrap_or_else(|| saved.to_string())
    }
}

pub fn is_registered(app: &AppHandle, accelerator: &str) -> bool {
    parse(accelerator)
        .map(|shortcut| app.global_shortcut().is_registered(shortcut))
        .unwrap_or(false)
}

/// Startup registration of the saved combo (or the platform default).
pub fn register_saved(app: &AppHandle, saved: &str) -> Result<(), RegistrationError> {
    let accelerator = resolve(saved);
    register(app, parse(&accelerator)?)
}

/// Swap the registered combo. The new one is registered first, so a refusal leaves the
/// previous combo working; the caller then keeps the old saved value.
pub fn replace(app: &AppHandle, previous: &str, next: &str) -> Result<(), RegistrationError> {
    let (previous, next) = (parse(previous)?, parse(next)?);
    if previous == next {
        return Ok(());
    }
    register(app, next)?;
    if let Err(error) = app.global_shortcut().unregister(previous) {
        // Both combos trigger the same action, so a missed release is harmless.
        eprintln!("Flank: could not release shortcut {previous:?}: {error}");
    }
    Ok(())
}

/// Tokens in the platform's notation: `⌃⌥⇧⌘` on macOS, `Ctrl/Alt/Shift/Win` elsewhere.
pub fn display_tokens(accelerator: &str) -> Vec<String> {
    accelerator
        .split('+')
        .filter(|token| !token.trim().is_empty())
        .map(|token| match token.trim().to_ascii_uppercase().as_str() {
            "CTRL" | "CONTROL" => symbol("⌃", "Ctrl"),
            "ALT" | "OPTION" => symbol("⌥", "Alt"),
            "SHIFT" => symbol("⇧", "Shift"),
            "CMD" | "COMMAND" | "SUPER" => symbol("⌘", "Win"),
            _ => token.trim().to_string(),
        })
        .collect()
}

pub fn display(accelerator: &str) -> String {
    display_tokens(accelerator).join(if cfg!(target_os = "macos") { "" } else { "+" })
}

fn symbol(macos: &str, other: &str) -> String {
    if cfg!(target_os = "macos") { macos } else { other }.to_string()
}

fn parse(accelerator: &str) -> Result<Shortcut, RegistrationError> {
    accelerator
        .trim()
        .parse::<Shortcut>()
        .map_err(|_| RegistrationError::Invalid(accelerator.trim().to_string()))
}

fn register(app: &AppHandle, shortcut: Shortcut) -> Result<(), RegistrationError> {
    if app.global_shortcut().is_registered(shortcut) {
        return Ok(());
    }
    app.global_shortcut()
        .on_shortcut(shortcut, on_new_note)
        .map_err(|error| {
            RegistrationError::Unavailable(match error {
                PluginError::GlobalHotkey(message) => message,
                other => other.to_string(),
            })
        })
}

fn on_new_note(app: &AppHandle, _shortcut: &Shortcut, event: ShortcutEvent) {
    if event.state == ShortcutState::Pressed {
        crate::app::request_new_note(app);
    }
}

/// `KeyA` → `A`, `Digit7` → `7`; other keys keep their code name (`F2`, `Space`, `ArrowUp`).
fn key_label(code: Code) -> String {
    let name = code.to_string();
    match (name.strip_prefix("Key"), name.strip_prefix("Digit")) {
        (Some(letter), _) if letter.len() == 1 => letter.to_ascii_uppercase(),
        (_, Some(digit)) if digit.len() == 1 => digit.to_string(),
        _ => name,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_orders_modifiers_and_simplifies_keys() {
        assert_eq!(canonical("shift+ctrl+F2").as_deref(), Some("Ctrl+Shift+F2"));
        assert_eq!(canonical("ctrl+KeyK").as_deref(), Some("Ctrl+K"));
        assert_eq!(canonical("Ctrl+Digit7").as_deref(), Some("Ctrl+7"));
        assert_eq!(canonical("Ctrl+Space").as_deref(), Some("Ctrl+Space"));
        assert_eq!(canonical("Ctrl+Shift+F24").as_deref(), Some("Ctrl+Shift+F24"));
        assert_eq!(canonical(DEFAULT_NEW_NOTE).as_deref(), Some(DEFAULT_NEW_NOTE));
    }

    #[test]
    fn rejects_combos_the_os_cannot_register() {
        // Modifier-less, incomplete, out of order, two main keys, or beyond F24.
        for accelerator in ["", "Ctrl+", "KeyK+Ctrl", "Ctrl+C+Shift", "Ctrl+Shift", "Ctrl+Ctrl", "Ctrl+F25"] {
            assert_eq!(canonical(accelerator), None, "{accelerator}");
        }
    }

    #[test]
    fn empty_saved_value_means_platform_default() {
        assert_eq!(resolve(""), DEFAULT_NEW_NOTE);
        assert_eq!(resolve("   "), DEFAULT_NEW_NOTE);
        assert_eq!(resolve("ctrl+alt+k"), "Ctrl+Alt+K");
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn displays_windows_names() {
        assert_eq!(display(DEFAULT_NEW_NOTE), "Ctrl+Alt+N");
        assert_eq!(display("Ctrl+Alt+Shift+Super+F2"), "Ctrl+Alt+Shift+Win+F2");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn displays_macos_symbols() {
        assert_eq!(display(DEFAULT_NEW_NOTE), "⌥⌘N");
        assert_eq!(display("Ctrl+Alt+Shift+Cmd+F2"), "⌃⌥⇧⌘F2");
    }
}
