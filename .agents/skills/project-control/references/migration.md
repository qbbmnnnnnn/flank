# Protocol Migration Guide

Upgrade legacy workflow layouts in place as a single fast maintenance step (<15 minutes) without touching business logic.

## Case A: Upgrading from `.devflow/` v2 (`STATUS.md` + `ROADMAP.md` + `iterations/Ixx.md`)

Detected when `.devflow/STATUS.md` or `.devflow/iterations/` exists without root `PROGRESS.md` and `.devflow/STATE.md`.

1. **Verify real runtime status**: Check `STATUS.md` baseline vs. `git status -sb` / `git log` so unlogged commits are caught.
2. **Create `PROGRESS.md` (Human Chinese Dashboard)** using `../assets/templates/PROGRESS.md`:
   - Merge `.devflow/ROADMAP.md` feature rows into `PROGRESS.md ## 🗺️ 功能进展`.
   - Copy runnable demo steps and pending user decisions from `STATUS.md` into `🚀 快速体验` and `⚡ 待你确认`.
3. **Consolidate `.devflow/` into 3 AI files**:
   - `.devflow/STATE.md`: Migrate active iteration goal, unclosed slices, rework state, and unplanned changes from `STATUS.md` + latest `iterations/Ixx.md`.
   - `.devflow/LOG.md`: Copy `DECISIONS.md` rows into `## Decisions`, and summarize closed `iterations/I00..I(x-1).md` into 1–2 lines each under `## Iteration History`.
   - Keep `.devflow/BACKLOG.md` (tighten to compact AI format, ≤20 parking-lot items).
4. **Upgrade `AGENTS.md`, `.pi/settings.json` & `docs/`**:
   - Refresh `AGENTS.md` `## Gatekeeper Protocol`, `## Lead-Orchestrator & Pi Worker Protocol` (resolving `pi-delegate.mjs` to repo `.agents/skills/...` or global `~/.agents/skills/...`), path map, and `## Pitfalls & Guardrails` using `../assets/templates/AGENTS.md` while preserving all project-specific commands and lessons. Run `node <resolved-pi-delegate.mjs> --init-pi-settings` and remove any legacy `.agents/agents/*.md`.
   - Rename/merge `docs/architecture.md` (+ any small `docs/features/*`) into `docs/specs.md` if convenient, or map existing paths in `AGENTS.md`. Merge `docs/ui/foundation.md` + `<group>.md` into `docs/ui/design-spec.md` on next UI touch.
5. **Clean up superseded process files**: Remove `.devflow/STATUS.md`, `.devflow/ROADMAP.md`, `.devflow/DECISIONS.md`, and `.devflow/iterations/` once their active state and history are verified in `PROGRESS.md`, `STATE.md`, and `LOG.md`.

---

## Case B: Upgrading from Legacy v1 (`project.yaml` + `.ai-workflow/` + `tasks/`)

Detected when `project.yaml`, `.ai-workflow/`, `tasks/<M>/<TASK>/`, or `designs/batches/` exists.

1. **Read focus & map**: Inspect `.ai-workflow/state.yaml`, `task-index.yaml`, `project.yaml`, and active `task.md`.
2. **Verify real runtime**: Boot the app and verify which features actually work (`completed` in v1 ≠ working).
3. **Generate streamlined control files** from `../assets/templates/`:
   - `PROGRESS.md` (feature statuses from real runtime test), `AGENTS.md` (with verified commands + Gatekeeper Protocol + Pitfalls), and `.devflow/{STATE.md, BACKLOG.md, LOG.md}` (active tasks converted to observable vertical slices; valid decisions extracted to `LOG.md`).
4. **Archive v1 clutter**: Move `project.yaml`, `.ai-workflow/`, `tasks/`, `docs/current-state.md`, `docs/项目人类操作手册.md`, and legacy `.pen` / `designs/batches/` into `_archive/devflow-v1/`. Keep source code, tests, and valid domain specs intact.
