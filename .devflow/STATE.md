# Active state
- iteration: Patch-dock-caption-residue
- baseline: ff1de2d
- branch: master; `ff1de2d+dirty` — fixes Windows Dock native `[□][✕]` caption bar residue when clicking a note tab to open `dock-panel`.
- track: targeted maintenance requested; no storage or structural UI changes
- phase: Windows Dock & panel frameless subclassing (`WM_STYLECHANGING`, `WM_NCPAINT`, `WM_NCACTIVATE` `lParam = -1`, `WM_NCUAHDRAW*`) and unified `enforce_frameless_window` verified via 24 Rust unit tests (including live Win32 HWND subclass test), 149 Vitest tests, `npm run build`, and 13/13 live CDP native smoke checks at 150% DPI (72 sampled rows, 0 captioned frames)
- evidence: `docs/PROGRESS.md`; follow-ups in `.devflow/BACKLOG.md`
- Dock caption bar residue patch:
  1. `src-tauri/src/commands/system.rs` + `src-tauri/src/app.rs`: installed `comctl32::SetWindowSubclass` (`install_frameless_dock_window`) on both `dock` and `dock-panel` during `setup` before first `show()`/`SetWindowRgn`; strips `WS_BORDER | WS_DLGFRAME | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX` and `WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE` on `WM_STYLECHANGING` (blocking `tao`'s `WindowState::apply_diff` style restore during `show()`/`hide()`), drops `WM_NCPAINT` / `WM_NCUAHDRAWCAPTION` / `WM_NCUAHDRAWFRAME`, and forwards `WM_NCACTIVATE` to `DefSubclassProc` with `lParam = -1` (keeps `tao`'s `onFocusChanged` active while preventing `DefWindowProcW` from painting classic caption buttons).
  2. `src-tauri/src/commands/dock_region.rs` + `src-tauri/tauri.conf.json`: replaced `hide_window_border` on `dock` with unified `enforce_frameless_window` (and added it around `show_dock_panel` and `apply_window_rect_and_scale_windows`); set `maximizable: false` and `minimizable: false` for `dock` and `dock-panel`.
  3. `scripts/smoke-dock-native.mjs` + `scripts/native/dock-region-sampler.ps1`: asserted zero `caption === true` frames on both windows, scaled rest-panel width check to live window width (150% DPI compatible), fixed sampler heartbeat update order, and handled locked-desktop `CopyFromScreen` gracefully.
- next: restart any running `flank.exe` / `npm run tauri:dev` to load the rebuilt binary and confirm zero caption residue visually; resolve note encryption wording vs raw UTF-8 storage.
