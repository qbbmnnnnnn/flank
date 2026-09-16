# 项目协作规范

- 前端与 Node.js 项目统一使用 npm；不要使用 pnpm、Yarn 或 Bun 安装依赖或运行脚本。
- 仅维护并提交 `package-lock.json`，不创建其他包管理器的锁文件或工作区配置。
- 安装已有锁定依赖：`npm ci --include=dev`；增删依赖：`npm install` / `npm uninstall`。
- 启动桌面开发：`npm run tauri:dev`；启动前端：`npm run dev`。
- 验证：`npm run build`、`npm test`；Tauri CLI 检查：`npm run tauri -- --version`。
- 使用项目本地 CLI，不以全局安装 Tauri/Vite 来绕过依赖安装问题。
- Playwright MCP 固定使用已缓存的 Playwright 1.57.0 / Chromium build v1200；浏览器目录为 `%LOCALAPPDATA%\ms-playwright\chromium-1200` 和 `%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-1200`。使用 Playwright 前直接复用该版本，不要重复执行 `playwright install`。如果工具请求其他 browser build，先报告版本不匹配，不要自动下载或切换版本。
