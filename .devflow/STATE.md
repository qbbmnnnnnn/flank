# Active state
- iteration: Patch-multi-monitor-dock
- baseline: 3de0903
- branch: master; `3de0903+dirty` — `3de0903` committed the multi-monitor drag, mixed-DPI scaling, and right-edge collapse/expand patch; working tree replaces `.agents/agents/*` custom host subagents with portable `project-control/scripts/pi-delegate.mjs`, `assets/templates/pi-settings.json`, `.pi/settings.json`, and updated `AGENTS.md` generation templates.
- track: targeted maintenance requested; no storage or structural UI changes
- phase: multi-monitor Dock drag (Windows + macOS), mixed-DPI WebView2 `RasterizationScale` + hit-region sync, and left-monitor right-edge collapse/expand verified via unit, race, and browser suites (22 Rust + 149 Vitest + 6/6 browser scenarios pass; `npm run build` green)
- evidence: `PROGRESS.md`; follow-ups in `.devflow/BACKLOG.md`
- Multi-monitor & mixed-DPI Dock patch:
  1. Unified `resize_and_snap_dock`, `collapse_dock_window`, `snap_collapsed_dock`, `start_dock_drag`, and `show_dock_panel` in `src-tauri/src/commands/system.rs` using overlap-area monitor resolution in unified coordinates (physical on Windows, logical on macOS).
  2. Windows: atomic `SetWindowPos(x, y, w, h)` eliminates transient cross-seam expansion when collapsing/expanding on a left monitor's right edge (which previously fired `WM_DPICHANGED` and snapped the Dock onto the right monitor's right edge); `ICoreWebView2Controller3::SetRasterizationScale` + `SetBounds` and `watchDevicePixelRatio` in `hitRegion.ts` / `panelHitRegion.ts` keep fonts, CSS metrics (`screenHeight` / `compact`), and `HRGN` scaled immediately across low-DPI <-> high-DPI monitors without toggling `dockSize` in Settings.
  3. macOS: `macos_dock.rs` caches the genuine `LeftMouseDown` `NSEvent` before async WebKit IPC (fixing `tao::drag_window` `0x15` vs `ApplicationDefined = 15` failure) and places both `dock` and `dock-panel` with `LogicalSize` + `LogicalPosition` across Retina/non-Retina displays.
- next: verify live dual-monitor drag & collapse/expand on the user's Windows setup (restarting `tauri:dev` if an older binary was running) and macOS hardware; resolve note encryption wording vs raw UTF-8 storage.
