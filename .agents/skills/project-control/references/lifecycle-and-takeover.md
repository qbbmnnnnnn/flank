# Lifecycle, Takeover & Compaction

## 1. Greenfield Initialization (`I00`)

Trigger only when the user wants to start a software project (not for read-only questions or standalone UI design). Goal: reach a runnable skeleton and `I01` fast.

1. **`product-planning`**: Align the 4 core anchors in ≤1 multiple-choice round → write `docs/prd.md` (Chinese, ≤120 lines) and initialize `docs/PROGRESS.md` (Chinese, with MVP Feature Map). Pause for user confirmation to start building (if a pre-existing `.ardot` design is open, run `ui-design` Mode D audit alongside so any design/legend conflicts are confirmed in the same single round).
2. **`engineering-foundation`**: Confirm stack choice (if undecided) → build a **runnable walking skeleton**:
   - Single-command dev startup + 1 thin end-to-end vertical path;
   - Runnable test command + ≥1 smoke test;
   - Semantic CSS design tokens file (for GUI apps: default neutral tokens in standard two-stage mode, or reverse-extracted `docs/ui/tokens.css` when `ui_mode: ardot-existing`); set `ui_mode: none` in `STATE.md` if headless/CLI/API-only;
   - Write `docs/specs.md` (concise Chinese architecture summary with exact English file paths, identifiers, module boundaries, and initial schema).
3. **Instantiate Control Plane from `assets/templates/`**:
   - Root `AGENTS.md`: **MUST use `assets/templates/AGENTS.md`** structure (`## Gatekeeper Protocol`, `## Lead-Orchestrator & Harness-Adaptive Subagent Protocol`, `## Pitfalls & Guardrails`), populated with verified commands and paths.
   - `.devflow/{STATE.md, BACKLOG.md, LOG.md}` + `.devflow/harnesses.json` (seed from `assets/templates/harnesses.json`, probe active session subagent/model capabilities once, verify model selection, and upsert ONLY `profiles["<hostname>:<os>:<harness>"]`).
   - Plan `I01` slices (3–6 slices) in `.devflow/STATE.md` and sync `docs/PROGRESS.md`.

**`I00` Exit Criteria**: Startup command boots cleanly, test command passes, root `AGENTS.md` and `.devflow/harnesses.json` are active, and `docs/PROGRESS.md` + `.devflow/STATE.md` reflect `I01`.

---

## 2. Brownfield Lossless Takeover

Run when the workspace already has source code without `.devflow/` and the user asks to take over, continue, audit, or redesign UI.

**Iron Rule**: Audit is strictly read-only on business code — probe and boot first, establish control files, and let the user pick Track A, B, or C before modifying application code.

### Four-Step Audit (`I00-takeover`, single session)
1. **Layered Probe (No full-repo blind reading)**: Inspect package/build manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `.env.example`, `docker-compose`), app entrypoints, route tables, DB schema/migrations, and existing `README.md` / `AGENTS.md` / `docs/` (treat old docs as clues, never proof).
2. **Real Boot & Test Probe**: Run actual start and test commands (never guess production credentials or kill unknown processes). Verify real runtime status for each feature in `docs/PROGRESS.md`:
   - `✅ 可用` (verified working end-to-end with persistence)
   - `⚠️ 待修复` (broken route, mocked-only UI, or failing flow)
   - `🎨 已美化` (working with production-grade UI)
   - `⬜ 待做` / `⏸ 搁置`
3. **In-Place Protection & Debt Parking**:
   - **Never** move existing source folders, swap frameworks, or rewrite valid existing docs. Merge `## Gatekeeper Protocol`, `## Lead-Orchestrator & Harness-Adaptive Subagent Protocol`, and `## Pitfalls & Guardrails` into root `AGENTS.md` without dropping existing project conventions, write `docs/specs.md` (Chinese with exact code paths), and initialize/upsert ONLY `profiles["<hostname>:<os>:<harness>"]` in `.devflow/harnesses.json`.
   - Park discovered tech debt, pre-existing broken tests, and code smells in `.devflow/BACKLOG.md` (and note pre-existing broken test baselines in `AGENTS.md ## Pitfalls & Guardrails`).
4. **Deliver Takeover Brief (Chinese) & Ask User to Choose Track A / B / C**:

| Track | Best For | Execution Path |
|---|---|---|
| **Track A: Working App, Full UI Overhaul** | Core features work (`✅`), but UI is dated, cluttered, or text-heavy | **Stage 1**: (1) Add thin API/E2E smoke tests + scoped `tokens.css` bridge so DOM rewrite cannot break business logic; (2) `ui-design` rethinks layout in Ardot (or audits user's existing `.ardot` via Mode D) → **⏸ Pause for user confirmation**.<br>**Stage 2**: Rewrite frontend presentation + 3-step self-check + regression audit. |
| **Track B: Half-Built / Stalled Project** | Key flows broken (`⚠️`) or MVP incomplete, UI unpolished | **Stage 1**: Fix `⚠️` gaps on the existing stack into a complete functional prototype + Ardot UI design → **⏸ Dual delivery pause for user confirmation**.<br>**Stage 2**: 3-step frontend restyle + final verification. |
| **Track C: Mature Incremental Project** | Stable app with established architecture & UI | **Incremental Slices**: Bug fixes and small/medium features go straight through `feature-development` reusing existing UI components. Only brand-new standalone modules run Stage 1 prototype + Ardot confirmation → Stage 2 restyle. |

---

## 3. Iteration Planning & Slice Definition of Done (DoD)

### Planning an Iteration (`STATE.md`)
1. Define a **1-sentence user-observable iteration goal**.
2. Pull 3–6 slices from `.devflow/BACKLOG.md` (>8 slices = goal too big; split). Priority: Blocker `[Fix]` > remaining slices of active feature > next `docs/PROGRESS.md` MVP feature > promoted tech debt (max 1 debt/refactor slice per iteration).
3. Write compact slice cards in `.devflow/STATE.md`:
   ```markdown
   - [ ] S04 Create habit & persist (F02)
     - accept: submit valid form -> appears in list & survives reload; empty name shows inline error without clearing fields
     - out: habit sharing, drag reorder
   ```

### Slice DoD (Complete = All 4 Met, Then Stop Immediately)
1. Every `accept` criterion verified in real runtime (browser walkthrough for UI slices).
2. At least 1 automated test covers the core path (unit / API / E2E matched to risk), and all non-parked existing tests pass.
3. App boots cleanly via `AGENTS.md` start command.
4. `STATE.md` slice marked `[x]` with key output paths, `baseline` git hash updated, `docs/PROGRESS.md` refreshed if user-visible, and any new pitfalls written to `AGENTS.md`.

---

## 4. Iteration Close & In-Place State Compaction

When all slices in `STATE.md` are `[x]` (or deferred back to `BACKLOG.md`):

1. **Independent Verification**: Run `verification-acceptance` across the iteration demo path and test suite. Fix blockers in place as `[Fix]` slices; park non-blockers in `BACKLOG.md`.
2. **Update Human Dashboard (`docs/PROGRESS.md`)**: Refresh `🚀 快速体验` (runnable start command + 3–5 step demo flow), `🗺️ 功能进展`, and `📌 近期动态` (rolling 3–5 bullets).
3. **Retrospective & Pitfall Promotion**: Promote reusable traps to `AGENTS.md ## Pitfalls & Guardrails` (≤25 entries) and prune `.devflow/BACKLOG.md` parking lot (≤20 items).
4. **Compact `STATE.md` → `LOG.md` (Zero File Sprawl)**: Append a 1–3 line closed-iteration summary to `.devflow/LOG.md ## IterationHistory`, then reset `.devflow/STATE.md` in place for the next iteration (or `idle`).

---

## 5. Multi-Agent Parallelism (Optional, Disjoint Write Sets Only)

Default to sequential single-slice execution. When parallelizing independent slices:
- Only run slices with **strictly disjoint file write sets** in parallel (e.g., independent backend modules, or `ui-design` in Ardot alongside backend API slices) using isolated workspaces (`Workspace: "share"` / git worktrees).
- Workers report slice outcomes back to the Main Agent; **only the Main Agent updates `docs/PROGRESS.md`, `.devflow/STATE.md`, and merges + runs full tests**, preventing state file conflicts.
