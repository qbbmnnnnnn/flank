use std::{path::PathBuf, sync::RwLock};

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Emitter, Manager,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_updater::UpdaterExt;

use crate::{infrastructure::sqlite::{Database, DatabaseError}, shortcuts};

#[derive(Clone, Debug, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomColor {
    pub id: String,
    pub name: String,
    pub value: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub language: String,
    pub theme: String,
    pub launch_at_login: bool,
    pub close_behavior: String,
    pub dock_enabled: bool,
    pub dock_visible_count: u8,
    pub dock_side: String,
    pub vertical_position: u8,
    pub dock_size: String,
    pub hover_animation: bool,
    pub action_delay: f32,
    pub fullscreen_behavior: String,
    pub display_preference: String,
    pub font: String,
    pub font_size: u8,
    pub text_direction: String,
    pub markdown: bool,
    pub default_color: String,
    /// User colors added to the new-note color pool; the six built-in colors live in the UI.
    pub custom_colors: Vec<CustomColor>,
    pub automatic_updates: bool,
    /// Global accelerator for "new note" in `Mod+Key` form; empty means the platform default.
    pub new_note_shortcut: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: "zh-CN".into(),
            theme: "system".into(),
            launch_at_login: false,
            close_behavior: "background".into(),
            dock_enabled: true,
            dock_visible_count: 5,
            dock_side: "right".into(),
            vertical_position: 50,
            dock_size: "medium".into(),
            hover_animation: true,
            action_delay: 1.0,
            fullscreen_behavior: "hide".into(),
            display_preference: "cursor".into(),
            font: "system".into(),
            font_size: 16,
            text_direction: "automatic".into(),
            markdown: true,
            default_color: "random".into(),
            custom_colors: Vec::new(),
            automatic_updates: true,
            new_note_shortcut: String::new(),
        }
    }
}

pub struct AppState {
    pub database: Database,
    pub app_data_dir: PathBuf,
    pub settings: RwLock<AppSettings>,
    pub settings_save_lock: tauri::async_runtime::Mutex<()>,
}

fn show_main(app: &tauri::AppHandle, route: Option<&str>) {
    if let Some(route) = route {
        let _ = app.emit_to("main", "main:navigate", route);
    }
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
    }
}

fn toggle_dock(app: &tauri::AppHandle) {
    if let Some(dock) = app.get_webview_window("dock") {
        if dock.is_visible().unwrap_or(false) {
            let _ = app.emit_to("dock", "dock:hidden", ());
            let _ = dock.hide();
            if let Some(panel) = app.get_webview_window("dock-panel") {
                let _ = panel.hide();
            }
            let _ = crate::commands::system::hide_all_pinned_note_windows_impl(app);
        } else {
            let _ = dock.show();
            let _ = app.emit_to("dock", "dock:shown", ());
        }
    }
}

pub fn request_new_note(app: &tauri::AppHandle) {
    if let Err(error) = app.emit_to("dock", "dock:create-note", ()) {
        eprintln!("Flank: could not open new note: {error}");
    }
}

fn create_note_from_status_entry(app: &tauri::AppHandle) {
    if let Some(dock) = app.get_webview_window("dock") {
        let _ = dock.show();
        request_new_note(app);
    }
}

fn status_menu(app: &tauri::AppHandle, settings: &AppSettings) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    let language = settings.language.as_str();
    let labels = match language {
        "en-US" => ["Open main window", "Show / hide Dock", "New note", "Check for updates", "Quit FLANK"],
        _ => ["打开主窗口", "显示 / 隐藏便签栏", "新建便签", "检查更新", "退出 FLANK"],
    };
    let open = MenuItemBuilder::with_id("open-main", labels[0]).build(app)?;
    let dock = MenuItemBuilder::with_id("toggle-dock", labels[1]).build(app)?;
    // The menu stays the fallback when the OS refused the configured combo.
    let accelerator = shortcuts::resolve(&settings.new_note_shortcut);
    let shortcut_hint = if shortcuts::is_registered(app, &accelerator) {
        shortcuts::display(&accelerator)
    } else if language == "en-US" {
        "shortcut unavailable".to_string()
    } else {
        "快捷键不可用".to_string()
    };
    let new_note = MenuItemBuilder::with_id("new-note", format!("{} ({shortcut_hint})", labels[2])).build(app)?;
    let check_updates = MenuItemBuilder::with_id("check-updates", labels[3]).build(app)?;
    let quit = MenuItemBuilder::with_id("quit", labels[4]).build(app)?;
    MenuBuilder::new(app).items(&[&open, &dock, &new_note, &check_updates, &quit]).build()
}

/// Rebuild the tray menu after the language or the new-note shortcut changed.
pub fn update_status_menu(app: &tauri::AppHandle, settings: &AppSettings) {
    if let (Some(tray), Ok(menu)) = (app.tray_by_id("flank-status"), status_menu(app, settings)) {
        let _ = tray.set_menu(Some(menu));
    }
}

fn install_status_entry(app: &mut tauri::App) -> tauri::Result<()> {
    let settings = app.state::<AppState>().settings.read().expect("settings lock poisoned").clone();
    let menu = status_menu(app.handle(), &settings)?;

    let mut tray = TrayIconBuilder::with_id("flank-status")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("Flank")
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle(), Some("/"));
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open-main" => show_main(app, Some("/")),
            "toggle-dock" => toggle_dock(app),
            "new-note" => create_note_from_status_entry(app),
            "check-updates" => {
                show_main(app, Some("/"));
                let _ = app.emit_to("main", "update:check-requested", ());
            }
            "quit" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon().cloned() {
        tray = tray.icon(icon);
    }
    tray.build(app)?;
    Ok(())
}

/// Persisted timestamp (ms) of the last automatic update check.
const UPDATE_STATE_KEY: &str = "update-state";
/// Delay the first background check so it does not compete with startup work.
const UPDATE_FIRST_CHECK_DELAY: std::time::Duration = std::time::Duration::from_secs(30);
/// The background task wakes up this often, and the timestamp decides whether it acts.
const UPDATE_TICK_INTERVAL: std::time::Duration = std::time::Duration::from_secs(6 * 60 * 60);
/// Minimum gap between two real checks, matching the "checked daily" promise in Settings.
const UPDATE_CHECK_INTERVAL_MS: i64 = 24 * 60 * 60 * 1000;

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

async fn last_update_check_ms(database: &Database) -> i64 {
    database
        .setting(UPDATE_STATE_KEY)
        .await
        .ok()
        .flatten()
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or(0)
}

/// Background updater: notifies the main window when a newer release exists.
/// It never downloads or installs on its own, so a check can never interrupt typing.
fn spawn_update_checker(app: &tauri::AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(UPDATE_FIRST_CHECK_DELAY).await;
        let mut ticker = tokio::time::interval(UPDATE_TICK_INTERVAL);
        loop {
            ticker.tick().await;
            check_for_updates(&app).await;
        }
    });
}

async fn check_for_updates(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<AppState>() else { return };
    let enabled = state
        .settings
        .read()
        .map(|settings| settings.automatic_updates)
        .unwrap_or(false);
    if !enabled {
        return;
    }
    if now_ms() - last_update_check_ms(&state.database).await < UPDATE_CHECK_INTERVAL_MS {
        return;
    }
    // Record the attempt first: a failing endpoint must not be retried on every tick.
    let checked_at = now_ms().to_string();
    let _ = state.database.save_setting(UPDATE_STATE_KEY, &checked_at).await;

    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(error) => {
            eprintln!("Flank: updater unavailable: {error}");
            return;
        }
    };
    match updater.check().await {
        Ok(Some(update)) => {
            let _ = app.emit_to("main", "update:available", update.version.clone());
        }
        Ok(None) => {}
        Err(error) => eprintln!("Flank: update check failed: {error}"),
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--background"]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            // Flank is a menu-bar utility on macOS: keep it out of the system Dock
            // while retaining the status item and allowing its windows to open.
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let app_data_dir = app.path().app_data_dir()?;
            let database = tauri::async_runtime::block_on(Database::open(&app_data_dir))
                .map_err(|error: DatabaseError| Box::<dyn std::error::Error>::from(error))?;
            let mut settings = tauri::async_runtime::block_on(database.setting("app"))?
                .and_then(|value| serde_json::from_str::<AppSettings>(&value).ok())
                .unwrap_or_default();
            if !["zh-CN", "en-US"].contains(&settings.language.as_str()) { settings.language = "zh-CN".into(); }
            if !["system", "light", "dark"].contains(&settings.theme.as_str()) { settings.theme = "system".into(); }
            if !["background", "quit"].contains(&settings.close_behavior.as_str()) { settings.close_behavior = "background".into(); }
            let now_ms = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as i64;
            let _ = tauri::async_runtime::block_on(database.purge_expired_deleted_notes(now_ms));

            app.manage(AppState {
                database,
                app_data_dir,
                settings: RwLock::new(settings.clone()),
                settings_save_lock: tauri::async_runtime::Mutex::new(()),
            });
            if let Err(error) = shortcuts::register_saved(app.handle(), &settings.new_note_shortcut) {
                eprintln!("Flank: new-note shortcut unavailable: {error:?}");
            }
            install_status_entry(app)?;
            // Reapply the persisted login preference, independently of opening Settings.
            let autostart = if settings.launch_at_login { app.autolaunch().enable() } else { app.autolaunch().disable() };
            if let Err(error) = autostart { eprintln!("Could not restore login startup: {error}"); }

            // Keep the compact Dock flush with the primary screen edge on first launch.
            if let Some(dock) = app.get_webview_window("dock") {
                #[cfg(target_os = "macos")]
                crate::macos_dock::install(&dock)?;
                crate::commands::system::install_frameless_dock_window(&dock)
                    .map_err(std::io::Error::other)?;
                crate::commands::system::place_initial_dock(
                    &dock,
                    &settings.dock_side,
                    104.0,
                    720.0,
                )
                .map_err(std::io::Error::other)?;
                if settings.dock_enabled {
                    dock.show()?;
                }
            }

            if let Some(panel) = app.get_webview_window("dock-panel") {
                crate::commands::system::install_frameless_dock_window(&panel)
                    .map_err(std::io::Error::other)?;
            }

            if std::env::args().any(|argument| argument == "--background") {
                if let Some(main) = app.get_webview_window("main") {
                    main.hide()?;
                }
            }

            if let Some(main) = app.get_webview_window("main") {
                let app_handle = app.handle().clone();
                main.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        // The frontend drains its settings queue before invoking close_main_window.
                        // This also covers Alt+F4, not just the custom titlebar close button.
                        api.prevent_close();
                        let _ = app_handle.emit_to("main", "main:close-requested", ());
                    }
                });
            }

            spawn_update_checker(app.handle());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            crate::commands::assets::import_image,
            crate::commands::assets::open_external_url,
            crate::commands::assets::resolve_asset_path,
            crate::commands::notes::list_notes,
            crate::commands::notes::create_note,
            crate::commands::notes::update_note,
            crate::commands::notes::reorder_notes,
            crate::commands::notes::archive_note,
            crate::commands::notes::unarchive_note,
            crate::commands::notes::delete_note,
            crate::commands::notes::restore_deleted_note,
            crate::commands::notes::permanently_delete_note,
            crate::commands::system::get_app_info,
            crate::commands::system::get_settings,
            crate::commands::system::frontend_ready,
            crate::commands::system::close_main_window,
            crate::commands::system::save_settings,
            crate::commands::system::show_main_window,
            crate::commands::system::new_note_shortcut_registered,
            crate::commands::system::register_new_note_shortcut,
            crate::commands::system::toggle_dock_window,
            crate::commands::system::resize_and_snap_dock,
            crate::commands::system::collapse_dock_window,
            crate::commands::system::snap_collapsed_dock,
            crate::commands::system::start_dock_drag,
            #[cfg(target_os = "windows")]
            crate::commands::dock_region::set_dock_hit_region,
            #[cfg(target_os = "windows")]
            crate::commands::dock_region::set_dock_panel_hit_region,
            crate::commands::system::sample_screen_luminance,
            crate::commands::system::is_primary_mouse_button_pressed,
            crate::commands::system::show_dock_panel,
            crate::commands::system::settle_dock_panel,
            crate::commands::system::prepare_dock_panel_animation,
            crate::commands::system::hide_dock_panel,
            crate::commands::system::open_pinned_note_window,
            crate::commands::system::show_pinned_note_window,
            crate::commands::system::focus_pinned_note_window,
            crate::commands::system::close_pinned_note_window,
            crate::commands::system::hide_all_pinned_note_windows,
            crate::commands::system::show_pinned_note_windows,
            crate::commands::system::resize_pinned_note_window,
            crate::commands::system::start_pinned_note_drag,
            crate::commands::system::show_main_notification
        ])
        .run(tauri::generate_context!())
        .expect("failed to run Flank");
}
