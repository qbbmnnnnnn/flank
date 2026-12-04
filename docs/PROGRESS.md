# Flank Desktop · 项目进展

接管基线：`0.1.6` · `master` · `b67ce98`。桌面端开发环境（VS 2026 x64 + Windows 11 SDK 10.0.22621.0）已打通运行。

## 快速体验
- 产品展示页：打开 `website/index.html`，可试用打开、排序、钉住、收起和双屏拖动。采用桌面版纸色、圆形 Logo 与原位钉住／贴边交互；双屏为网页模拟。已修复右侧便签栏在入场后仍接近透明的问题。
- Web：`npm run dev` → <http://localhost:1420/> → 查看资料库 → 打开「设置」。Web 示例便签不能验证桌面数据库。
- 桌面：在具备 MSVC 与 Windows SDK 的 x64 开发环境运行 `npm run tauri:dev`；主窗口从系统托盘的 Flank 图标打开。

## 功能与验证
| 功能 | 本次确认 |
|---|---|
| Dock 右键菜单 | 依次显示「新建便签」「重新加载」，采用资料库的线条样式，图标为 20 px；Dock 菜单保留圆角和边框，不绘制外阴影。展开和收起时均可直接新建，标题自动聚焦；菜单淡入、不预选，悬停和方向键用背景高亮。重载在保存确认后于原屏恢复展开，保存失败或超时则保留草稿并取消。Windows 已验证两项顺序、新建焦点、双屏定位及草稿保留；160 项前端测试、28 项 Rust 测试及前端构建通过。 |
| 桌面启动状态 | 手动启动与登录启动默认显示 Dock，主窗口隐藏至系统托盘；若用户关闭了 Dock 设置，启动时保持隐藏。保留托盘「打开主窗口」入口。Windows 隔离实例已验证两种启动参数下的窗口可见性，以及从 Dock 打开主窗口、关闭后重新隐藏。 |
| 全局快捷键新建便签 | **通用设置 → 快捷键 → 新建便签**：点击组合键后按下新组合即生效；被系统或其他应用占用时保留原快捷键并提示；可「恢复默认」。Windows 桌面实测通过：录制、占用冲突、恢复默认、重启后恢复、启动时被占用后重录重试。macOS 待实机验证。 |
| 资料库、通用设置 | 浏览器已实际打开两个界面。设置页 Vitest 套件现已通过（测试别名修复 Logo 路径收集错误）。 |
| Markdown 编辑、排序、Dock 布局 | 有组件或逻辑测试通过；原生 Dock、新建便签后重启恢复待验。 |
| Windows Dock 空白处点击穿透 | 已在运行中的桌面 Dock 用 Win32 命中测试验证：顶部及内侧留白命中下层窗口，便签边缘命中 Dock，悬停后命中区域随便签伸出。 |
| 双显示器拖动、混合 DPI 缩放与右边缘收起展开 | **本次已完成修复**：① 统一 `resize_and_snap_dock` / `collapse_dock_window` / `snap_collapsed_dock` / `start_dock_drag`，按重叠面积与贴边锚点解析所属屏幕；② Windows 单次原子 `SetWindowPos` 同步位置与尺寸，消除左屏右边缘收起/展开越界触发 `WM_DPICHANGED` 跳至右屏的问题，并通过 `ICoreWebView2Controller3::SetRasterizationScale` + 命中区域 DPR 监听保证低分屏↔高分屏拖动后字体、UI 布局与点击区域立即按目标屏缩放，无需再切设置页恢复；③ macOS 在 `macos_dock.rs` 捕获真实 `LeftMouseDown` 事件驱动 `performWindowDragWithEvent:` 并统一使用 `LogicalPosition`/`LogicalSize` 支持 Retina/外接双屏拖动（macOS 待实机验证）。 |
| Windows Dock 点击便签出现原生标题栏残留 | **本次已修复**：为 `dock` 与 `dock-panel` 安装 Win32 无边框子类化（`SetWindowSubclass` 拦截 `WM_STYLECHANGING` 阻止 `tao` 在 `show()`/`hide()` 时恢复 `WS_CAPTION`/`WS_EX_WINDOWEDGE`，拦截 `WM_NCPAINT`/`WM_NCUAHDRAW*`，在 `WM_NCACTIVATE` 透传 `lParam = -1` 保留焦点回调且禁止 `DefWindowProcW` 重绘经典 `[□][✕]`），统一 `set_dock_hit_region`/`show_dock_panel` 无边框校验并关闭配置中的 `maximizable`/`minimizable`；Rust 新增 2 项回归用例（24/24），150% DPI 原生冒烟 13/13 项全部通过（72 帧采样中标题栏样式暴露为 0 帧）。 |
| Windows 便签弹出框空白处点击穿透 | 已完成：面板窗口区域在静止时只覆盖卡片本身（加 2px 边缘守卫），动画期间按 `devicePixelRatio` 放宽至物理全窗口并保留顶部 `32px * scale` 无边框硬裁剪带（前端 `TOP_CHROME_GUARD` + Rust `clip_regions_with_min_top` 双重防护，`SetWindowRgn` 前后同步移除原生标题栏样式），消除高 DPI 下切换动画截断与偶发闪现系统原生标题栏的问题。 |
| Windows Dock 切换与悬停动画防截断 | 已修复：`hitRegion.ts` 计入外边缘 `1.14x` 放大、纵向缩放及邻近磁吸联动包络，修正捕获阶段子节点 `pointerleave` 误清悬停态，并在便签缩回时保持 `380ms` 展开区域直至 `340ms` GSAP 动画结束。 |
| Dock 快速操作健壮性（关闭/重开竞态、拖拽中 reload、双击归档、快速勾选、收起/展开） | 已修复并以三层测试坐实：Vitest 竞态套件 `src/features/dock/__tests__/`（60 项，含固定种子随机压力）、真实浏览器场景 `node scripts/test-browser.mjs`（6/6：悬停扫掠无残留、帧预算 p95 16.7ms、双击归档一次、拖拽排序、收起/展开 ×5）、原生 CDP 冒烟 `node scripts/smoke-dock-native.mjs`（12/12：41 次快速点击下 IPC p95 5.8ms，悬停 1.6s 内区域仅变更 8 次，面板静止区域为纸张 ±2px，关闭后窗口隐藏）。缺陷清单见 `docs/Dock-Panel-Windows-Interaction-Guide.md` §16–§19。 |
| Dock 功能按钮自动收起（仅默认便签时） | 已修复：原先空列表会强制显示按钮且禁止收起。现与普通便签一致——悬停显示、移开约 1.2 秒收起。浏览器 E2E（含减少动态模式）与桌面原生窗口均验证通过。 |
| 钉住便签（支持多面板桌面固定） | **本次已完成并根治两个 Windows 缺陷**：① 查看态（编辑按钮左侧）与编辑态顶部栏均新增「钉住」图标按钮，点击后无缝切为独立无边框透明置顶窗口（`pinned-<noteId>`，自动继承位置并对连续多张钉住便签温和错位级联，新便签自动建档保存）；② 支持按住顶部栏自由拖动（含跨屏与混合 DPI 适配），取消钉住时播放与现有面板一致的收起动效后关闭，再次点击 Dock 栏已钉住标签首次聚焦置顶、二次切换查看/编辑；③ Dock 栏所有已钉住便签标签持续保持鼠标移入伸出态及 Windows 展开命中区；④ 收起 Dock 栏（及托盘隐藏）同步隐藏全部已钉住面板，展开 Dock 栏按原位置和状态批量恢复（期间被归档/删除的便签自动清理）；⑤ 仅本次运行生效（重启自动清空）；⑥ 根治「钉住跳到屏幕左侧 + 顶部出现原生标题栏」同一根因：`open_pinned_note_window` 为 `pub async fn`（运行在 Tokio 工作线程），跨线程调用 Win32 `SetWindowSubclass` 必然返回 `FALSE` 导致命令提前报错，既跳过 `apply_monitor_bounds`（停留在 `CW_USEDEFAULT` 屏幕左侧）又未能安装无边框子类化（`show()` 恢复 `WS_CAPTION` 绘制出 `"Flank Note"` 标题栏），且前端 `invokeTauri` 吞掉了异常。现通过 `configure_pinned_window_on_main_thread` 与 `install_frameless_dock_window` 线程归属检查统一派发回 Win32 GUI 主线程执行子类化、坐标定位与无边框设置，并在 `invokeTauri` 打印错误日志。实机隔离冒烟已验：第 1 张钉住便签位置/尺寸误差 `0px`（`2956,475 380×490`），第 2 张精准级联（`2932,499`），非客户区偏移 `0px`，`WS_CAPTION`/`WS_EX_WINDOWEDGE` 全部清零（`style=0x94000000`, `exStyle=0x00040018`），156 项 Vitest、27 项 Rust 单测与 `npm run build` 均通过。 |
| 正文存储 | **发布说明与实现不符**：打包文案称正文加密，当前 SQLite 写入路径直接保存 UTF-8 字节。 |
| 构建与回归 | 前端生产构建与 `vue-tsc` 通过；Vitest 16/16 个套件通过，156 项通过；Rust 库测试 27 项通过（0 警告）；Windows 150% DPI 实机 CDP 冒烟通过（多钉住面板 12/12 + 原 Dock 回归 13/13，72 帧采样中标题栏样式暴露为 0 帧，42 次快速点击 IPC p95 3.8ms）。 |
| 桌面启动与 Rust 测试 | 当前 Windows SDK 10.0.22621.0 可用；x64 VS 环境 Rust 库测试 24 项通过，隔离原生冒烟实例实机验证通过。 |

## 下一步
重启桌面实例复验「钉住后原地保持、顶部无原生标题栏」，再处理正文存储说明与实现的差异并验收「新建 → 编辑 → 重启后找回」。
