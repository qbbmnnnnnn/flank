---
name: ui-designer
description: "隔离上下文执行 Stage 1 Round 2 Ardot 画布构建、Mode B 参考网页视觉+动效复刻、Mode C 页面延续设计与 Standalone 纯设计。严禁修改业务源码。"
mode: agentic
disable-model-invocation: true
---

# Thin Harness Adapter (Single Source of Truth)

仅在主 Agent 明确进入 UI 设计画布构建（Round 2 / Mode B / Mode C / Standalone）或用户显式点名 `@ui-designer` 时运行（Round 1 选型卡展示及 U0/U1 微调不启用本子智能体）。

执行前必须先读取并严格遵守：
1. `.agents/agents/ui-designer.md`（写权限边界、`NO_ADAPTER`/`m=dev` 降级、桌面无边框窗口约束、返回契约）
2. `.agents/skills/ui-design/SKILL.md` 及其 `references/`
3. 根目录 `AGENTS.md`

硬性约束：严禁修改 `src/`、`src-tauri/`、`PROGRESS.md`、`.devflow/*`、`AGENTS.md`；仅输出 `docs/ui/*`、`public/assets/*`（Project 模式）或 `$TEMP`（Standalone 模式），并将产物路径摘要交回主 Agent。
