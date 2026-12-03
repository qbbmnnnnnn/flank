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
- Keep verified feature status in `PROGRESS.md`, active work in `.devflow/STATE.md`, deferred items in `.devflow/BACKLOG.md`, and decisions in `.devflow/LOG.md`.
- Architecture and source paths: `docs/specs.md`. Product reference: `docs/Flank-Desktop-PRD-Final.md`. Confirm storage migrations and structural UI redesigns before implementation.

## Lead-Orchestrator & Pi Worker Protocol (IQ Floor + Token Economy)

1. **Main Agent Owns Architecture & Final Sign-Off (IQ Floor)**:
   - **Main Agent only**: User requirement/PRD alignment, stack & schema decisions, root-cause diagnosis, surgical implementation specs (target files, function contracts, invariants, relevant `Pitfalls & Guardrails`), line-by-line `git diff` review, and **all** edits to `PROGRESS.md`, `AGENTS.md`, and `.devflow/{STATE,BACKLOG,LOG}.md`.
2. **Single-Layer Pi Worker Delegation (Zero Gemini Subagent Spend · Unified `high` Thinking)**:
   - Never invoke custom host subagents for repo audit, coding, or CLI verification (reserve host built-in `browser` subagent strictly for interactive WebView/UI pages).
   - Offload token-heavy exploration, slice coding, and compile/test-fix loops to headless single-layer `pi` via `node .agents/skills/project-control/scripts/pi-delegate.mjs` (locks `.pi/settings.json` to `CPA/deepseek-flash`, `CPA/qwen4-max`, `CPA/kimi-k3.1-pro` all at `--thinking high`, strips `subagent*` tools to block 3-tier nesting, and preserves `pi-mcp-adapter`, `pi-web-access`, and global/project skills):
     - **Read-only recon / audit (`scout`)**: `node .agents/skills/project-control/scripts/pi-delegate.mjs --role scout --prompt-file <$TEMP/brief.md>` (`CPA/deepseek-flash`)
     - **Read-only test / build probe (`verify`)**: `node .agents/skills/project-control/scripts/pi-delegate.mjs --role verify --prompt-file <$TEMP/brief.md>` (`CPA/deepseek-flash`)
     - **Single-file routine edits / unit tests (`fast`)**: `node .agents/skills/project-control/scripts/pi-delegate.mjs --role fast --allow "<paths>" --prompt-file <$TEMP/brief.md>` (`CPA/deepseek-flash`)
     - **Multi-file vertical slice / MCP / standard complex code (`coder`)**: `node .agents/skills/project-control/scripts/pi-delegate.mjs --role coder --allow "<paths>" [--use-skill <name>] --prompt-file <$TEMP/brief.md>` (`CPA/qwen4-max`)
     - **Stage 2 fine visual/CSS geometry restyle / subtle async-native races / 2-strike escalation (`deep`)**: `node .agents/skills/project-control/scripts/pi-delegate.mjs --role deep --allow "<paths>" [--use-skill <name>] [--file <img/doc>] --prompt-file <$TEMP/brief.md>` (`CPA/kimi-k3.1-pro`)
3. **Mandatory Post-Worker Audit**:
   - After every `fast` / `coder` / `deep` run, confirm `[pi-delegate]` reported zero scope violations, inspect `git diff` against the surgical spec, and verify test counts before updating `.devflow/STATE.md` or `PROGRESS.md`.

## Pitfalls & Guardrails

- [Dock] Keep the new-note title focusable during entrance animations: animating `visibility` on its ancestor can drop keyboard focus. Verify the focused edit control as well as the foreground window.
- [Windows hit regions] Never chase a GSAP tween's bounds with per-frame `set_*_hit_region` IPC: the round trip lags the card and the region sticks mid-flight (note switch lost its entrance). Widen to the full window (scaled by `devicePixelRatio`, and keeping `top >= 32 * scale` on `dock-panel` so Win32 `WM_NCACTIVATE` / `WM_NCPAINT` never flashes a native caption bar) via `hitRegion.hold()` / `hitRegion.run()` and tighten after. On the rail (`hitRegion.ts`), include `1.14x` outer-origin scale + magnetic neighbour reach, check `event.target` (never `.closest()`) in capture-phase `pointerleave`, and hold retracting cards for `380ms` so the `340ms` `quickTo` tween is never clipped. Frame-sample `GetRgnBox` in the CDP smoke instance to verify.
- [Shortcuts] All global hotkey registration lives in `src-tauri/src/shortcuts.rs`; `save_settings` touches the OS only when `newNoteShortcut` changed and maps a refusal to `shortcut_conflict`, keeping the old combo. Never register hotkeys elsewhere.
- [tauri dev] `npm run tauri:dev` rebuilds on every `src-tauri/` change and locks `target/debug/flank.exe`. Run a second smoke instance from its own `CARGO_TARGET_DIR` with a `TAURI_CONFIG` identifier override, then drive it over CDP via `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>` (`scripts/smoke-dock-native.mjs` drives the Dock and frame-samples both windows). A smoke instance with a fresh database calls autostart `disable()` at startup: make sure the user's `HKCU\...\Run` entry is absent first, or it gets removed.
- [dev server] Tool edits do not always reach Vite's watcher on Windows: the dev server keeps serving a stale module while `vite build` reads the new one. After editing a shared contract such as `bridge.ts`, fetch `http://localhost:1420/src/<path>` (or touch the file's mtime) and confirm before trusting anything that loads from the dev server — a missing `DOCK_BRIDGE` member made `listen()` throw inside `DockView.onMounted` and silently dropped the later listeners.
- [Dock motion] Panel open/close handlers check a per-request sequence after every `await`; every GSAP motion goes through `runMotion()` because a killed Tween never settles its own promise. Never `kill()` a panel tween directly, and clear `visibility` at the start of an entrance (an exit leaves `autoAlpha: 0` behind).
- [Multi-monitor & mixed DPI] Never split Dock resize and edge-snap into separate `setSize` + `setPosition` IPC calls or pass physical pixels to `monitorFromPoint`: expanding on a left monitor's right edge grows across the seam into the right monitor and fires `WM_DPICHANGED`, while on macOS `monitorFromPoint` expects logical points, `PhysicalPosition` divides by the old monitor's `scale_factor`, and `tao::drag_window` misses async IPC wakeups (`0x15` vs `NSEventTypeApplicationDefined = 15`). Route Dock/panel placement and drag through `system.rs` (`resize_and_snap_dock`, `collapse_dock_window`, `snap_collapsed_dock`, `start_dock_drag`) so Windows applies `SetWindowPos` + `ICoreWebView2Controller3::SetRasterizationScale` atomically and macOS uses `LogicalPosition` + cached `LeftMouseDown` in `macos_dock.rs`.
- [Windows] Run native checks from an x64 VS developer environment with a Windows SDK (`windows.h`, UCRT headers, `rc.exe`); locating `cl.exe` alone is insufficient.
- [Tests] Baseline at `97760a7`: Playwright default discovery collects Vitest files; `playwright.config.ts` now scopes it to `tests/*.e2e.ts`. The SettingsView logo collection failure is fixed by `test.alias` in `vite.config.ts` (Node's loader rejects root-relative public URLs on Windows); add new public assets to that alias if a suite fails the same way. Browser runs need a cached Chromium revision: `node scripts/test-browser.mjs` reuses one (e.g. the Playwright MCP's 1.57 / v1200 via `FLANK_PLAYWRIGHT_ROOT`) and reports a mismatch instead of downloading.
- [Storage] Verify encryption claims against the write/read paths: the existing `body_ciphertext` column holds raw UTF-8 in 0.1.6.
