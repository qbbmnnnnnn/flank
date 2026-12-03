# Flank Desktop · 技术架构与实现映射

- **产品与架构参考**：`docs/Flank-Desktop-PRD-Final.md`、`docs/Flank-Technical-Architecture.md`（所有文档描述均须以当前运行代码实测为准）。
- **前端启动链路**：`src/main.ts` 在挂载 Vue + Pinia 前加载设置与外观主题；`src/app/router/index.ts` 将 Hash 路由 `/`、`/dock`、`/dock-panel`、`/dock-pinned` 分别映射至资料库主页、侧边 Dock 栏、临时便签弹出面板与独立钉住便签窗口，「设置」在资料库视图内打开。
- **桌面原生启动链路**：`src-tauri/src/main.rs` → `lib.rs` → `app.rs`；窗口参数与构建钩子定义于 `src-tauri/tauri.conf.json`。
- **前后端通信（IPC）**：`src/contracts/` 类型契约 → `src/services/` 服务封装 → `src-tauri/src/commands/` Rust 命令处理。`noteService` 在数据变更成功后派发 `notes:changed` 事件同步多窗口状态；`bridge.ts` 的 `listenOnWebview` 显式绑定 `{ target: getCurrentWindow().label }`，防止 Tauri v2 `emitTo` 在多个并行 `pinned-*` 窗口间串扰。
- **多便签桌面钉住（`pinned-*` 独立窗口）**：`src-tauri/src/commands/system.rs` 提供 `open_pinned_note_window`（`async`）、`close_pinned_note_window`（`async`）、`show_pinned_note_window`、`focus_pinned_note_window`、`hide_all_pinned_note_windows`、`show_pinned_note_windows`、`resize_pinned_note_window`、`start_pinned_note_drag`；窗口权限在 `src-tauri/capabilities/default.json` 中通过 `"pinned-*"` 匹配。每张钉住便签均为紧贴卡片尺寸的独立无边框透明置顶窗口（挂载 `install_frameless_dock_window`），由 `DockView.vue` 统一协调多面板状态、Dock 标签持续伸出态（`.pinned` + `hitRegion.ts` 展开包络）及收起/展开 Dock 时的隐藏与恢复。
- **Windows Dock 与弹出框点击穿透**：
  - `src/features/dock/hitRegion.ts` 计算裁剪后的便签标签边界与圆形功能按钮，按窗口物理像素坐标调用 `set_dock_hit_region`（`commands/dock_region.rs`），并在跨混合 DPI 显示器切换触发 `devicePixelRatio` 变化时自动重算。
  - `dock-panel` 纸张卡片通过 `panelHitRegion.ts` → `set_dock_panel_hit_region` 动态更新命中区；Windows 下 `settle_dock_panel` / `prepare_dock_panel_animation` 为空操作，避免 `set_panel_dock_passthrough` 的固定窄条覆盖实测卡片区域。
  - `dock` 与 `dock-panel` 在启动阶段均挂载 `install_frameless_dock_window`（`SetWindowSubclass` 拦截 `WM_STYLECHANGING`、`WM_NCPAINT`、`WM_NCUAHDRAW*`，并在 `WM_NCACTIVATE` 透传 `lParam = -1`），防止 `SetWindowRgn` 关闭 DWM 非客户区合成后残留经典原生标题栏按钮。
- **多显示器贴边与拖拽缩放**：`commands/system.rs`（`resize_and_snap_dock`、`collapse_dock_window`、`snap_collapsed_dock`、`start_dock_drag`、`show_dock_panel`）按重叠面积在统一坐标系（Windows 物理像素、macOS 逻辑点）解析所属屏幕；Windows 原子执行 `SetWindowPos` + `ICoreWebView2Controller3::SetRasterizationScale`，macOS 通过 `LogicalSize`/`LogicalPosition` 及 `macos_dock.rs` 缓存的真实 `LeftMouseDown` 事件完成跨 Retina/外接屏拖拽。
- **数据持久化（SQLite）**：通过 `src-tauri/src/infrastructure/sqlite/mod.rs`（SQLx / SQLite）读写，迁移脚本位于 `src-tauri/migrations/`。便签记录包含版本号（revision）、排序键（sort key）及归档/删除时间戳；附件按内容哈希去重并与便签关联。
- **正文存储现状说明**：基线 `97760a7` 起，`create_note` 与 `update_note` 直接绑定 `input.body.as_bytes()` 原始 UTF-8 字节写入，读取时按 UTF-8 解码；列名 `body_ciphertext` 尚未实现真实加密。
- **样式体系**：全局样式位于 `src/styles/{main,library,appearance}.css`，配合 Vue 单文件组件样式；共享 CSS 变量与部分固定布局像素值并存。
- **全局快捷键**：统一由 `src-tauri/src/shortcuts.rs` 管理注册、标准快捷键格式与托盘展示。`AppSettings.new_note_shortcut`（`""` 代表平台默认值：Windows `Ctrl+Alt+N` / macOS `Option+Cmd+N`）保存在 `app` 设置 JSON 中。`save_settings` 仅在组合键变化时向系统重注册，被占用时返回 `shortcut_conflict` 并保留旧组合键。状态查询与重试命令：`new_note_shortcut_registered`、`register_new_note_shortcut`；前端录制与冲突预检位于 `src/features/settings/shortcutRecorder.ts`（入口在 `SettingsView.vue` 通用页）。
- **测试与当前进展**：前端单测 Vitest（`src/**/*.test.ts`）、浏览器端到端测试 Playwright（`tests/*.e2e.ts`）、Rust 单测（`cargo test --manifest-path src-tauri/Cargo.toml`）、原生双窗口 CDP 冒烟（`scripts/smoke-dock-native.mjs`）。当前验证进展见 `docs/PROGRESS.md`。
