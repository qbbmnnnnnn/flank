# Flank Desktop — implementation map

- Product references: `docs/Flank-Desktop-PRD-Final.md`, `docs/Flank-Technical-Architecture.md`. Validate claims against the running version.
- UI boot: `src/main.ts` loads settings and appearance before mounting Vue + Pinia. `src/app/router/index.ts` maps hash routes `/`, `/dock`, `/dock-panel` to library and Dock views. Settings opens within the library.
- Native boot: `src-tauri/src/main.rs` → `lib.rs` → `app.rs`; configured windows and build hooks in `src-tauri/tauri.conf.json`.
- IPC: `src/contracts/` types → `src/services/` → `src-tauri/src/commands/`. `noteService` emits `notes:changed` after successful mutations.
- Windows Dock: `src/features/dock/hitRegion.ts` sends clipped tab bounds and circular controls in physical window coordinates to `set_dock_hit_region` (`commands/dock_region.rs`). The `dock-panel` paper does the same through `panelHitRegion.ts` → `set_dock_panel_hit_region`; on Windows `settle_dock_panel` / `prepare_dock_panel_animation` are no-ops so the fixed strip in `set_panel_dock_passthrough` never overrides the measured region.
- Persistence: SQLx / SQLite via `src-tauri/src/infrastructure/sqlite/mod.rs`; migrations in `src-tauri/migrations/`. Notes carry revision, sort key and archive/delete timestamps; attachments have content hashes and note links.
- At `97760a7`, `create_note` and `update_note` bind `input.body.as_bytes()`; reads decode UTF-8. The `body_ciphertext` name does not establish encryption.
- Styles: `src/styles/{main,library,appearance}.css` plus Vue component styles; shared CSS variables coexist with literal layout values.
- Global shortcuts: `src-tauri/src/shortcuts.rs` owns registration, canonical accelerators and tray display. `AppSettings.new_note_shortcut` (`""` = platform default, Windows `Ctrl+Alt+N` / macOS `Option+Cmd+N`) is stored in the `app` settings JSON. `save_settings` registers a changed accelerator before persisting; refusals return `shortcut_conflict`. Status commands: `new_note_shortcut_registered`, `register_new_note_shortcut`. Recorder and conflict rules: `src/features/settings/shortcutRecorder.ts`; UI in the General page of `SettingsView.vue`.
- Tests: Vitest (`src/**/*.test.ts`); Playwright sources (`tests/*.e2e.ts`); Rust (`cargo test --manifest-path src-tauri/Cargo.toml`). Current execution status: `PROGRESS.md`.
