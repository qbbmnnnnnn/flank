use serde::{Deserialize, Serialize};
use tauri::{Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt;

use crate::{
    app::{AppSettings, AppState},
    domain::error::AppError,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    name: &'static str,
    version: &'static str,
    database_ready: bool,
}

#[tauri::command]
pub async fn get_app_info(state: State<'_, AppState>) -> Result<AppInfo, AppError> {
    state.database.health_check().await?;

    Ok(AppInfo {
        name: "Flank",
        version: env!("CARGO_PKG_VERSION"),
        database_ready: true,
    })
}

#[tauri::command]
pub async fn get_settings(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<AppSettings, AppError> {
    let _guard = state.settings_save_lock.lock().await;
    let mut settings = state.settings.read().expect("settings lock poisoned").clone();
    // Show the actual OS state if startup registration could not be restored.
    settings.launch_at_login = app.autolaunch().is_enabled().map_err(|error| AppError {
        code: "autostart_error", message: error.to_string(), retryable: true,
    })?;
    Ok(settings)
}

#[tauri::command]
pub async fn save_settings(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    settings: Option<AppSettings>,
    patch: Option<serde_json::Value>,
) -> Result<AppSettings, AppError> {
    let _guard = state.settings_save_lock.lock().await;
    let previous = state.settings.read().expect("settings lock poisoned").clone();
    let mut settings = merge_settings(&previous, settings, patch)?;
    // Validate and normalise the accelerator before it reaches the OS.
    if !settings.new_note_shortcut.trim().is_empty() {
        settings.new_note_shortcut = crate::shortcuts::canonical(&settings.new_note_shortcut)
            .ok_or_else(|| AppError::validation("Unsupported shortcut"))?;
    }
    let shortcut_error = |error: crate::shortcuts::RegistrationError| match error {
        crate::shortcuts::RegistrationError::Invalid(accelerator) => {
            AppError::validation(format!("Unsupported shortcut {accelerator}"))
        }
        crate::shortcuts::RegistrationError::Unavailable(message) => AppError {
            code: "shortcut_conflict", message, retryable: true,
        },
    };
    // Only a changed accelerator touches the OS, so an unavailable combo never blocks
    // unrelated settings. The new combo is registered first: when the OS refuses it, the
    // previous one keeps working and nothing is saved.
    let (previous_shortcut, next_shortcut) = (
        crate::shortcuts::resolve(&previous.new_note_shortcut),
        crate::shortcuts::resolve(&settings.new_note_shortcut),
    );
    let shortcut_changed = previous.new_note_shortcut != settings.new_note_shortcut;
    if shortcut_changed {
        crate::shortcuts::replace(&app, &previous_shortcut, &next_shortcut).map_err(shortcut_error)?;
    }
    let autostart_error = |error: tauri_plugin_autostart::Error| AppError {
        code: "autostart_error", message: error.to_string(), retryable: true,
    };
    let was_enabled = app.autolaunch().is_enabled().map_err(autostart_error)?;
    let apply_autostart = |enabled| {
        if enabled { app.autolaunch().enable() } else { app.autolaunch().disable() }
    };
    if was_enabled != settings.launch_at_login {
        apply_autostart(settings.launch_at_login).map_err(autostart_error)?;
    }
    let value = serde_json::to_string(&settings).expect("AppSettings must serialize");
    if let Err(error) = state.database.save_setting("app", &value).await {
        if was_enabled != settings.launch_at_login {
            apply_autostart(was_enabled).map_err(autostart_error)?;
        }
        if shortcut_changed {
            let restore = crate::shortcuts::replace(
                &app,
                &crate::shortcuts::resolve(&settings.new_note_shortcut),
                &crate::shortcuts::resolve(&previous.new_note_shortcut),
            );
            if let Err(restore_error) = restore { eprintln!("Flank: could not restore shortcut: {restore_error:?}"); }
        }
        return Err(error.into());
    }
    *state.settings.write().expect("settings lock poisoned") = settings.clone();
    let _ = app.emit("settings-updated", &settings);
    crate::app::update_status_menu(&app, &settings);
    if previous.dock_enabled != settings.dock_enabled {
    if let Some(dock) = app.get_webview_window("dock") {
        if settings.dock_enabled {
            let _ = dock.show();
            let _ = app.emit_to("dock", "dock:shown", ());
        } else {
            let _ = app.emit_to("dock", "dock:hidden", ());
            let _ = dock.hide();
            if let Some(panel) = app.get_webview_window("dock-panel") {
                let _ = panel.hide();
            }
            let _ = hide_all_pinned_note_windows_impl(&app);
        }
    }
    }
    Ok(settings)
}

fn merge_settings(previous: &AppSettings, settings: Option<AppSettings>, patch: Option<serde_json::Value>) -> Result<AppSettings, AppError> {
    let result = match (settings, patch) {
        (Some(settings), None) => settings,
        (None, Some(serde_json::Value::Object(patch))) => {
            let mut value = serde_json::to_value(previous).expect("settings serialize");
            let object = value.as_object_mut().expect("settings object");
            for (key, value) in patch {
                if !object.contains_key(&key) { return Err(AppError::validation("Unknown setting")); }
                object.insert(key, value);
            }
            serde_json::from_value(value).map_err(|error| AppError::validation(error.to_string()))?
        }
        _ => return Err(AppError::validation("Supply settings or a settings patch")),
    };
    if !["zh-CN", "en-US"].contains(&result.language.as_str())
        || !["system", "light", "dark"].contains(&result.theme.as_str())
        || !["background", "quit"].contains(&result.close_behavior.as_str()) {
        return Err(AppError::validation("Unsupported general setting"));
    }
    Ok(result)
}

#[tauri::command]
pub fn new_note_shortcut_registered(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let saved = state.settings.read().map_err(|_| "settings lock poisoned")?.new_note_shortcut.clone();
    Ok(crate::shortcuts::is_registered(&app, &crate::shortcuts::resolve(&saved)))
}

/// Ask the OS again for the saved combo, e.g. after it was taken while FLANK started.
#[tauri::command]
pub fn register_new_note_shortcut(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<(), AppError> {
    let saved = state.settings.read().expect("settings lock poisoned").new_note_shortcut.clone();
    crate::shortcuts::register_saved(&app, &saved).map_err(|error| match error {
        crate::shortcuts::RegistrationError::Invalid(accelerator) => {
            AppError::validation(format!("Unsupported shortcut {accelerator}"))
        }
        crate::shortcuts::RegistrationError::Unavailable(message) => AppError {
            code: "shortcut_conflict", message, retryable: true,
        },
    })
}

#[tauri::command]
pub async fn close_main_window(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let _guard = state.settings_save_lock.lock().await;
    let background = state.settings.read().map_err(|error| error.to_string())?.close_behavior == "background";
    if background {
        if let Some(main) = app.get_webview_window("main") { main.hide().map_err(|error| error.to_string())?; }
    } else { app.exit(0); }
    Ok(())
}

#[tauri::command]
pub fn show_main_window(app: tauri::AppHandle, route: Option<String>) -> Result<(), String> {
    if let Some(route) = route {
        app.emit_to("main", "main:navigate", route)
            .map_err(|error| error.to_string())?;
    }
    let main = app
        .get_webview_window("main")
        .ok_or_else(|| "main window is unavailable".to_string())?;
    if main.is_minimized().map_err(|error| error.to_string())? {
        main.unminimize().map_err(|error| error.to_string())?;
    }
    main.show().map_err(|error| error.to_string())?;
    main.set_focus().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn show_dock_context_menu(window: tauri::WebviewWindow, x: f64, y: f64, anchor_side: String) -> Result<(), String> {
    if window.label() != "dock" || !x.is_finite() || !y.is_finite() {
        return Err("invalid Dock menu origin".into());
    }
    let popup = window.app_handle().get_webview_window("dock-menu")
        .ok_or_else(|| "Dock menu window is unavailable".to_string())?;
    let (monitor, _) = resolve_window_monitor(&window, Some(&anchor_side))?;
    let scale = monitor.scale_factor().max(0.01);
    let unit = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let (origin_x, origin_y) = window_content_origin_unified(&window)?;
    let work = monitor.work_area();
    let divisor = scale / unit;
    let work_area = RectF64 {
        x: f64::from(work.position.x) / divisor,
        y: f64::from(work.position.y) / divisor,
        width: f64::from(work.size.width) / divisor,
        height: f64::from(work.size.height) / divisor,
    };
    let bounds = dock_menu_bounds(work_area, origin_x + x * unit, origin_y + y * unit, unit, &anchor_side);
    apply_monitor_bounds(&popup, bounds, scale)?;
    popup.show().map_err(|error| error.to_string())?;
    if let Err(error) = popup.set_focus() {
        let _ = popup.hide();
        return Err(error.to_string());
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum DockMenuAction {
    Dismiss,
    CreateNote,
    Reload,
}

#[tauri::command]
pub fn dismiss_dock_context_menu(window: tauri::WebviewWindow, action: DockMenuAction) -> Result<(), String> {
    if window.label() != "dock-menu" {
        return Err("not the Dock menu window".into());
    }
    window.hide().map_err(|error| error.to_string())?;
    let event = match action {
        DockMenuAction::Dismiss => "dock:menu-closed",
        DockMenuAction::CreateNote => {
            window.emit_to("dock", "dock:menu-closed", ()).map_err(|error| error.to_string())?;
            "dock:create-note"
        }
        DockMenuAction::Reload => "dock:reload-requested",
    };
    window.emit_to("dock", event, ()).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn reload_dock_windows(window: tauri::WebviewWindow, prepared_windows: Vec<String>) -> Result<(), String> {
    if window.label() != "dock" {
        return Err("not the Dock window".into());
    }
    let app = window.app_handle().clone();
    let mut panels = app.webview_windows().into_iter()
        .filter(|(label, _)| label == "dock-panel" || label.starts_with("pinned-"))
        .collect::<Vec<_>>();
    if panels.iter().any(|(label, _)| !prepared_windows.contains(label)) {
        return Err("an unprepared Dock panel is still open".into());
    }
    let side = app.state::<AppState>().settings.read().map_err(|error| error.to_string())?.dock_side.clone();
    let was_visible = window.is_visible().map_err(|error| error.to_string())?;
    let dock = window.clone();
    let (done, placed) = tokio::sync::oneshot::channel();
    window.run_on_main_thread(move || {
        let result = dock.hide().map_err(|error| error.to_string())
            .and_then(|()| resize_and_snap_dock_impl(&dock, &side, 104.0, 720.0));
        let _ = done.send(result);
    }).map_err(|error| error.to_string())?;
    let result = async {
        placed.await.map_err(|error| error.to_string())??;
        // The normal panel is reused by the new rail; pinned windows are session-only.
        panels.sort_by_key(|(label, _)| label != "dock-panel");
        for (label, panel) in panels {
            panel.hide().map_err(|error| error.to_string())?;
            if label == "dock-panel" {
                panel.reload().map_err(|error| error.to_string())?;
            } else {
                panel.destroy().map_err(|error| error.to_string())?;
            }
        }
        window.reload().map_err(|error| error.to_string())
    }.await;
    if result.is_err() && was_visible {
        let _ = window.show();
    }
    result
}

#[tauri::command]
pub fn finish_dock_reload(window: tauri::WebviewWindow, state: State<'_, AppState>) -> Result<(), String> {
    if window.label() != "dock" {
        return Err("not the Dock window".into());
    }
    if state.settings.read().map_err(|error| error.to_string())?.dock_enabled {
        window.show().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DockPlacement {
    pub side: String,
    pub screen_height: f64,
    pub scale_factor: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct RectF64 {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl RectF64 {
    fn overlap_area(self, other: Self) -> f64 {
        let w = (self.x + self.width).min(other.x + other.width) - self.x.max(other.x);
        let h = (self.y + self.height).min(other.y + other.height) - self.y.max(other.y);
        if w > 0.0 && h > 0.0 {
            w * h
        } else {
            0.0
        }
    }

    fn contains_point(self, px: f64, py: f64) -> bool {
        px >= self.x && px < self.x + self.width && py >= self.y && py < self.y + self.height
    }

    fn squared_distance_to(self, px: f64, py: f64) -> f64 {
        let cx = px.clamp(self.x, self.x + self.width);
        let cy = py.clamp(self.y, self.y + self.height);
        (px - cx).powi(2) + (py - cy).powi(2)
    }
}

/// Pick the monitor that owns `win_rect` in a unified coordinate space
/// (Win32 virtual-screen physical pixels on Windows; CoreGraphics logical points on macOS).
///
/// Using overlap area (with an anchored-edge tie-breaker when `anchor_side` is known, and
/// nearest-distance fallback if dragged past screen bounds) avoids `monitorFromPoint`
/// logical/physical unit mismatches on Retina macOS and prevents an edge-snapped window
/// from jumping to the neighbouring screen across a shared border.
pub(crate) fn select_monitor_index(
    monitors: &[RectF64],
    win_rect: RectF64,
    anchor_side: Option<&str>,
) -> Option<usize> {
    if monitors.is_empty() {
        return None;
    }
    let probe_x = match anchor_side {
        Some("left") => win_rect.x + 1.0,
        Some("right") => win_rect.x + (win_rect.width - 1.0).max(0.0),
        _ => win_rect.x + win_rect.width * 0.5,
    };
    let probe_y = win_rect.y + win_rect.height * 0.5;

    let mut best_overlap = 0.0f64;
    let mut best_index: Option<usize> = None;
    let mut best_contains_probe = false;
    for (index, monitor) in monitors.iter().copied().enumerate() {
        let overlap = monitor.overlap_area(win_rect);
        if overlap <= 0.0 {
            continue;
        }
        let contains_probe = monitor.contains_point(probe_x, probe_y);
        let better = overlap > best_overlap + 0.5
            || ((overlap - best_overlap).abs() <= 0.5 && contains_probe && !best_contains_probe);
        if better {
            best_overlap = overlap;
            best_index = Some(index);
            best_contains_probe = contains_probe;
        }
    }
    if best_index.is_some() {
        return best_index;
    }

    monitors
        .iter()
        .copied()
        .enumerate()
        .min_by(|(_, a), (_, b)| {
            a.squared_distance_to(probe_x, probe_y)
                .partial_cmp(&b.squared_distance_to(probe_x, probe_y))
                .unwrap_or(std::cmp::Ordering::Equal)
        })
        .map(|(index, _)| index)
}

fn dock_menu_bounds(work: RectF64, x: f64, y: f64, unit: f64, anchor_side: &str) -> RectF64 {
    let width = (232.0 * unit).min(work.width);
    let height = (146.0 * unit).min(work.height);
    let inset = 24.0 * unit;
    let left = if anchor_side == "right" { x + inset - width } else { x - inset };
    RectF64 {
        x: left.clamp(work.x, work.x + work.width - width),
        y: (y - inset).clamp(work.y, work.y + work.height - height),
        width,
        height,
    }
}

fn scale_len(logical: f64, unit_scale: f64, round_units: bool) -> f64 {
    let scaled = logical * unit_scale;
    if round_units {
        scaled.round()
    } else {
        scaled
    }
}

pub(crate) fn expanded_dock_bounds(
    monitor: RectF64,
    unit_scale: f64,
    round_units: bool,
    anchor_side: &str,
    logical_width: f64,
    logical_height: f64,
) -> RectF64 {
    let width = scale_len(logical_width, unit_scale, round_units);
    let height = scale_len(logical_height, unit_scale, round_units);
    let x = if anchor_side == "left" {
        monitor.x
    } else {
        monitor.x + monitor.width - width
    };
    let y = monitor.y + (monitor.height - height).max(0.0) * 0.5;
    RectF64 {
        x: if round_units { x.round() } else { x },
        y: if round_units { y.round() } else { y },
        width,
        height,
    }
}

pub(crate) fn collapsed_dock_bounds(
    monitor: RectF64,
    unit_scale: f64,
    round_units: bool,
    win_y: f64,
    win_height: f64,
    anchor_side: &str,
    logical_size: f64,
    anchor_offset_y: Option<f64>,
) -> RectF64 {
    let size = scale_len(logical_size, unit_scale, round_units);
    let center_y = match anchor_offset_y {
        Some(offset) => win_y + offset * unit_scale,
        None => win_y + win_height * 0.5,
    };
    let x = if anchor_side == "left" {
        monitor.x
    } else {
        monitor.x + monitor.width - size
    };
    let max_y = (monitor.y + monitor.height - size).max(monitor.y);
    let y = (center_y - size * 0.5).clamp(monitor.y, max_y);
    RectF64 {
        x: if round_units { x.round() } else { x },
        y: if round_units { y.round() } else { y },
        width: size,
        height: size,
    }
}

pub(crate) fn snapped_collapsed_dock_bounds(
    monitor: RectF64,
    unit_scale: f64,
    round_units: bool,
    win_rect: RectF64,
    logical_size: f64,
) -> (&'static str, RectF64) {
    let center_x = win_rect.x + win_rect.width * 0.5;
    let left_distance = (center_x - monitor.x).abs();
    let right_distance = (monitor.x + monitor.width - center_x).abs();
    let side = if left_distance <= right_distance {
        "left"
    } else {
        "right"
    };
    let size = scale_len(logical_size, unit_scale, round_units);
    let x = if side == "left" {
        monitor.x
    } else {
        monitor.x + monitor.width - size
    };
    let max_y = (monitor.y + monitor.height - size).max(monitor.y);
    let y = win_rect.y.clamp(monitor.y, max_y);
    (
        side,
        RectF64 {
            x: if round_units { x.round() } else { x },
            y: if round_units { y.round() } else { y },
            width: size,
            height: size,
        },
    )
}

pub(crate) fn pinned_window_label(note_id: &str) -> String {
    let safe: String = note_id
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
                ch
            } else {
                '_'
            }
        })
        .collect();
    if safe.is_empty() {
        "pinned-note".to_string()
    } else {
        format!("pinned-{safe}")
    }
}

fn encode_query_component(value: &str) -> String {
    let mut encoded = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            encoded.push(byte as char);
        } else {
            encoded.push_str(&format!("%{byte:02X}"));
        }
    }
    encoded
}

pub(crate) fn pinned_note_bounds(
    monitor: RectF64,
    unit_scale: f64,
    round_units: bool,
    anchor_origin_x: f64,
    anchor_origin_y: f64,
    offset_x: f64,
    offset_y: f64,
    logical_width: f64,
    logical_height: f64,
    anchor_side: &str,
    existing_rects: &[RectF64],
) -> RectF64 {
    let width = scale_len(logical_width, unit_scale, round_units);
    let height = scale_len(logical_height, unit_scale, round_units);
    let max_x = (monitor.x + monitor.width - width).max(monitor.x);
    let max_y = (monitor.y + monitor.height - height).max(monitor.y);
    let mut x = (anchor_origin_x + offset_x * unit_scale).clamp(monitor.x, max_x);
    let mut y = (anchor_origin_y + offset_y * unit_scale).clamp(monitor.y, max_y);

    // Gently cascade consecutive pinned notes that would otherwise stack pixel-for-pixel.
    let collide_threshold = 16.0 * unit_scale;
    let step_x = if anchor_side == "left" {
        24.0 * unit_scale
    } else {
        -24.0 * unit_scale
    };
    let step_y = 24.0 * unit_scale;
    for _ in 0..12 {
        let collides = existing_rects.iter().any(|existing| {
            (existing.x - x).abs() < collide_threshold && (existing.y - y).abs() < collide_threshold
        });
        if !collides {
            break;
        }
        let next_x = (x + step_x).clamp(monitor.x, max_x);
        let next_y = (y + step_y).clamp(monitor.y, max_y);
        if (next_x - x).abs() < 1.0 && (next_y - y).abs() < 1.0 {
            break;
        }
        x = next_x;
        y = next_y;
    }

    RectF64 {
        x: if round_units { x.round() } else { x },
        y: if round_units { y.round() } else { y },
        width,
        height,
    }
}

pub(crate) fn resized_pinned_note_bounds(
    monitor: RectF64,
    unit_scale: f64,
    round_units: bool,
    win_rect: RectF64,
    logical_width: f64,
    logical_height: f64,
) -> RectF64 {
    let width = scale_len(logical_width, unit_scale, round_units);
    let height = scale_len(logical_height, unit_scale, round_units);
    let max_x = (monitor.x + monitor.width - width).max(monitor.x);
    let max_y = (monitor.y + monitor.height - height).max(monitor.y);
    let x = win_rect.x.clamp(monitor.x, max_x);
    let y = win_rect.y.clamp(monitor.y, max_y);
    RectF64 {
        x: if round_units { x.round() } else { x },
        y: if round_units { y.round() } else { y },
        width,
        height,
    }
}

pub(crate) fn dock_panel_bounds(
    monitor: RectF64,
    unit_scale: f64,
    round_units: bool,
    rail_y: f64,
    rail_height: f64,
    anchor_side: &str,
) -> RectF64 {
    let width = scale_len(536.0, unit_scale, round_units);
    let height = scale_len(720.0, unit_scale, round_units);
    let x = if anchor_side == "left" {
        monitor.x
    } else {
        monitor.x + monitor.width - width
    };
    let max_y = (monitor.y + monitor.height - height).max(monitor.y);
    let y = (rail_y + rail_height * 0.5 - height * 0.5).clamp(monitor.y, max_y);
    RectF64 {
        x: if round_units { x.round() } else { x },
        y: if round_units { y.round() } else { y },
        width,
        height,
    }
}

fn monitor_unified_rect(monitor: &tauri::Monitor) -> RectF64 {
    let pos = monitor.position();
    let size = monitor.size();
    if cfg!(target_os = "macos") {
        let scale = monitor.scale_factor().max(0.01);
        RectF64 {
            x: f64::from(pos.x) / scale,
            y: f64::from(pos.y) / scale,
            width: f64::from(size.width) / scale,
            height: f64::from(size.height) / scale,
        }
    } else {
        RectF64 {
            x: f64::from(pos.x),
            y: f64::from(pos.y),
            width: f64::from(size.width),
            height: f64::from(size.height),
        }
    }
}

fn window_unified_rect(window: &tauri::WebviewWindow) -> Result<RectF64, String> {
    let pos = window.outer_position().map_err(|error| error.to_string())?;
    let size = window.outer_size().map_err(|error| error.to_string())?;
    if cfg!(target_os = "macos") {
        let scale = window.scale_factor().map_err(|error| error.to_string())?.max(0.01);
        Ok(RectF64 {
            x: f64::from(pos.x) / scale,
            y: f64::from(pos.y) / scale,
            width: f64::from(size.width) / scale,
            height: f64::from(size.height) / scale,
        })
    } else {
        Ok(RectF64 {
            x: f64::from(pos.x),
            y: f64::from(pos.y),
            width: f64::from(size.width),
            height: f64::from(size.height),
        })
    }
}

/// Return the top-left of the WebView content rather than the outer HWND.
///
/// Pin requests provide `getBoundingClientRect()` coordinates, whose origin is
/// the WebView client area. Using `outer_position()` here is normally harmless
/// for a frameless window, but becomes a visible offset when tao/Windows briefly
/// retains a caption or border while a dynamic window is being created.
fn window_content_origin_unified(window: &tauri::WebviewWindow) -> Result<(f64, f64), String> {
    let pos = window.inner_position().map_err(|error| error.to_string())?;
    if cfg!(target_os = "macos") {
        let scale = window.scale_factor().map_err(|error| error.to_string())?.max(0.01);
        Ok((f64::from(pos.x) / scale, f64::from(pos.y) / scale))
    } else {
        Ok((f64::from(pos.x), f64::from(pos.y)))
    }
}

fn resolve_window_monitor(
    window: &tauri::WebviewWindow,
    anchor_side: Option<&str>,
) -> Result<(tauri::Monitor, RectF64), String> {
    let win_rect = window_unified_rect(window)?;
    let monitors = window.available_monitors().map_err(|error| error.to_string())?;
    let monitor_rects: Vec<RectF64> = monitors.iter().map(monitor_unified_rect).collect();
    if let Some(index) = select_monitor_index(&monitor_rects, win_rect, anchor_side) {
        if let Some(monitor) = monitors.into_iter().nth(index) {
            return Ok((monitor, win_rect));
        }
    }
    let fallback = window
        .current_monitor()
        .map_err(|error| error.to_string())?
        .or(window.primary_monitor().map_err(|error| error.to_string())?)
        .ok_or_else(|| "no monitor is available".to_string())?;
    Ok((fallback, win_rect))
}

fn apply_monitor_bounds(
    window: &tauri::WebviewWindow,
    bounds: RectF64,
    scale_factor: f64,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let _ = scale_factor;
        window
            .set_size(tauri::LogicalSize::new(bounds.width, bounds.height))
            .map_err(|error| error.to_string())?;
        window
            .set_position(tauri::LogicalPosition::new(bounds.x, bounds.y))
            .map_err(|error| error.to_string())
    }
    #[cfg(target_os = "windows")]
    {
        apply_window_rect_and_scale_windows(
            window,
            bounds.x.round() as i32,
            bounds.y.round() as i32,
            bounds.width.round().max(1.0) as u32,
            bounds.height.round().max(1.0) as u32,
            scale_factor,
        )
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = scale_factor;
        window
            .set_position(tauri::PhysicalPosition::new(
                bounds.x.round() as i32,
                bounds.y.round() as i32,
            ))
            .map_err(|error| error.to_string())?;
        window
            .set_size(tauri::PhysicalSize::new(
                bounds.width.round().max(1.0) as u32,
                bounds.height.round().max(1.0) as u32,
            ))
            .map_err(|error| error.to_string())
    }
}

fn placement_for_monitor(monitor: &tauri::Monitor, side: &str) -> DockPlacement {
    let scale_factor = monitor.scale_factor().max(0.01);
    let screen_height = f64::from(monitor.size().height) / scale_factor;
    DockPlacement {
        side: side.to_string(),
        screen_height,
        scale_factor,
    }
}

/// Restore the starting Dock size and edge on the primary monitor.
pub(crate) fn place_initial_dock(
    window: &tauri::WebviewWindow,
    anchor_side: &str,
) -> Result<(), String> {
    let (logical_width, logical_height) = (104.0, 720.0);
    let monitor = window
        .primary_monitor()
        .map_err(|error| error.to_string())?
        .or(window.current_monitor().map_err(|error| error.to_string())?)
        .ok_or_else(|| "no monitor is available".to_string())?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let bounds = expanded_dock_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        anchor_side,
        logical_width,
        logical_height,
    );
    apply_monitor_bounds(window, bounds, scale)
}

/// Resize and edge-snap the Dock as one native operation on its current monitor.
/// Doing position + size atomically prevents a right-edge Dock on a left monitor
/// from transiently expanding into the neighbouring monitor and triggering a
/// cross-monitor DPI jump, while keeping WebView2's RasterizationScale in lockstep.
#[tauri::command]
pub fn resize_and_snap_dock(
    window: tauri::WebviewWindow,
    anchor_side: String,
    logical_width: f64,
    logical_height: f64,
) -> Result<DockPlacement, String> {
    resize_and_snap_dock_impl(&window, &anchor_side, logical_width, logical_height)
}

pub(crate) fn resize_and_snap_dock_impl(
    window: &tauri::WebviewWindow,
    anchor_side: &str,
    logical_width: f64,
    logical_height: f64,
) -> Result<DockPlacement, String> {
    let (monitor, _) = resolve_window_monitor(window, Some(anchor_side))?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let bounds = expanded_dock_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        anchor_side,
        logical_width,
        logical_height,
    );
    apply_monitor_bounds(window, bounds, scale)?;
    Ok(placement_for_monitor(&monitor, anchor_side))
}

#[tauri::command]
pub fn collapse_dock_window(
    window: tauri::WebviewWindow,
    anchor_side: String,
    logical_size: f64,
    anchor_offset_y: Option<f64>,
) -> Result<DockPlacement, String> {
    let (monitor, win_rect) = resolve_window_monitor(&window, Some(&anchor_side))?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let bounds = collapsed_dock_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        win_rect.y,
        win_rect.height,
        &anchor_side,
        logical_size,
        anchor_offset_y,
    );
    apply_monitor_bounds(&window, bounds, scale)?;
    Ok(placement_for_monitor(&monitor, &anchor_side))
}

#[tauri::command]
pub fn snap_collapsed_dock(
    window: tauri::WebviewWindow,
    logical_size: f64,
) -> Result<DockPlacement, String> {
    let (monitor, win_rect) = resolve_window_monitor(&window, None)?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let (side, bounds) = snapped_collapsed_dock_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        win_rect,
        logical_size,
    );
    apply_monitor_bounds(&window, bounds, scale)?;
    Ok(placement_for_monitor(&monitor, side))
}

#[tauri::command]
pub fn start_dock_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    if !primary_mouse_button_pressed_impl() {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        return crate::macos_dock::start_drag(&window);
    }
    #[cfg(not(target_os = "macos"))]
    {
        window.start_dragging().map_err(|error| error.to_string())
    }
}

#[tauri::command]
pub fn toggle_dock_window(app: tauri::AppHandle) -> Result<bool, String> {
    let dock = app
        .get_webview_window("dock")
        .ok_or_else(|| "dock window is unavailable".to_string())?;
    let visible = dock.is_visible().map_err(|error| error.to_string())?;
    if visible {
        let _ = app.emit_to("dock", "dock:hidden", ());
        dock.hide().map_err(|error| error.to_string())?;
        if let Some(panel) = app.get_webview_window("dock-panel") {
            let _ = panel.hide();
        }
        let _ = hide_all_pinned_note_windows_impl(&app);
        Ok(false)
    } else {
        dock.show().map_err(|error| error.to_string())?;
        let _ = app.emit_to("dock", "dock:shown", ());
        Ok(true)
    }
}

#[derive(Deserialize)]
pub struct ScreenPoint {
    x: i32,
    y: i32,
}

#[tauri::command]
pub fn sample_screen_luminance(points: Vec<ScreenPoint>) -> Vec<Option<f64>> {
    sample_luminance_impl(&points)
}

#[tauri::command]
pub fn is_primary_mouse_button_pressed() -> bool {
    primary_mouse_button_pressed_impl()
}

#[tauri::command]
pub fn show_dock_panel(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    anchor_side: String,
) -> Result<(), String> {
    use tauri::Manager;

    let panel = app
        .get_webview_window("dock-panel")
        .ok_or_else(|| "dock panel window is unavailable".to_string())?;
    let panel_was_visible = panel.is_visible().map_err(|error| error.to_string())?;
    let (monitor, rail_rect) = resolve_window_monitor(&window, Some(&anchor_side))?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let bounds = dock_panel_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        rail_rect.y,
        rail_rect.height,
        &anchor_side,
    );

    enforce_frameless_window(&panel)?;
    enforce_frameless_window(&window)?;
    apply_monitor_bounds(&panel, bounds, scale)?;
    enforce_frameless_window(&panel)?;
    set_panel_dock_passthrough(&panel, &anchor_side, false)?;
    if !panel_was_visible {
        panel.show().map_err(|error| error.to_string())?;
    }
    panel.set_focus().map_err(|error| error.to_string())?;
    enforce_frameless_window(&panel)?;
    // Keep the Dock above the temporarily overlapping animation window so its
    // hover and click targets work from the very first animation frame.
    raise_window_without_focus(&window)?;
    enforce_frameless_window(&window)
}

#[tauri::command]
pub fn settle_dock_panel(app: tauri::AppHandle, anchor_side: String) -> Result<(), String> {
    use tauri::Manager;

    let panel = app
        .get_webview_window("dock-panel")
        .ok_or_else(|| "dock panel window is unavailable".to_string())?;
    // On Windows the webview measures the paper every frame and owns the hit
    // region through `set_dock_panel_hit_region`; a fixed strip would override
    // it. Other platforms keep the coarse passthrough.
    if cfg!(target_os = "windows") {
        return Ok(());
    }
    set_panel_dock_passthrough(&panel, &anchor_side, true)
}

#[tauri::command]
pub fn prepare_dock_panel_animation(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;

    let panel = app
        .get_webview_window("dock-panel")
        .ok_or_else(|| "dock panel window is unavailable".to_string())?;
    if cfg!(target_os = "windows") {
        return Ok(());
    }
    set_panel_dock_passthrough(&panel, "right", false)
}

#[tauri::command]
pub fn hide_dock_panel(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;

    if let Some(panel) = app.get_webview_window("dock-panel") {
        panel.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub(crate) fn hide_all_pinned_note_windows_impl(app: &tauri::AppHandle) -> Result<Vec<String>, String> {
    let mut hidden = Vec::new();
    for (label, window) in app.webview_windows() {
        if !label.starts_with("pinned-") {
            continue;
        }
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
            hidden.push(label);
        }
    }
    Ok(hidden)
}

async fn configure_pinned_window_on_main_thread(
    window: tauri::WebviewWindow,
    bounds: RectF64,
    scale: f64,
    install_subclass: bool,
) -> Result<(), String> {
    let (tx, rx) = tokio::sync::oneshot::channel();
    let target = window.clone();
    window
        .run_on_main_thread(move || {
            let result = (|| {
                if install_subclass {
                    install_frameless_dock_window(&target)?;
                } else {
                    enforce_frameless_window(&target)?;
                }
                apply_monitor_bounds(&target, bounds, scale)?;
                enforce_frameless_window(&target)
            })();
            let _ = tx.send(result);
        })
        .map_err(|error| error.to_string())?;
    rx.await
        .map_err(|_| "main thread dropped pinned window setup".to_string())?
}

#[tauri::command]
pub async fn open_pinned_note_window(
    app: tauri::AppHandle,
    note_id: String,
    mode: String,
    anchor_side: String,
    card_offset_x: f64,
    card_offset_y: f64,
    logical_width: f64,
    logical_height: f64,
) -> Result<String, String> {
    let label = pinned_window_label(&note_id);
    let safe_mode = if mode == "edit" { "edit" } else { "preview" };
    let safe_side = if anchor_side == "left" { "left" } else { "right" };
    let width = logical_width.clamp(280.0, 560.0);
    let height = logical_height.clamp(260.0, 920.0);

    let reference = app
        .get_webview_window("dock-panel")
        .or_else(|| app.get_webview_window("dock"))
        .ok_or_else(|| "dock window is unavailable".to_string())?;
    let (monitor, _) = resolve_window_monitor(&reference, Some(safe_side))?;
    let (reference_x, reference_y) = window_content_origin_unified(&reference)?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };

    let existing_rects: Vec<RectF64> = app
        .webview_windows()
        .into_iter()
        .filter(|(other_label, win)| {
            other_label.starts_with("pinned-")
                && other_label != &label
                && win.is_visible().unwrap_or(false)
        })
        .filter_map(|(_, win)| window_unified_rect(&win).ok())
        .collect();

    let bounds = pinned_note_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        reference_x,
        reference_y,
        card_offset_x,
        card_offset_y,
        width,
        height,
        safe_side,
        &existing_rects,
    );

    if let Some(existing) = app.get_webview_window(&label) {
        configure_pinned_window_on_main_thread(existing, bounds, scale, false).await?;
        return Ok(label);
    }

    let url = format!(
        "index.html#/dock-pinned?noteId={}&mode={}&side={}",
        encode_query_component(&note_id),
        safe_mode,
        safe_side
    );
    #[allow(unused_mut)]
    let mut builder =
        tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::App(url.into()))
            .title("Flank Note")
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .maximizable(false)
            .minimizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(true)
            .visible(false)
            .inner_size(width, height);
    #[cfg(target_os = "macos")]
    {
        builder = builder.accept_first_mouse(true);
    }
    let win = builder.build().map_err(|error| error.to_string())?;
    // `open_pinned_note_window` runs on a Tokio worker thread (required so
    // `WebviewWindowBuilder::build` does not deadlock the UI thread). Win32
    // `SetWindowSubclass` rejects cross-thread calls, so subclass install,
    // bounds placement, and frameless enforcement must run on the main thread.
    configure_pinned_window_on_main_thread(win, bounds, scale, true).await?;
    Ok(label)
}

#[tauri::command]
pub fn show_pinned_note_window(
    app: tauri::AppHandle,
    note_id: String,
    focus: Option<bool>,
) -> Result<(), String> {
    let label = pinned_window_label(&note_id);
    let Some(win) = app.get_webview_window(&label) else {
        return Ok(());
    };
    enforce_frameless_window(&win)?;
    if !win.is_visible().unwrap_or(false) {
        win.show().map_err(|error| error.to_string())?;
    }
    if focus.unwrap_or(true) {
        let _ = win.set_focus();
    }
    enforce_frameless_window(&win)
}

#[tauri::command]
pub fn focus_pinned_note_window(app: tauri::AppHandle, note_id: String) -> Result<(), String> {
    show_pinned_note_window(app, note_id, Some(true))
}

#[tauri::command]
pub async fn close_pinned_note_window(app: tauri::AppHandle, note_id: String) -> Result<(), String> {
    let label = pinned_window_label(&note_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.hide();
        win.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn hide_all_pinned_note_windows(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    hide_all_pinned_note_windows_impl(&app)
}

#[tauri::command]
pub fn show_pinned_note_windows(app: tauri::AppHandle, note_ids: Vec<String>) -> Result<(), String> {
    for note_id in note_ids {
        let label = pinned_window_label(&note_id);
        let Some(win) = app.get_webview_window(&label) else {
            continue;
        };
        enforce_frameless_window(&win)?;
        if !win.is_visible().unwrap_or(false) {
            win.show().map_err(|error| error.to_string())?;
        }
        enforce_frameless_window(&win)?;
    }
    Ok(())
}

#[tauri::command]
pub fn resize_pinned_note_window(
    window: tauri::WebviewWindow,
    logical_width: f64,
    logical_height: f64,
) -> Result<(), String> {
    if !window.label().starts_with("pinned-") {
        return Err("not a pinned note window".to_string());
    }
    let width = logical_width.clamp(280.0, 560.0);
    let height = logical_height.clamp(260.0, 920.0);
    let (monitor, win_rect) = resolve_window_monitor(&window, None)?;
    let scale = monitor.scale_factor().max(0.01);
    let mon_rect = monitor_unified_rect(&monitor);
    let unit_scale = if cfg!(target_os = "macos") { 1.0 } else { scale };
    let bounds = resized_pinned_note_bounds(
        mon_rect,
        unit_scale,
        !cfg!(target_os = "macos"),
        win_rect,
        width,
        height,
    );
    apply_monitor_bounds(&window, bounds, scale)?;
    enforce_frameless_window(&window)
}

#[tauri::command]
pub fn start_pinned_note_drag(window: tauri::WebviewWindow) -> Result<(), String> {
    if !window.label().starts_with("pinned-") {
        return Err("not a pinned note window".to_string());
    }
    if !primary_mouse_button_pressed_impl() {
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        return crate::macos_dock::start_drag(&window);
    }
    #[cfg(not(target_os = "macos"))]
    {
        window.start_dragging().map_err(|error| error.to_string())
    }
}

/// Toast payload for the main window. Mirrors `NotificationMessage` in notificationService.ts.
#[derive(Clone, Serialize)]
struct MainNotification {
    message: String,
    kind: String,
}

#[tauri::command]
pub fn show_main_notification(
    app: tauri::AppHandle,
    message: String,
    kind: Option<String>,
) -> Result<(), String> {
    // Dock actions must not reveal or restore the main window just to display
    // feedback. Deliver the toast only when the user already has the main
    // window visible; hidden/minimized windows remain untouched.
    let main = app.get_webview_window("main")
        .ok_or_else(|| "main window is unavailable".to_string())?;
    let visible = main.is_visible().map_err(|error| error.to_string())?;
    let minimized = main.is_minimized().map_err(|error| error.to_string())?;
    if !visible || minimized {
        return Ok(());
    }
    let payload = MainNotification {
        message,
        kind: kind.unwrap_or_else(|| "info".to_string()),
    };
    app.emit_to("main", "main:notification", payload)
        .map_err(|error| error.to_string())
}

#[cfg(target_os = "windows")]
fn raise_window_without_focus(window: &tauri::WebviewWindow) -> Result<(), String> {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowPos(
            window: Hwnd,
            insert_after: Hwnd,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            flags: u32,
        ) -> i32;
    }

    const HWND_TOPMOST: Hwnd = -1isize as Hwnd;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOACTIVATE: u32 = 0x0010;
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let result = unsafe {
        SetWindowPos(
            hwnd,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE,
        )
    };
    if result == 0 {
        Err("failed to raise dock above panel".to_string())
    } else {
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
fn raise_window_without_focus(_window: &tauri::WebviewWindow) -> Result<(), String> {
    Ok(())
}

/// Win32 style bits (`WS_CAPTION` = `WS_BORDER | WS_DLGFRAME`, plus sizing/system
/// menu buttons) that `tao` retains even on `decorations: false` windows and
/// restores during `show()` / `hide()`. Once `SetWindowRgn` disables DWM
/// non-client rendering, leaving any of these bits set lets `DefWindowProcW`
/// paint classic `[□][✕]` caption chrome onto the HWND redirection surface on
/// `WM_NCACTIVATE` / `WM_NCPAINT`.
pub(crate) const FRAMELESS_STRIP_STYLE: isize = 0x0080_0000 // WS_BORDER
    | 0x0040_0000 // WS_DLGFRAME
    | 0x0004_0000 // WS_THICKFRAME
    | 0x0008_0000 // WS_SYSMENU
    | 0x0002_0000 // WS_MINIMIZEBOX
    | 0x0001_0000; // WS_MAXIMIZEBOX

/// Explicit popup style prevents tao from recreating a client-area caption on
/// dynamically created windows after `decorations(false)` has been applied.
const FRAMELESS_POPUP_STYLE: isize = 0x8000_0000u32 as isize; // WS_POPUP

/// Win32 extended border style bits that can draw classic non-client edges.
pub(crate) const FRAMELESS_STRIP_EXSTYLE: isize = 0x0000_0001 // WS_EX_DLGMODALFRAME
    | 0x0000_0100 // WS_EX_WINDOWEDGE
    | 0x0000_0200 // WS_EX_CLIENTEDGE
    | 0x0002_0000; // WS_EX_STATICEDGE

pub(crate) fn strip_frameless_style_bits(style: isize) -> isize {
    style & !FRAMELESS_STRIP_STYLE
}

pub(crate) fn strip_frameless_exstyle_bits(ex_style: isize) -> isize {
    ex_style & !FRAMELESS_STRIP_EXSTYLE
}

#[cfg(target_os = "windows")]
fn frameless_style(style: isize) -> isize {
    strip_frameless_style_bits(style) | FRAMELESS_POPUP_STYLE
}

#[cfg(target_os = "windows")]
fn hwnd_owned_by_current_thread(hwnd: *mut std::ffi::c_void) -> bool {
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetCurrentThreadId() -> u32;
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetWindowThreadProcessId(hwnd: *mut std::ffi::c_void, process_id: *mut u32) -> u32;
    }

    unsafe {
        let owner_tid = GetWindowThreadProcessId(hwnd, std::ptr::null_mut());
        owner_tid != 0 && owner_tid == GetCurrentThreadId()
    }
}

/// Install permanent Win32 frameless protection on `dock`, `dock-panel`, and
/// `pinned-*` windows before their first `show()` or `SetWindowRgn` call.
///
/// `comctl32::SetWindowSubclass` rejects cross-thread calls (`FALSE`), so any
/// invocation from a Tokio worker thread is marshaled onto the window's GUI
/// thread automatically.
#[cfg(target_os = "windows")]
pub(crate) fn install_frameless_dock_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    if hwnd_owned_by_current_thread(hwnd) {
        install_frameless_hwnd(hwnd)?;
        return enforce_frameless_window(window);
    }

    let target = window.clone();
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    window
        .run_on_main_thread(move || {
            let result = (|| {
                let hwnd = target.hwnd().map_err(|error| error.to_string())?.0;
                install_frameless_hwnd(hwnd)?;
                enforce_frameless_window(&target)
            })();
            let _ = tx.send(result);
        })
        .map_err(|error| error.to_string())?;
    rx.recv()
        .map_err(|_| "main thread dropped frameless window install".to_string())?
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn install_frameless_dock_window(_window: &tauri::WebviewWindow) -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "windows")]
fn install_frameless_hwnd(hwnd: *mut std::ffi::c_void) -> Result<(), String> {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;
    type SubclassProc = unsafe extern "system" fn(
        hwnd: Hwnd,
        msg: u32,
        wparam: usize,
        lparam: isize,
        uid_subclass: usize,
        ref_data: usize,
    ) -> isize;

    #[repr(C)]
    struct StyleStruct {
        style_old: u32,
        style_new: u32,
    }

    #[link(name = "comctl32")]
    unsafe extern "system" {
        fn SetWindowSubclass(
            hwnd: Hwnd,
            subclass_proc: SubclassProc,
            uid_subclass: usize,
            ref_data: usize,
        ) -> i32;
        fn DefSubclassProc(hwnd: Hwnd, msg: u32, wparam: usize, lparam: isize) -> isize;
        fn RemoveWindowSubclass(
            hwnd: Hwnd,
            subclass_proc: SubclassProc,
            uid_subclass: usize,
        ) -> i32;
    }

    const FRAMELESS_SUBCLASS_ID: usize = 0x464C_4E4B; // "FLNK"
    const GWL_STYLE: i32 = -16;
    const GWL_EXSTYLE: i32 = -20;
    const WM_STYLECHANGING: u32 = 0x007C;
    const WM_NCDESTROY: u32 = 0x0082;
    const WM_NCPAINT: u32 = 0x0085;
    const WM_NCACTIVATE: u32 = 0x0086;
    const WM_NCUAHDRAWCAPTION: u32 = 0x00AE;
    const WM_NCUAHDRAWFRAME: u32 = 0x00AF;

    unsafe extern "system" fn frameless_subclass_proc(
        hwnd: Hwnd,
        msg: u32,
        wparam: usize,
        lparam: isize,
        uid_subclass: usize,
        _ref_data: usize,
    ) -> isize {
        match msg {
            WM_STYLECHANGING if lparam != 0 => {
                // Prevent `tao`'s `WindowState::apply_diff` (e.g. during show/hide)
                // from ever committing caption or border bits back to the HWND.
                let ss = &mut *(lparam as *mut StyleStruct);
                match wparam as i32 {
                    GWL_STYLE => {
                        ss.style_new = frameless_style(ss.style_new as isize) as u32;
                        return 0;
                    }
                    GWL_EXSTYLE => {
                        ss.style_new = strip_frameless_exstyle_bits(ss.style_new as isize) as u32;
                        return 0;
                    }
                    _ => {}
                }
            }
            WM_NCPAINT | WM_NCUAHDRAWCAPTION | WM_NCUAHDRAWFRAME => {
                return 0;
            }
            WM_NCACTIVATE => {
                // Forward to `tao` so it still updates `window_state.set_active`
                // and emits `onFocusChanged`, while passing `lParam = -1` (Win32
                // contract instructing `DefWindowProcW` not to repaint NC chrome).
                return DefSubclassProc(hwnd, msg, wparam, -1isize);
            }
            WM_NCDESTROY => {
                RemoveWindowSubclass(hwnd, frameless_subclass_proc, uid_subclass);
            }
            _ => {}
        }
        DefSubclassProc(hwnd, msg, wparam, lparam)
    }

    let ok = unsafe { SetWindowSubclass(hwnd, frameless_subclass_proc, FRAMELESS_SUBCLASS_ID, 0) };
    if ok == 0 {
        Err("failed to install frameless window subclass".to_string())
    } else {
        Ok(())
    }
}

#[cfg(target_os = "windows")]
fn enforce_frameless_hwnd(hwnd: *mut std::ffi::c_void) {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetWindowLongPtrW(window: Hwnd, index: i32) -> isize;
        fn SetWindowLongPtrW(window: Hwnd, index: i32, value: isize) -> isize;
        fn SetWindowPos(
            window: Hwnd,
            insert_after: Hwnd,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            flags: u32,
        ) -> i32;
    }

    const GWL_STYLE: i32 = -16;
    const GWL_EXSTYLE: i32 = -20;
    const SWP_NOSIZE: u32 = 0x0001;
    const SWP_NOMOVE: u32 = 0x0002;
    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_NOACTIVATE: u32 = 0x0010;
    const SWP_FRAMECHANGED: u32 = 0x0020;

    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let frameless_style = frameless_style(style);
        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let frameless_ex_style = strip_frameless_exstyle_bits(ex_style);
        if frameless_style != style {
            SetWindowLongPtrW(hwnd, GWL_STYLE, frameless_style);
        }
        if frameless_ex_style != ex_style {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, frameless_ex_style);
        }
        // Always send FRAMECHANGED. A dynamic WebView can already report the
        // stripped bits while retaining a stale non-client layout from the
        // creation phase; the frame change flushes that cached caption offset.
        SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        );
    }
}

#[cfg(target_os = "windows")]
pub(crate) fn enforce_frameless_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    enforce_frameless_hwnd(hwnd);
    hide_native_window_border(window)
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn enforce_frameless_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    hide_native_window_border(window)
}

#[cfg(target_os = "windows")]
fn hide_native_window_border(panel: &tauri::WebviewWindow) -> Result<(), String> {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;

    #[link(name = "dwmapi")]
    unsafe extern "system" {
        fn DwmSetWindowAttribute(
            window: Hwnd,
            attribute: u32,
            value: *const c_void,
            value_size: u32,
        ) -> i32;
    }

    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;
    let hwnd = panel.hwnd().map_err(|error| error.to_string())?.0;
    unsafe {
        // Older Windows versions may not support DWMWA_BORDER_COLOR. The
        // undecorated fallback remains valid, so this is intentionally best-effort.
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            &DWMWA_COLOR_NONE as *const u32 as *const c_void,
            std::mem::size_of::<u32>() as u32,
        );
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn hide_native_window_border(_panel: &tauri::WebviewWindow) -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "windows")]
pub(crate) fn native_window_scale_factor(window: &tauri::WebviewWindow) -> Result<f64, String> {
    use std::ffi::c_void;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDpiForWindow(hwnd: *mut c_void) -> u32;
    }

    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let dpi = unsafe { GetDpiForWindow(hwnd) };
    if dpi > 0 {
        Ok(f64::from(dpi) / 96.0)
    } else {
        window.scale_factor().map_err(|error| error.to_string())
    }
}

#[cfg(target_os = "windows")]
fn apply_window_rect_and_scale_windows(
    window: &tauri::WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    scale_factor: f64,
) -> Result<(), String> {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;

    #[repr(C)]
    #[derive(Clone, Copy, Default, PartialEq, Eq)]
    struct WinRect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowPos(
            window: Hwnd,
            insert_after: Hwnd,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            flags: u32,
        ) -> i32;
        fn GetWindowRect(window: Hwnd, rect: *mut WinRect) -> i32;
    }

    const SWP_NOZORDER: u32 = 0x0004;
    const SWP_NOACTIVATE: u32 = 0x0010;
    let hwnd = window.hwnd().map_err(|error| error.to_string())?.0;
    let w = width as i32;
    let h = height as i32;
    let expected = WinRect {
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
    };
    let mut geometry_changed = false;
    unsafe {
        let mut actual = WinRect::default();
        if GetWindowRect(hwnd, &mut actual) == 0 || actual != expected {
            geometry_changed = true;
            if SetWindowPos(
                hwnd,
                std::ptr::null_mut(),
                x,
                y,
                w,
                h,
                SWP_NOZORDER | SWP_NOACTIVATE,
            ) == 0
            {
                return Err("failed to position and size window".to_string());
            }
            // A cross-monitor move dispatches WM_DPICHANGED synchronously inside
            // SetWindowPos, where tao applies Windows' suggested_rect. Re-assert
            // the exact edge-flush rect now that the HWND owns the target DPI.
            if GetWindowRect(hwnd, &mut actual) != 0 && actual != expected {
                let _ = SetWindowPos(
                    hwnd,
                    std::ptr::null_mut(),
                    x,
                    y,
                    w,
                    h,
                    SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
        }
    }
    enforce_frameless_hwnd(hwnd);
    sync_webview_scale_and_bounds_windows(window, w, h, scale_factor, geometry_changed)
}

#[cfg(target_os = "windows")]
fn sync_webview_scale_and_bounds_windows(
    window: &tauri::WebviewWindow,
    width: i32,
    height: i32,
    scale_factor: f64,
    geometry_changed: bool,
) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller3;
    use windows::Win32::Foundation::RECT;
    use windows_core::Interface;

    window
        .with_webview(move |webview| {
            let controller = webview.controller();
            unsafe {
                let mut scale_mismatch = false;
                if let Ok(controller3) = controller.cast::<ICoreWebView2Controller3>() {
                    let mut current = 0.0;
                    if controller3.RasterizationScale(&mut current).is_ok()
                        && (current - scale_factor).abs() > 0.001
                    {
                        scale_mismatch = true;
                    }
                }
                if geometry_changed || scale_mismatch {
                    let _ = controller.NotifyParentWindowPositionChanged();
                }
                if let Ok(controller3) = controller.cast::<ICoreWebView2Controller3>() {
                    let mut current = 0.0;
                    if controller3.RasterizationScale(&mut current).is_ok()
                        && (current - scale_factor).abs() > 0.001
                    {
                        let _ = controller3.SetRasterizationScale(scale_factor);
                        let _ = controller3.SetShouldDetectMonitorScaleChanges(true);
                    }
                }
                let mut current_bounds = RECT::default();
                let target_bounds = RECT {
                    left: 0,
                    top: 0,
                    right: width,
                    bottom: height,
                };
                if scale_mismatch
                    || controller.Bounds(&mut current_bounds).is_err()
                    || current_bounds != target_bounds
                {
                    let _ = controller.SetBounds(target_bounds);
                }
            }
        })
        .map_err(|error| error.to_string())
}

#[cfg(target_os = "windows")]
fn set_panel_dock_passthrough(
    panel: &tauri::WebviewWindow,
    anchor_side: &str,
    enabled: bool,
) -> Result<(), String> {
    use std::ffi::c_void;

    type Hwnd = *mut c_void;
    type Hrgn = *mut c_void;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn SetWindowRgn(window: Hwnd, region: Hrgn, redraw: i32) -> i32;
    }

    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> Hrgn;
        fn DeleteObject(object: Hrgn) -> i32;
    }

    let hwnd = panel.hwnd().map_err(|error| error.to_string())?.0;
    let size = panel.outer_size().map_err(|error| error.to_string())?;
    let scale_factor = native_window_scale_factor(panel)?;
    // The dock rail width follows the user's "Dock size" setting, so the
    // passthrough strip is sized from the live dock window instead of a constant.
    let dock_clearance: i32 = panel
        .app_handle()
        .get_webview_window("dock")
        .and_then(|dock| dock.outer_size().ok())
        .map(|dock_size| dock_size.width as i32)
        .unwrap_or_else(|| (104.0 * scale_factor).round() as i32);
    let top_chrome_guard = (32.0 * scale_factor).round() as i32;
    let width = size.width as i32;
    let height = size.height as i32;
    let clearance = dock_clearance;
    let (left, right) = if !enabled {
        // Keep an explicit full-size region instead of restoring the system's
        // default region. Restoring it while the window is visible can expose
        // a one-frame Windows caption and opaque background during note swaps.
        (0, width)
    } else if anchor_side == "left" {
        (clearance, width)
    } else {
        (0, width - clearance)
    };

    // Strip caption styles BEFORE `SetWindowRgn(..., 1)` triggers a synchronous
    // Win32 repaint, then re-confirm afterwards.
    enforce_frameless_window(panel)?;
    unsafe {
        // The panel content is vertically centered, so excluding this unused
        // top strip is invisible to the UI while making it impossible for a
        // transient Windows caption to be painted during note switches.
        let region = CreateRectRgn(left, top_chrome_guard, right, height);
        if region.is_null() {
            return Err("failed to create dock panel hit region".to_string());
        }
        if SetWindowRgn(hwnd, region, 1) == 0 {
            DeleteObject(region);
            return Err("failed to apply dock panel hit region".to_string());
        }
    }
    // Region changes trigger a non-client repaint on Windows. Strip any
    // caption styles WebView2 exposed and suppress the remaining DWM border.
    enforce_frameless_window(panel)
}

#[cfg(not(target_os = "windows"))]
fn set_panel_dock_passthrough(
    _panel: &tauri::WebviewWindow,
    _anchor_side: &str,
    _enabled: bool,
) -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "windows")]
fn primary_mouse_button_pressed_impl() -> bool {
    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetAsyncKeyState(virtual_key: i32) -> i16;
    }

    const VK_LBUTTON: i32 = 0x01;
    unsafe { GetAsyncKeyState(VK_LBUTTON) < 0 }
}

#[cfg(target_os = "macos")]
fn primary_mouse_button_pressed_impl() -> bool {
    // `startDragging` enters AppKit's native drag loop, so the WebView does not
    // reliably receive pointerup. Query AppKit directly while that loop owns
    // the pointer; returning `false` here makes every press look like a click
    // and immediately expands the collapsed Dock.
    objc2_app_kit::NSEvent::pressedMouseButtons() & 1 != 0
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn primary_mouse_button_pressed_impl() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn sample_luminance_impl(points: &[ScreenPoint]) -> Vec<Option<f64>> {
    use std::ffi::c_void;

    type Hdc = *mut c_void;
    type Hwnd = *mut c_void;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetDC(window: Hwnd) -> Hdc;
        fn ReleaseDC(window: Hwnd, dc: Hdc) -> i32;
    }

    #[link(name = "gdi32")]
    unsafe extern "system" {
        fn GetPixel(dc: Hdc, x: i32, y: i32) -> u32;
    }

    fn linear_channel(value: u8) -> f64 {
        let channel = f64::from(value) / 255.0;
        if channel <= 0.04045 {
            channel / 12.92
        } else {
            ((channel + 0.055) / 1.055).powf(2.4)
        }
    }

    // Sampling is intentionally taken beside the translucent controls, so the
    // returned color represents the desktop/application below the Dock window.
    unsafe {
        let dc = GetDC(std::ptr::null_mut());
        if dc.is_null() {
            return vec![None; points.len()];
        }
        let result = points
            .iter()
            .map(|point| {
                let color = GetPixel(dc, point.x, point.y);
                if color == u32::MAX {
                    return None;
                }
                let red = (color & 0xff) as u8;
                let green = ((color >> 8) & 0xff) as u8;
                let blue = ((color >> 16) & 0xff) as u8;
                Some(
                    0.2126 * linear_channel(red)
                        + 0.7152 * linear_channel(green)
                        + 0.0722 * linear_channel(blue),
                )
            })
            .collect();
        ReleaseDC(std::ptr::null_mut(), dc);
        result
    }
}

#[cfg(not(target_os = "windows"))]
fn sample_luminance_impl(points: &[ScreenPoint]) -> Vec<Option<f64>> {
    vec![None; points.len()]
}

#[cfg(test)]
mod settings_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn dock_bounds_stay_flush_for_every_width_side_and_scale() {
        let logical_mon = RectF64 { x: 40.0, y: -20.0, width: 1280.0, height: 720.0 };
        for width in [88.0, 104.0, 120.0] {
            let left = expanded_dock_bounds(logical_mon, 1.0, false, "left", width, 360.0);
            let right = expanded_dock_bounds(logical_mon, 1.0, false, "right", width, 360.0);
            assert_eq!((left.x, left.y), (40.0, 160.0));
            assert_eq!(right.x + right.width, 1320.0);
            assert_eq!(right.y, 160.0);
        }

        for scale in [1.0, 1.5, 2.0] {
            let phys_mon = RectF64 {
                x: 2560.0,
                y: 0.0,
                width: 1920.0 * scale,
                height: 1080.0 * scale,
            };
            let right = expanded_dock_bounds(phys_mon, scale, true, "right", 104.0, 650.0);
            assert_eq!(right.width, (104.0 * scale).round());
            assert_eq!(right.height, (650.0 * scale).round());
            assert_eq!(right.x + right.width, phys_mon.x + phys_mon.width);
        }
    }

    #[test]
    fn collapsing_and_expanding_on_left_monitor_right_edge_never_jumps_to_right_monitor() {
        // Left: 2560x1600 @ 150%; Right: 1920x1080 @ 100% sharing x = 2560.
        let monitors = [
            RectF64 { x: 0.0, y: 0.0, width: 2560.0, height: 1600.0 },
            RectF64 { x: 2560.0, y: 0.0, width: 1920.0, height: 1080.0 },
        ];
        let expanded = expanded_dock_bounds(monitors[0], 1.5, true, "right", 104.0, 650.0);
        assert_eq!((expanded.x, expanded.width), (2404.0, 156.0));
        assert_eq!(select_monitor_index(&monitors, expanded, Some("right")), Some(0));

        let collapsed = collapsed_dock_bounds(
            monitors[0],
            1.5,
            true,
            expanded.y,
            expanded.height,
            "right",
            40.0,
            Some(23.0),
        );
        assert_eq!((collapsed.x, collapsed.width, collapsed.height), (2500.0, 60.0, 60.0));
        // Flush with x = 2560, yet 100% inside monitor 0: must never resolve to monitor 1.
        assert_eq!(select_monitor_index(&monitors, collapsed, Some("right")), Some(0));

        let restored = expanded_dock_bounds(monitors[0], 1.5, true, "right", 104.0, 650.0);
        assert_eq!(restored, expanded);
        assert_eq!(select_monitor_index(&monitors, restored, Some("right")), Some(0));
    }

    #[test]
    fn dock_menu_stays_inside_the_selected_monitor_work_area() {
        let left = RectF64 { x: 0.0, y: 0.0, width: 2560.0, height: 1528.0 };
        let right = RectF64 { x: 2560.0, y: 24.0, width: 1920.0, height: 1008.0 };
        let from_left = dock_menu_bounds(left, 2559.0, 1522.0, 1.5, "right");
        assert_eq!(from_left, RectF64 { x: 2212.0, y: 1309.0, width: 348.0, height: 219.0 });
        let from_right = dock_menu_bounds(right, 2561.0, 25.0, 1.0, "left");
        assert_eq!(from_right, RectF64 { x: 2560.0, y: 24.0, width: 232.0, height: 146.0 });
    }

    #[test]
    fn dragged_collapsed_dock_snaps_and_scales_to_destination_monitor() {
        let monitors = [
            RectF64 { x: 0.0, y: 0.0, width: 2560.0, height: 1600.0 },
            RectF64 { x: 2560.0, y: 0.0, width: 1920.0, height: 1080.0 },
        ];
        // Dragged a 40x40 (100% DPI) icon from monitor 1 onto monitor 0 (150% DPI) near its right half.
        let dropped = RectF64 { x: 2200.0, y: -30.0, width: 40.0, height: 40.0 };
        let idx = select_monitor_index(&monitors, dropped, None).unwrap();
        assert_eq!(idx, 0);
        let (side, snapped) = snapped_collapsed_dock_bounds(monitors[idx], 1.5, true, dropped, 40.0);
        assert_eq!(side, "right");
        assert_eq!(snapped, RectF64 { x: 2500.0, y: 0.0, width: 60.0, height: 60.0 });

        // Panel staged beside the expanded rail on monitor 1 uses monitor 1's 1.0x height (720), not monitor 0's 1080.
        let panel = dock_panel_bounds(monitors[1], 1.0, true, 215.0, 650.0, "left");
        assert_eq!(panel, RectF64 { x: 2560.0, y: 180.0, width: 536.0, height: 720.0 });
    }

    #[test]
    fn old_saved_settings_get_safe_defaults() {
        let settings: AppSettings = serde_json::from_value(json!({"language":"en-US","closeBehavior":"quit","launchAtLogin":true})).unwrap();
        assert_eq!(settings.theme, "system");
        assert_eq!(settings.close_behavior, "quit");
        assert!(settings.launch_at_login);
    }

    #[test]
    fn patches_preserve_other_windows_changes() {
        let first = merge_settings(&AppSettings::default(), None, Some(json!({"theme":"dark","language":"en-US"}))).unwrap();
        let second = merge_settings(&first, None, Some(json!({"closeBehavior":"quit","launchAtLogin":true}))).unwrap();
        let restored: AppSettings = serde_json::from_str(&serde_json::to_string(&second).unwrap()).unwrap();
        assert_eq!(restored.theme, "dark");
        assert_eq!(restored.language, "en-US");
        assert_eq!(restored.close_behavior, "quit");
        assert!(restored.launch_at_login);
    }

    #[tokio::test]
    async fn all_general_preferences_survive_database_reopen() {
        let directory = tempfile::tempdir().unwrap();
        let saved = merge_settings(&AppSettings::default(), None, Some(json!({
            "language":"en-US", "theme":"dark", "launchAtLogin":true, "closeBehavior":"quit"
        }))).unwrap();
        {
            let database = crate::infrastructure::sqlite::Database::open(directory.path()).await.unwrap();
            database.save_setting("app", &serde_json::to_string(&saved).unwrap()).await.unwrap();
        }
        let reopened = crate::infrastructure::sqlite::Database::open(directory.path()).await.unwrap();
        let restored: AppSettings = serde_json::from_str(&reopened.setting("app").await.unwrap().unwrap()).unwrap();
        assert_eq!(restored.language, "en-US");
        assert_eq!(restored.theme, "dark");
        assert!(restored.launch_at_login);
        assert_eq!(restored.close_behavior, "quit");
    }

    #[test]
    fn frameless_bitmasks_strip_caption_and_border_bits_while_preserving_visibility_and_topmost() {
        // Typical tao undecorated HWND style: WS_VISIBLE | WS_CLIPSIBLINGS | WS_CLIPCHILDREN
        // | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX (0x16CB_0000)
        // plus WS_THICKFRAME (0x0004_0000).
        let tao_style: isize = 0x16CF_0000;
        let stripped = strip_frameless_style_bits(tao_style);
        assert_eq!(stripped & FRAMELESS_STRIP_STYLE, 0);
        assert_eq!(stripped, 0x1600_0000);

        // WS_EX_TOPMOST (0x8) | WS_EX_ACCEPTFILES (0x10) | WS_EX_WINDOWEDGE (0x100) | WS_EX_DLGMODALFRAME (0x1)
        let tao_ex_style: isize = 0x0000_0119;
        let stripped_ex = strip_frameless_exstyle_bits(tao_ex_style);
        assert_eq!(stripped_ex & FRAMELESS_STRIP_EXSTYLE, 0);
        assert_eq!(stripped_ex, 0x0000_0018);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_frameless_subclass_blocks_caption_style_restoration_and_nc_activation_paint() {
        use std::ffi::c_void;

        type Hwnd = *mut c_void;
        type Hrgn = *mut c_void;

        #[link(name = "user32")]
        unsafe extern "system" {
            fn CreateWindowExW(
                ex_style: u32,
                class_name: *const u16,
                window_name: *const u16,
                style: u32,
                x: i32,
                y: i32,
                width: i32,
                height: i32,
                parent: Hwnd,
                menu: Hwnd,
                instance: Hwnd,
                param: *mut c_void,
            ) -> Hwnd;
            fn DestroyWindow(hwnd: Hwnd) -> i32;
            fn GetWindowLongPtrW(hwnd: Hwnd, index: i32) -> isize;
            fn SetWindowLongPtrW(hwnd: Hwnd, index: i32, value: isize) -> isize;
            fn SetWindowRgn(hwnd: Hwnd, region: Hrgn, redraw: i32) -> i32;
            fn SendMessageW(hwnd: Hwnd, msg: u32, wparam: usize, lparam: isize) -> isize;
        }

        #[link(name = "gdi32")]
        unsafe extern "system" {
            fn CreateRectRgn(left: i32, top: i32, right: i32, bottom: i32) -> Hrgn;
            fn DeleteObject(object: Hrgn) -> i32;
        }

        const GWL_STYLE: i32 = -16;
        const GWL_EXSTYLE: i32 = -20;
        const WM_NCPAINT: u32 = 0x0085;
        const WM_NCACTIVATE: u32 = 0x0086;

        let class_name: Vec<u16> = "STATIC\0".encode_utf16().collect();
        let title: Vec<u16> = "Flank Dock Test\0".encode_utf16().collect();
        unsafe {
            let hwnd = CreateWindowExW(
                0x0000_0100, // WS_EX_WINDOWEDGE
                class_name.as_ptr(),
                title.as_ptr(),
                0x06CB_0000, // WS_CLIPSIBLINGS | WS_CLIPCHILDREN | WS_CAPTION | WS_SYSMENU | MIN/MAX
                -32000,
                -32000,
                104,
                442,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            );
            assert!(!hwnd.is_null(), "CreateWindowExW failed");
            assert!(hwnd_owned_by_current_thread(hwnd));

            // Guardrail regression check: Win32 `SetWindowSubclass` rejects
            // cross-thread calls (which is why async commands must marshal
            // `install_frameless_dock_window` onto the HWND's GUI thread).
            let raw_hwnd = hwnd as usize;
            let cross_thread_result = std::thread::spawn(move || {
                let ptr = raw_hwnd as *mut std::ffi::c_void;
                (hwnd_owned_by_current_thread(ptr), install_frameless_hwnd(ptr).is_err())
            })
            .join()
            .expect("cross-thread probe panicked");
            assert_eq!(cross_thread_result, (false, true));

            install_frameless_hwnd(hwnd).expect("install_frameless_hwnd should succeed");
            enforce_frameless_hwnd(hwnd);

            // Simulate tao's WindowState::apply_diff re-applying WS_CAPTION/WS_EX_WINDOWEDGE
            // during show()/hide(). WM_STYLECHANGING must strip them before commit.
            SetWindowLongPtrW(hwnd, GWL_STYLE, 0x06CB_0000);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, 0x0000_0100);

            let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            assert_eq!(style & FRAMELESS_STRIP_STYLE, 0, "style leaked caption bits: 0x{style:x}");
            assert_eq!(ex_style & FRAMELESS_STRIP_EXSTYLE, 0, "ex_style leaked edge bits: 0x{ex_style:x}");
            assert_ne!(style & FRAMELESS_POPUP_STYLE, 0, "frameless window lost WS_POPUP");

            // Apply a window region and exercise activation/deactivation + WM_NCPAINT.
            let rgn = CreateRectRgn(0, 0, 104, 442);
            assert!(!rgn.is_null());
            if SetWindowRgn(hwnd, rgn, 1) == 0 {
                DeleteObject(rgn);
                panic!("SetWindowRgn failed");
            }
            assert_eq!(SendMessageW(hwnd, WM_NCPAINT, 1, 0), 0);
            assert_ne!(SendMessageW(hwnd, WM_NCACTIVATE, 1, 0), 0);
            assert_ne!(SendMessageW(hwnd, WM_NCACTIVATE, 0, 0), 0);

            DestroyWindow(hwnd);
        }
    }

    #[test]
    fn rejects_invalid_general_preferences() {
        for patch in [json!({"language":"ja-JP"}), json!({"theme":"neon"}), json!({"closeBehavior":"destroy"}), json!({"unknown":true}), json!({"launchAtLogin":"yes"})] {
            assert!(merge_settings(&AppSettings::default(), None, Some(patch)).is_err());
        }
    }

    #[test]
    fn pinned_window_labels_sanitize_note_ids_deterministically() {
        assert_eq!(pinned_window_label("abc-123_XYZ"), "pinned-abc-123_XYZ");
        assert_eq!(pinned_window_label("note/with:chars?"), "pinned-note_with_chars_");
        assert_eq!(pinned_window_label(""), "pinned-note");
    }

    #[test]
    fn pinned_note_bounds_preserve_card_origin_scale_and_cascade_multiple_notes() {
        let monitor = RectF64 { x: 0.0, y: 0.0, width: 2560.0, height: 1600.0 };
        // Right-docked panel at 150% DPI: panel origin (1756, 260), card offset (52, 115), size 380x490.
        let first = pinned_note_bounds(monitor, 1.5, true, 1756.0, 260.0, 52.0, 115.0, 380.0, 490.0, "right", &[]);
        assert_eq!(first, RectF64 { x: 1834.0, y: 433.0, width: 570.0, height: 735.0 });

        // Pinning a second note from the same Dock card slot cascades inward (-24*1.5, +24*1.5).
        let second = pinned_note_bounds(monitor, 1.5, true, 1756.0, 260.0, 52.0, 115.0, 380.0, 490.0, "right", &[first]);
        assert_eq!(second, RectF64 { x: 1798.0, y: 469.0, width: 570.0, height: 735.0 });

        // Pinning a third cascades again cleanly without colliding with either prior note.
        let third = pinned_note_bounds(monitor, 1.5, true, 1756.0, 260.0, 52.0, 115.0, 380.0, 490.0, "right", &[first, second]);
        assert_eq!(third, RectF64 { x: 1762.0, y: 505.0, width: 570.0, height: 735.0 });
    }

    #[test]
    fn resized_pinned_note_clamps_inside_monitor_when_switching_preview_to_edit() {
        let monitor = RectF64 { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 };
        let near_bottom = RectF64 { x: 600.0, y: 570.0, width: 380.0, height: 490.0 };
        let edited = resized_pinned_note_bounds(monitor, 1.0, true, near_bottom, 380.0, 560.0);
        assert_eq!(edited, RectF64 { x: 600.0, y: 520.0, width: 380.0, height: 560.0 });
    }
}
