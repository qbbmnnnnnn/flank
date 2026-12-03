# 项目协作规范

- 前端与 Node.js 项目统一使用 npm；不要使用 pnpm、Yarn 或 Bun 安装依赖或运行脚本。
- 仅维护并提交 `package-lock.json`，不创建其他包管理器的锁文件或工作区配置。
- 安装已有锁定依赖：`npm ci --include=dev`；增删依赖：`npm install` / `npm uninstall`。
- 启动桌面开发：`npm run tauri:dev`；启动前端：`npm run dev`。
- 验证：`npm run build`、`npm test`；Tauri CLI 检查：`npm run tauri -- --version`。
- 使用项目本地 CLI，不以全局安装 Tauri/Vite 来绕过依赖安装问题。
- Playwright MCP 固定使用已缓存的 Playwright 1.57.0 / Chromium build v1200；浏览器目录为 `%LOCALAPPDATA%\ms-playwright\chromium-1200` 和 `%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-1200`。使用 Playwright 前直接复用该版本，不要重复执行 `playwright install`。如果工具请求其他 browser build，先报告版本不匹配，不要自动下载或切换版本。

## Gatekeeper Protocol

- Before implementation or status reporting, compare `.devflow/STATE.md` with `git status -sb` and commits since `baseline`.
- Keep verified feature status in `docs/PROGRESS.md`, active work in `.devflow/STATE.md`, deferred items in `.devflow/BACKLOG.md`, decisions in `.devflow/LOG.md`, and multi-device/harness subagent profiles in `.devflow/harnesses.json`.
- Architecture and source paths: `docs/specs.md`. Product reference: `docs/Flank-Desktop-PRD-Final.md`. Confirm storage migrations and structural UI redesigns before implementation.

## Lead-Orchestrator & Harness-Adaptive Subagent Protocol

1. **Main Agent Owns Architecture & Final Sign-Off (IQ Floor & Single-Writer Ledger)**:
   - **Main Agent only**: User requirement/PRD alignment, stack & schema decisions, ambiguous root-cause diagnosis, surgical briefs (objective, target files, function contracts, invariants, relevant `Pitfalls & Guardrails`, verification commands), line-by-line `git diff` review, and **all** edits to `docs/PROGRESS.md`, `AGENTS.md`, and `.devflow/{STATE.md, BACKLOG.md, LOG.md}`.
2. **Persistent Multi-Device & Multi-Harness Dispatch Registry (`.devflow/harnesses.json`)**:
   - Resolve active environment key `<hostname>:<os>:<harness>` (lowercase hostname + `win32|darwin|linux` + active harness ID such as `antigravity`, `claude-code`, `codex`, `cursor`, `windsurf`, `pi`).
   - **Reuse First, Probe & Verify Models**: When `profiles["<hostname>:<os>:<harness>"]` already exists in `.devflow/harnesses.json` and its mapped tools & verified per-role `model` values match current session declarations, reuse its `roleDispatch` directly. When missing on a new device/harness (or when a role's `model` is unverified/edited), check the subagent tool's valid `Model` schema enum, run a 1-turn read-only verification ping before setting `modelVerified: true`, and **upsert ONLY `profiles["<hostname>:<os>:<harness>"]`** — never overwrite or delete other devices/harnesses' entries. If a harness exposes no subagent tools (`nativeSubagents: false`), record `in-process-sequential` and execute layered narrow reads, sequential single-slice edits, and `$TEMP`-filtered test logs in Main Agent.
   - **Abstract Single-Layer Roles** (never spawn nested sub-subagents; handle trivial 1–2 file lookups/edits directly in Main Agent):
     - `scout`: read-only repo exploration, audit, and call-graph search (zero repo writes).
     - `verify`: CLI test, build, and smoke execution & log triage (zero repo source writes; temp outputs to `$TEMP`).
     - `worker`: bounded code/test slice or UI restyle with an explicit file write allowlist.
     - `browser`: live WebView / browser UI walkthrough, responsive/motion check, or reference URL probe.
3. **Mandatory Post-Worker Audit**:
   - After every delegated `worker` run, inspect `git status -sb` and `git diff` against the permitted file allowlist and surgical brief, and verify test counts before updating `.devflow/STATE.md` or `docs/PROGRESS.md`.

## Pitfalls & Guardrails

- [Dock] Keep the new-note title focusable during entrance animations: animating `visibility` on its ancestor can drop keyboard focus. Verify the focused edit control as well as the foreground window.
- [Windows hit regions] Never chase a GSAP tween's bounds with per-frame `set_*_hit_region` IPC: the round trip lags the card and the region sticks mid-flight (note switch lost its entrance). Widen to the full window (scaled by `devicePixelRatio`, and keeping `top >= 32 * scale` on `dock-panel` so Win32 `WM_NCACTIVATE` / `WM_NCPAINT` never flashes a native caption bar) via `hitRegion.hold()` / `hitRegion.run()` and tighten after. On the rail (`hitRegion.ts`), include `1.14x` outer-origin scale + magnetic neighbour reach, check `event.target` (never `.closest()`) in capture-phase `pointerleave`, and hold retracting cards for `380ms` so the `340ms` `quickTo` tween is never clipped. Frame-sample `GetRgnBox` in the CDP smoke instance to verify.
- [Windows frameless HWNDs] Never rely on `DWMWA_BORDER_COLOR = NONE` alone on a `SetWindowRgn` window (`dock` or `dock-panel`): `SetWindowRgn` disables DWM non-client composition and `tao` restores `WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX` + `WS_EX_WINDOWEDGE` inside `show()`/`hide()`, causing `DefWindowProcW` on `WM_NCACTIVATE` to paint permanent classic `[□][✕]` GDI residue behind translucent controls. Always keep `install_frameless_dock_window` (`SetWindowSubclass` stripping styles in `WM_STYLECHANGING`, swallowing `WM_NCPAINT`/`WM_NCUAHDRAW*`, and forwarding `WM_NCACTIVATE` with `lParam = -1` so `tao` focus callbacks stay intact) installed on both `dock` and `dock-panel` at startup.
- [Shortcuts] All global hotkey registration lives in `src-tauri/src/shortcuts.rs`; `save_settings` touches the OS only when `newNoteShortcut` changed and maps a refusal to `shortcut_conflict`, keeping the old combo. Never register hotkeys elsewhere.
- [tauri dev] `npm run tauri:dev` rebuilds on every `src-tauri/` change and locks `target/debug/flank.exe`. Run a second smoke instance from its own `CARGO_TARGET_DIR` with a `TAURI_CONFIG` identifier override, then drive it over CDP via `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` (`scripts/smoke-dock-native.mjs` drives the Dock and frame-samples both windows). A smoke instance with a fresh database calls autostart `disable()` at startup: make sure the user's `HKCU\...\Run` entry is absent first, or it gets removed.
- [dev server] Tool edits do not always reach Vite's watcher on Windows: the dev server keeps serving a stale module while `vite build` reads the new one. After editing a shared contract such as `bridge.ts`, fetch `http://localhost:1420/src/<path>` (or touch the file's mtime) and confirm before trusting anything that loads from the dev server — a missing `DOCK_BRIDGE` member made `listen()` throw inside `DockView.onMounted` and silently dropped the later listeners.
- [Dock motion] Panel open/close handlers check a per-request sequence after every `await`; every GSAP motion goes through `runMotion()` because a killed Tween never settles its own promise. Never `kill()` a panel tween directly, and clear `visibility` at the start of an entrance (an exit leaves `autoAlpha: 0` behind).
- [Multi-monitor & mixed DPI] Never split Dock resize and edge-snap into separate `setSize` + `setPosition` IPC calls or pass physical pixels to `monitorFromPoint`: expanding on a left monitor's right edge grows across the seam into the right monitor and fires `WM_DPICHANGED`, while on macOS `monitorFromPoint` expects logical points, `PhysicalPosition` divides by the old monitor's `scale_factor`, and `tao::drag_window` misses async IPC wakeups (`0x15` vs `NSEventTypeApplicationDefined = 15`). Route Dock/panel placement and drag through `system.rs` (`resize_and_snap_dock`, `collapse_dock_window`, `snap_collapsed_dock`, `start_dock_drag`) so Windows applies `SetWindowPos` + `ICoreWebView2Controller3::SetRasterizationScale` atomically and macOS uses `LogicalPosition` + cached `LeftMouseDown` in `macos_dock.rs`.
- [Windows] Run native checks from an x64 VS developer environment with a Windows SDK (`windows.h`, UCRT headers, `rc.exe`); locating `cl.exe` alone is insufficient.
- [Tests] Baseline at `97760a7`: Playwright default discovery collects Vitest files; `playwright.config.ts` now scopes it to `tests/*.e2e.ts`. The SettingsView logo collection failure is fixed by `test.alias` in `vite.config.ts` (Node's loader rejects root-relative public URLs on Windows); add new public assets to that alias if a suite fails the same way. Browser runs need a cached Chromium revision: `node scripts/test-browser.mjs` reuses one (e.g. the Playwright MCP's 1.57 / v1200 via `FLANK_PLAYWRIGHT_ROOT`) and reports a mismatch instead of downloading.
- [Storage] Verify encryption claims against the write/read paths: the existing `body_ciphertext` column holds raw UTF-8 in 0.1.6.
