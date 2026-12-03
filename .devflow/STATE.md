# Active state
- iteration: Feature-dock-pinned-notes
- baseline: c2cf467
- branch: master; `c2cf467+dirty` — adds multi-note desktop pinning (`pinned-*` frameless always-on-top native windows, header drag, persistent Dock tab hover-active state, unpin exit motion, and Dock collapse/expand sync).
- track: user-confirmed vertical feature slice; session-only pinned state (no DB migration)
- phase: verified via 156/156 Vitest tests (16 files, including `dockPinned.test.ts` and pinned hit-region coverage), 27/27 Rust unit tests (0 warnings), `npm run build` (`vue-tsc` + Vite), 12/12 live Windows multi-pin CDP smoke checks, and 13/13 live Windows Dock regression CDP smoke checks (72 frames, 0 captioned frames, IPC p95 3.8ms)
- evidence: `docs/PROGRESS.md`, `docs/specs.md`, `.devflow/LOG.md`; follow-ups in `.devflow/BACKLOG.md`
- Pinned notes slice:
  1. `src-tauri/src/commands/system.rs`, `src-tauri/src/app.rs`, `src-tauri/capabilities/default.json`: added async `open_pinned_note_window` / `close_pinned_note_window`, `show_pinned_note_window`, `focus_pinned_note_window`, `hide_all_pinned_note_windows`, `show_pinned_note_windows`, `resize_pinned_note_window`, and `start_pinned_note_drag`; installs `install_frameless_dock_window` on every `pinned-*` HWND, cascades overlapping pinned cards, and syncs tray/settings Dock hide/show.
  2. `src/features/dock/DockPanelView.vue`, `src/app/router/index.ts`, `src/features/dock/bridge.ts`, `src/services/messages.ts`: added pin toggle button in both preview (left of edit) and edit headers, `/dock-pinned` route reusing `DockPanelView`, header drag (`start_pinned_note_drag`), mode-change window resize, unpin exit motion (`playPinnedExit`), and window-scoped `listenOnWebview` (`{ target: label }`).
  3. `src/features/dock/DockView.vue`, `src/features/dock/hitRegion.ts`: tracks multiple `pinnedNoteIds`, keeps all pinned Dock tabs in persistent hover-triggered extended state & expanded Windows hit region (`.pinned`), focuses pinned window on 1st Dock tab click & toggles preview/edit on 2nd click, hides/restores all pinned windows on Dock collapse/expand (and cleans up deleted/archived pinned notes).
- next: restart any running `flank.exe` / `npm run tauri:dev` to load the rebuilt binary and experience multi-pin live; resolve note encryption wording vs raw UTF-8 storage when ready.
