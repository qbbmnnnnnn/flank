# Open items
- Resolve bundle encryption claim vs raw UTF-8 note bodies; decide wording or key management and compatibility for existing databases before implementation.
- Windows SDK 10.0.22621.0 available; verify saved note recovery after desktop restart.
- `npm run test:e2e` needs the project Playwright's Chromium (v1243) which is not cached; until then run the browser scenarios with `node scripts/test-browser.mjs` (or `FLANK_PLAYWRIGHT_ROOT` pointing at a cached build). Decide whether to pin `@playwright/test` to the cached revision.
- Revisit Vite's large MarkdownImage chunk and mixed Tauri core import warning only if profiling warrants it.
- Native smoke not exercised on: left-side Dock, fractional DPI (125%/150%) monitors, multi-monitor drag; `DWMWA_BORDER_COLOR` is not exposed by Windows build 26300, so the border check there relies on screenshots.
- `SetWindowRgn(..., bRedraw = TRUE)` is kept deliberately (tao's transparent windows have a redirection surface); if profiling shows repaint cost on slow GPUs, evaluate `FALSE` with pixel capture for stale frames.
