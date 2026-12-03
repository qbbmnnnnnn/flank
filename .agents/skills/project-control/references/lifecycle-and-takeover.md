# Lifecycle, Takeover & Compaction

## 1. Greenfield Initialization (`I00`)

Trigger only when the user wants to start a project (not for read-only questions). Goal: reach a runnable skeleton and `I01` fast.

1. **`product-planning`**: Align the 4 core anchors in ≤1 multiple-choice round → write `docs/prd.md` (Chinese, ≤120 lines) and initialize `PROGRESS.md` (Chinese, with MVP Feature Map). Pause for user confirmation to start building.
2. **`engineering-foundation`**: Confirm stack choice (if undecided) → build a **runnable walking skeleton**:
   - Single-command dev startup + 1 thin end-to-end vertical path;
   - Runnable test command + ≥1 smoke test;
   - Semantic CSS design tokens file (for GUI apps) wired to the component library; set `ui_mode: none` in `STATE.md` if headless/CLI/API-only;
   - Write `docs/specs.md` (concise AI-facing stack, module boundaries, initial schema).
3. **Instantiate Control Plane from `assets/templates/`**:
   - Root `AGENTS.md`: **MUST use `assets/templates/AGENTS.md`** verbatim in structure (preserving `## Gatekeeper Protocol`, `## Lead-Orchestrator & Pi Worker Protocol`, and `## Pitfalls & Guardrails`), populated with verified commands, paths, and the resolved `pi-delegate.mjs` command (`node .agents/skills/project-control/scripts/pi-delegate.mjs` when skills live in the repo, or `node "<resolved-project-control-skill-dir>/scripts/pi-delegate.mjs"` when skills are installed globally in `~/.agents/skills/`).
   - Project Pi model lock (`.pi/settings.json`): Run `node <resolved-pi-delegate.mjs> --init-pi-settings` (copies/merges `assets/templates/pi-settings.json` so `CPA/deepseek-flash`, `CPA/qwen4-max` & `CPA/kimi-k3.1-pro` at `high` thinking are enforced automatically). Also remove any legacy `.agents/agents/*.md` custom host subagents if present.
   - `.devflow/STATE.md`, `.devflow/BACKLOG.md`, `.devflow/LOG.md`.
   - Plan `I01` slices (3–6 slices) in `.devflow/STATE.md` and update `PROGRESS.md`.

**`I00` Exit Criteria**: Startup command boots cleanly, test command passes, `AGENTS.md` contains the full Gatekeeper Protocol, and `PROGRESS.md` + `.devflow/STATE.md` reflect `I01`.

---

## 2. Brownfield Lossless Takeover

Run when the workspace already has source code without `.devflow/` and the user asks to take over, continue, audit, or redesign UI.

**Iron Rule**: Audit is strictly read-only on business code — probe and boot first, establish control files, and let the user pick Track A, B, or C before modifying application code.

### Four-Step Audit (`I00-takeover`, single session)
1. **Layered Probe (No full-repo blind reading)**: Inspect package/build manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `.env.example`, `docker-compose`), app entrypoints, frontend/backend route tables, DB schema/migrations, and existing `README.md` / `AGENTS.md` / `docs/` (treat old docs as clues, never proof).
2. **Real Boot & Test Probe**: Run actual start and test commands (never guess production credentials or kill unknown processes). Verify real runtime status for each feature in `PROGRESS.md`:
   - `✅ 可用` (verified working end-to-end with persistence)
   - `⚠️ 待修复` (broken route, mocked-only UI, or failing flow)
   - `🎨 已美化` (working with production-grade UI)
   - `⬜ 待做` / `⏸ 搁置`
3. **In-Place Protection & Debt Parking**:
   - **Never** move existing source folders, swap frameworks, or rewrite valid existing docs. Map real paths into root `AGENTS.md` (if `AGENTS.md` already exists, merge `## Gatekeeper Protocol`, `## Lead-Orchestrator & Pi Worker Protocol` with resolved `pi-delegate.mjs` path, and `## Pitfalls & Guardrails` into it without dropping existing project rules), and run `node <resolved-pi-delegate.mjs> --init-pi-settings` to lock `.pi/settings.json` models. Remove legacy `.agents/agents/*.md` custom host subagents if present.
   - Check UI readiness (centralized CSS tokens vs. hardcoded inline styles, test coverage). Park all discovered tech debt, pre-existing broken tests, and code smells in `.devflow/BACKLOG.md` (and note pre-existing broken test baseline in `AGENTS.md ## Pitfalls & Guardrails`).
4. **Deliver Takeover Brief (Chinese) & Ask User to Choose Track A / B / C**:

| Track | Best For | Execution Path |
|---|---|---|
| **Track A: Working App, Full UI Overhaul** | Core features work (`✅`), but UI is dated, cluttered, or text-heavy | **Stage 1**: (1) Add thin API/E2E smoke tests + scoped `tokens.css` bridge so DOM rewrite cannot break business logic; (2) `ui-design` rethinks layout in Ardot → **⏸ Pause for user design confirmation**.<br>**Stage 2**: Rewrite frontend presentation + 3-step self-check + regression audit. (Huge apps may restyle 1 page group per iteration using container-scoped tokens.) |
| **Track B: Half-Built / Stalled Project** | Key flows broken (`⚠️`) or MVP incomplete, UI unpolished | **Stage 1**: Fix `⚠️` gaps on the existing stack into a complete functional prototype + Ardot UI redesign → **⏸ Dual delivery pause for user design confirmation**.<br>**Stage 2**: 3-step frontend restyle + final verification. |
| **Track C: Mature Incremental Project** | Stable production/daily-use app with established architecture & UI | **Incremental Slices**: Bug fixes and small/medium features go straight through `feature-development` reusing existing UI components. Only brand-new standalone modules run local Stage 1 prototype + Ardot confirmation → Stage 2 restyle. |

---

## 3. Iteration Planning & Slice Definition of Done (DoD)

### Planning an Iteration (`STATE.md`)
1. Define a **1-sentence user-observable iteration goal**.
2. Pull 3–6 slices from `.devflow/BACKLOG.md` ( >8 slices = goal too big; split). Priority: Blocker `[Fix]` > remaining slices of active feature > next `PROGRESS.md` MVP feature > promoted technical debt (max 1 debt/refactor slice per iteration).
3. Write compact slice cards in `.devflow/STATE.md`:
   ```markdown
   - [ ] S04 Create habit & persist (F02)
     - accept: submit valid form -> appears in list & survives reload; empty name shows inline error without clearing fields
     - out: habit sharing, drag reorder
     - notes:
   ```

### Slice DoD (Complete = All 4 Met, Then Stop Immediately)
1. Every `accept` criterion verified in real runtime (browser walkthrough for UI slices).
2. At least 1 automated test covers the core path (unit / API / E2E matched to risk), and all non-parked existing tests pass.
3. App boots cleanly via `AGENTS.md` start command.
4. `STATE.md` slice marked `[x]` with key output paths, `baseline` git hash updated, `PROGRESS.md` refreshed if user-visible, and any new pitfalls written to `AGENTS.md`.

---

## 4. Iteration Close & In-Place State Compaction

When all slices in `STATE.md` are `[x]` (or deferred back to `BACKLOG.md`):

1. **Independent Verification**: Run `verification-acceptance` across the iteration demo path and test suite. Fix blockers in place as `[Fix]` slices; park non-blockers in `BACKLOG.md`.
2. **Update Human Dashboard (`PROGRESS.md`)**: Refresh `🚀 快速体验` (runnable start command + 3–5 step demo flow), `🗺️ 功能进展`, and `📌 近期动态` (rolling 3–5 bullets).
3. **Retrospective & Pitfall Promotion**:
   - Promote reusable traps/conventions to `AGENTS.md ## Pitfalls & Guardrails` (keep ≤25 entries).
   - Prune `.devflow/BACKLOG.md` parking lot (promote, keep, or delete; enforce ≤20 items).
4. **Compact `STATE.md` → `LOG.md` (Zero File Sprawl)**:
   - Append a 1–3 line closed-iteration summary to `.devflow/LOG.md ## Iteration History` (date, iteration ID, goal achieved, key rework/metrics).
   - Reset `.devflow/STATE.md` in place for the next iteration (or `idle` awaiting user feedback).

---

## 5. Multi-Agent Parallelism (Optional, User-Requested Only)

Default to single-agent sequential execution. When parallelizing:
- Only run slices with **disjoint file write sets** in parallel (e.g., independent modules, or `ui-design` in Ardot alongside backend API slices) using isolated git worktrees/branches.
- Workers report slice outcomes back to the coordinator; **only the coordinator updates `PROGRESS.md`, `.devflow/STATE.md`, and merges + runs full tests**, preventing state file merge conflicts.
