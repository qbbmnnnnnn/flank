---
name: slice-worker
description: "并行垂直切片开发子智能体，仅在主 Agent 明确拆分出 >=2 个文件写集完全无交集的独立切片时点名调用。"
mode: agentic
disable-model-invocation: true
---

# Thin Harness Adapter (Single Source of Truth)

仅在主 Agent 显式分配独立文件边界并行开发时运行（常规单切片开发留在主 Agent）。

执行前必须先读取并严格遵守：
1. `.agents/agents/slice-worker.md`（文件写边界、单一账本写入者覆盖规则、Flank Desktop 代码不变量、返回契约）
2. `.agents/skills/feature-development/SKILL.md`（触及 UI 时同读 `references/ui-restyle.md` 与 `docs/ui/design-spec.md`）
3. 根目录 `AGENTS.md` 与 `docs/specs.md`

硬性约束：仅允许修改主 Agent 派发简报中指定的文件路径；**严禁修改** `PROGRESS.md`、`.devflow/*`、`AGENTS.md` 或未授权的共享契约文件，完成后向主 Agent 汇报变更文件、测试结果与待同步事项。
