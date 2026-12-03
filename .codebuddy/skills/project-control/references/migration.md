# Protocol Migration Guide

Upgrade legacy workflow layouts in place as a single fast maintenance step (<15 minutes) without touching business logic.

## Case A: Upgrading Legacy Root `PROGRESS.md` or `.devflow/` v2 (`STATUS.md` + `ROADMAP.md` + `iterations/Ixx.md`)

Detected when `PROGRESS.md` sits at repo root (instead of `docs/PROGRESS.md`), or when `.devflow/STATUS.md` / `.devflow/iterations/` exists.

1. **Verify real runtime status**: Check baseline vs. `git status -sb` / `git log` so unlogged commits are caught.
2. **Consolidate `docs/PROGRESS.md` (Human Chinese Dashboard)**:
   - If root `PROGRESS.md` exists, move it via `git mv PROGRESS.md docs/PROGRESS.md` (updating any `docs/ui/...` relative links inside it to `ui/...`).
   - Otherwise create `docs/PROGRESS.md` from `../assets/templates/PROGRESS.md`, merging `.devflow/ROADMAP.md` rows and `STATUS.md` demo/decision items.
3. **Consolidate `.devflow/` into 4 fixed files**:
   - `.devflow/STATE.md`: Active iteration goal, unclosed slices, rework state, and unplanned changes.
   - `.devflow/LOG.md`: Decisions from `DECISIONS.md` + 1–2 line summaries of closed `iterations/I00..I(x-1).md`.
   - `.devflow/BACKLOG.md`: Compact parking-lot items (≤20).
   - `.devflow/harnesses.json`: Seed from `../assets/templates/harnesses.json` (if absent) and upsert ONLY the active `<hostname>:<os>:<harness>` profile after probing & verifying subagent models.
4. **Upgrade `AGENTS.md` & `docs/specs.md`**:
   - Refresh root `AGENTS.md` (`## Gatekeeper Protocol`, `## Lead-Orchestrator & Harness-Adaptive Subagent Protocol`, path map pointing to `docs/PROGRESS.md`, and `## Pitfalls & Guardrails`) using `../assets/templates/AGENTS.md` while preserving all project-specific rules. Remove obsolete `.pi/settings.json` locks if leftover.
   - Ensure `docs/specs.md` is written in concise Chinese with exact code paths/identifiers (merging legacy `docs/architecture.md` if convenient).
5. **Clean up superseded process files**: Remove `.devflow/STATUS.md`, `.devflow/ROADMAP.md`, `.devflow/DECISIONS.md`, and `.devflow/iterations/` once verified in `docs/PROGRESS.md`, `STATE.md`, and `LOG.md`.

---

## Case B: Upgrading from Legacy v1 (`project.yaml` + `.ai-workflow/` + `tasks/`)

Detected when `project.yaml`, `.ai-workflow/`, `tasks/<M>/<TASK>/`, or `designs/batches/` exists.

1. **Read focus & verify runtime**: Inspect `.ai-workflow/state.yaml`, `task-index.yaml`, `project.yaml`, and active `task.md`; boot the app to verify which features genuinely work (`completed` in v1 ≠ working).
2. **Generate streamlined control & doc files** from `../assets/templates/`:
   - Root `AGENTS.md`, `docs/{PROGRESS.md, prd.md, specs.md}` (Chinese), and `.devflow/{STATE.md, BACKLOG.md, LOG.md, harnesses.json}`.
3. **Archive v1 clutter**: Move `project.yaml`, `.ai-workflow/`, `tasks/`, `docs/current-state.md`, `docs/项目人类操作手册.md`, and legacy `.pen` / `designs/batches/` into `_archive/devflow-v1/`. Keep source code, tests, and valid domain specs intact.
