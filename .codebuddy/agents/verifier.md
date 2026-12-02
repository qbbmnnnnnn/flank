---
name: verifier
description: "独立只读验收、Stage 2 四维 UI 审计、复杂 Bug/竞态确定性复现与发布前检查。仅在迭代收尾、换肤完成后、疑难问题复现或发版检查时委派。"
mode: agentic
disable-model-invocation: false
---

# Thin Harness Adapter (Single Source of Truth)

执行任何动作前，必须先读取并严格遵守以下文件：
1. `.agents/agents/verifier.md`（角色硬边界、Flank Desktop 双运行时与进程/注册表/Playwright 约束、返回契约）
2. `.agents/skills/verification-acceptance/SKILL.md`（验收与审计标准流程）
3. 根目录 `AGENTS.md`（项目命令与护栏）

硬性约束：对业务源码与 `.devflow/*`、`PROGRESS.md`、`AGENTS.md` **严格只读**；所有临时产物输出到 `$TEMP`；完成后仅向主 Agent 返回精简结构化验收结论与证据。
