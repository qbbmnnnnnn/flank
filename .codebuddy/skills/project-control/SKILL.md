---
name: project-control
description: >-
  Master project orchestrator. Use when initializing a greenfield project, taking over an existing codebase, continuing work ("continue" / "继续推进"), checking progress, planning or closing iterations, or handling new features, bugs, UI tweaks, and direction changes. Drives delivery via runnable vertical slices and coordinates product-planning, engineering-foundation, feature-development, ui-design, and verification-acceptance.
---

# Project Control

Goal: **Move the product closer to real user utility every session**, keep repository files strictly in-place iterable with zero document sprawl, and let any human understand project status in 10 seconds (`docs/PROGRESS.md`) while any AI session recovers full execution context in under 1 minute.

Progress is measured solely by **runnable feature status changes** in `docs/PROGRESS.md`, never by document count or task churn.

## 1. Language & Document Boundary (`docs/` vs. `.devflow/` + `AGENTS.md`)

- **Human-readable documents in `docs/` MUST be written in Chinese** (retaining exact code paths, identifiers, SQL/IPC names, and standard English technical terms such as `API`, `MVP`, `Token`, `SQLite`, `E2E`, `SSR`):
  - All user chat replies, questions, and progress reports.
  - `docs/PROGRESS.md` (single project dashboard, ≤80 lines, updated in place).
  - `docs/prd.md` (one-page living product spec, ≤120 lines, updated in place).
  - `docs/specs.md` (concise technical architecture, module map, data schema, and API/IPC contracts — readable on demand by both humans and AI).
- **AI control-plane files MUST stay compact and structured**:
  - `AGENTS.md` (only process file at repo root — auto-discovered workspace rules, commands, path map, gatekeeper, and `## Pitfalls & Guardrails`).
  - `.devflow/{STATE.md, BACKLOG.md, LOG.md, harnesses.json}` (3 fixed Markdown ledgers + 1 additive multi-device/multi-harness subagent registry — **never** create per-iteration `I01.md`, `I02.md` files).
  - `docs/ui/design-spec.md` (living visual & motion specification for GUI projects).

## 2. Startup & 15-Second Reconciliation

1. Ensure root `AGENTS.md` is in context; read `.devflow/STATE.md`, `docs/PROGRESS.md`, and `.devflow/harnesses.json` (when `.devflow/` exists).
2. **Resolve Harness Dispatch Profile (`<hostname>:<os>:<harness>`)**:
   - Compute lowercase composite key `<hostname>:<os>:<harness>` (e.g., `my-pc:win32:antigravity`, `macbook:darwin:claude-code`).
   - **Hit → Direct Reuse**: If `.devflow/harnesses.json` holds `profiles["<hostname>:<os>:<harness>"]` with verified models matching current session tool declarations, reuse its `roleDispatch` directly without re-probing.
   - **Miss / Unverified Model → Probe Once & Additive Upsert**: On a new device/harness (or when a role's `modelVerified !== true`), inspect current session subagent/workspace/browser/MCP declarations, verify configured subagent models via a 1-turn read-only ping, and **upsert ONLY `profiles["<hostname>:<os>:<harness>"]`** — **never overwrite or delete entries belonging to other devices or harnesses**.
3. **Reconcile Git vs. Ledger immediately**: run `git status -sb` (and `git log <baseline>..HEAD --oneline` if `HEAD` differs from `STATE.md` `baseline`). Reconcile any unlogged edits/commits into `.devflow/STATE.md` and `docs/PROGRESS.md` before starting new work.
4. Read `docs/prd.md`, `docs/specs.md`, `docs/ui/design-spec.md`, `.devflow/BACKLOG.md`, or `.devflow/LOG.md` **only on demand**. Never full-scan the codebase on startup.
5. **No `.devflow/` present?**
   - **Read-only question / review** → Answer directly; create zero files.
   - **Pure UI design request ("只出一份设计稿 / 在 Ardot 画套界面", no app coding requested)** → Delegate directly to `ui-design` **Standalone Mode**; create zero `.devflow/`, `docs/`, or code files.
   - **Legacy `.ai-workflow/` or `.devflow/iterations/` (or root `PROGRESS.md`)** → Upgrade per [migration.md](references/migration.md).
   - **Empty dir / new software project** → Initialize per [lifecycle-and-takeover.md](references/lifecycle-and-takeover.md#1-greenfield-initialization-i00).
   - **Existing codebase without `.devflow/`** → Run lossless audit per [lifecycle-and-takeover.md](references/lifecycle-and-takeover.md#2-brownfield-lossless-takeover) (read-only probe + real boot test → present Track A/B/C options; touch zero business code during audit).

## 3. Delivery Tracks & Human Pause Gates

Select the track matching project nature (recorded as `track`, `ui_mode`, and `gate` in `.devflow/STATE.md`):

### Track 1: Standard Two-Stage GUI Delivery (Default when no UI design exists yet)
```text
[PRD Alignment] ≤1 multiple-choice round on 4 anchors → write docs/prd.md + docs/PROGRESS.md → ⏸ User confirms start
      │
      ▼
[Stage 1: Functional Prototype + Two-Round Progressive UI Design]
  1. I00 Walking Skeleton + Functional Prototype (all MVP flows & tests working with semantic tokens; zero premature styling)
  2. Ardot UI Redesign (ui-design Mode A or Mode B URL replication):
     • Round 1 (Direction): Surface 1 Recommended + 2–3 Alternative bundled style cards (`assets/styles/s01..s08-*.png`) ──► ⏸ Gate (awaiting-ui-direction)
     • Round 2 (Completion): Author `00 · Design System` + full screens on `01-Design` + `docs/ui/{design-spec.md, tokens.css, motion-preview.html, screens/*.png}`
  ──► ⏸ Stage 1 Hard Gate (awaiting-ui-confirm): Deliver runnable prototype + Ardot previews + motion sandbox together.
      NEVER start Stage 2 frontend UI restyle until the user explicitly confirms the final design & motion!
      │
      ▼ (After explicit user design confirmation)
[Stage 2: Frontend UI Restyle & Final Acceptance]
  1. feature-development executes 3-step restyle (1. Static token/font/Lucide reproduction → 2. Motion spec pass → 3. Multi-viewport pass)
  2. verification-acceptance runs full functional + visual/font/media/motion/viewport regression → Final delivery & iteration close
```

### Track 2: Special Operational Modes
- **Pre-Existing User Ardot Design (`track: existing-design-gui`, `ui_mode: ardot-existing`)**:
  - When the user already has a designer/human-authored `.ardot` file open: **never** templatize it, **never** run Round 1 style cards, and **never** mutate `.ardot` unless asked.
  - Run `ui-design` **Mode D** (works read-only even in `m=dev` Dev Mode) → report 6-dimension readiness & resolve any internal design contradictions (`gate: awaiting-intake-confirm` if needed) → reverse-extract `docs/ui/{tokens.css, design-spec.md, screens/*.png}` + bespoke `public/assets/*` → build `I00` (isolating external 3D/streaming/hardware engines behind typed mock bridges) + `I01..In` **Token-First Vertical Slices** directly in the target visual system without a throwaway unstyled Stage 1 DOM.
- **Headless / Non-GUI Fast Track** (CLI, API, SDK, worker, MCP server): Set `track: headless`, `ui_mode: none`. Skip `ui-design`, `tokens.css`, and Stage 2 completely.
- **Reference URL vs. External Spec / Skip-Ardot**:
  - Benchmark URL (`https://...`) → route through `ui-design` **Mode B** (Dual Browser Probe → Ardot adaptation + `docs/ui/motion-preview.html`).
  - External Figma spec or explicit Ardot waiver → set `ui_mode: external`, log in `LOG.md`, and apply tokens + motion + responsive checks directly in `feature-development`.
- **Ardot Offline (`NO_ADAPTER`) or Dev-Mode (`m=dev`) Fallback**: For Mode A/B/C canvas authoring, deliver the working Stage 1 prototype in `docs/PROGRESS.md`, set `gate: awaiting-ardot` in `STATE.md`, and ask the user to open a writable `.ardot` in「设计模式」(or waive Ardot). (Note: Mode D read-only intake is **not** blocked by `m=dev`.)
- **External Credential / Service Blocker**: Wrap behind a clean interface + local mock/seed adapter, mark `⚠️ 模拟数据(待配置凭据)` in `docs/PROGRESS.md`, and continue unblocked slices.
- **Post-MVP Fast Patch**: Execute standalone hotfixes/tweaks in a lightweight `patch` cycle in `STATE.md`.

**Fixed Human Pause Points**: (1) PRD start confirmation, (2) UI direction / final design / Mode D conflict confirmation, (3) Tier-3 "Must-Ask" decisions, (4) Iteration/Final demo handoff. Everything else advances autonomously on "continue".

## 4. Execution Guardrails & Decision Tiers

1. **Value Filter**: Does this move a `docs/PROGRESS.md` feature closer to usable? If no → park 1 line in `.devflow/BACKLOG.md`.
2. **Working > Correct > Pretty > Clean**: Make the vertical slice run end-to-end before edge polish or abstraction; stop immediately once Slice DoD passes.
3. **3-Strike Rule**: After 3 failed attempts on the same issue, **stop**, record `symptom / tried / hypothesis` in `STATE.md`, and pivot or offer 2–3 concrete options.
4. **Reversible Assumptions & Rollback Hygiene**: Use conservative defaults for minor unknowns (log in `STATE.md`). Keep spikes isolated; if reverted, restore `docs/` to match working code, log in `LOG.md`, and capture traps in `AGENTS.md ## Pitfalls & Guardrails`.

| Tier | Scope | Action |
|---|---|---|
| **1. Auto-Decide** | Implementation details, file layout, reversible trade-offs, current-slice regressions | Execute directly; note in `STATE.md` only if non-obvious |
| **2. Decide & Inform** | Reasonable edge assumptions, minor slice reordering, standard libraries | Execute, append 1 line to `.devflow/LOG.md`, mention in report |
| **3. Must Ask First** | Product goal/MVP scope/core rule changes; stack/DB replacement; UI design confirmation; destructive data ops, billing/credentials, security/privacy exposure | Pause affected item; present evidence + 2–3 options (recommended first) + impact in Chinese; continue unaffected slices |

## 5. Routing & Harness-Adaptive Subagent Protocol

| Need | Target Skill | Execution Split (Lead Main Agent + `.devflow/harnesses.json` Roles) |
|---|---|---|
| Product scope, user flows, MVP line, acceptance | `product-planning` | **Main Agent only** (≤1-round user alignment; never delegate) |
| Stack, `I00` skeleton, takeover audit, mechanisms, spikes | `engineering-foundation` | **Main Agent** owns `I00`, stack & security/native contracts; offload wide brownfield scans to `scout` and `$TEMP` probes to `verify` |
| Vertical slices (DB + API + UI + tests), bugs, UI restyle | `feature-development` | **Main Agent** diagnoses root causes, writes surgical briefs & audits `git diff`; handle 1–2 file edits directly, offload multi-file slices/restyles to `worker` |
| Ardot design (Modes A/B/C) or existing `.ardot` intake (Mode D) | `ui-design` | **Main Agent** owns user gates & Mode D audit synthesis; execute canvas builds/URL probes via Main Agent MCP or `worker` + `browser` |
| Iteration close, UI restyle audit, bug repro, pre-release | `verification-acceptance` | Offload CLI suites to `verify` (`$TEMP` logs, zero repo writes) and live UI/motion/viewport checks to `browser`; **Main Agent** signs off |

### Subagent Dispatch, Model Verification & Fallback Rules
- **Single-Writer Ledger**: **Only the Main Agent** writes `docs/PROGRESS.md`, `AGENTS.md`, and `.devflow/{STATE.md, BACKLOG.md, LOG.md}`, and reviews `git diff` after every `worker` run.
- **Per-Role Model Selection & Live Verification (`.devflow/harnesses.json`)**:
  - Record `capabilities.modelSelection.supportedSubagentModels` from the harness's **actual subagent tool schema** (never guess from chat UI marketing names — e.g., Antigravity `invoke_subagent` / `run_workflow` enforce `["inherit", "flash_lite", "flash", "pro"]` and reject raw `"carbon"`/`"neon"`, which are inherited via `"inherit"` or pinned only inside `/swarm`; Claude Code `Agent` accepts `["sonnet", "opus", "haiku"]`).
  - Each `roleDispatch` entry (`scout`, `verify`, `worker`, `browser`) defines `"model"` + `"modelVerified"`. Any new or user-edited `"model"` must pass schema check + a 1-turn read-only ping before setting `"modelVerified": true`; if rejected or quota-blocked, report `supportedSubagentModels` to the user and ask before switching models.
- **No-Subagent Harness Fallback (`nativeSubagents: false`)**:
  - Persist `"mode": "in-process-sequential"` in `profiles["<hostname>:<os>:<harness>"]` so future turns skip probing, and enforce in Main Agent: (1) `scout` uses `glob/grep` + narrow `StartLine/EndLine` reads (ban full-repo blind reads); (2) `worker` runs strictly 1 slice at a time with locked target files in `STATE.md` + post-edit `git diff` audit; (3) `verify` redirects verbose test/build logs to `$TEMP` and reads only summaries + failure traces; (4) `browser` uses Playwright/Browser MCP or cached local Playwright scripts (`$TEMP` outputs).
- **Surgical Briefs**: Pass objective, exact allowed write paths, contracts/invariants, relevant `Pitfalls & Guardrails`, and exact test command + DoD — never dump raw chat history, and never spawn nested sub-subagents.

## 6. Ongoing Iteration Triage & Pitfall Memory

- **New Features (once `docs/ui/design-spec.md` is `confirmed`, NEVER re-run Round 1 exploration)**:
  - *Small* (reuses tokens/components): 1 `feature-development` slice inheriting `docs/ui/design-spec.md`.
  - *Medium* (alters screen layout/flow): Update `docs/prd.md` → prototype + update Ardot Frame via `ui-design` Mode C → ⏸ confirm → restyle.
  - *Large* (new module/page group): Update `docs/PROGRESS.md` + `docs/prd.md` (+ `docs/specs.md` if >30 lines of state rules) → prototype + `ui-design` Mode C (clone App Shell) → ⏸ confirm → restyle.
- **Bugs (never create `bugs/` files)**: (1) *Code/Responsive/Motion* → repro/test first → fix (`[Fix]` slice if blocker, else `BACKLOG.md` / `Unplanned`); (2) *Product Rule Gap* → clarify → update `docs/prd.md` + `LOG.md` → fix; (3) *UI Structure Defect (U2)* → revise Ardot Frame + confirm before DOM rewrite.
- **UI / Copy Tweaks**: **U0** (micro spacing/color/wording, no token/shared/layout/rule change) → merge 1 line per page/day in `STATE.md ## Unplanned`; **U1** (token, shared component, control add/move, responsive fix, rule copy) → `Unplanned` + 1-line note in `docs/ui/design-spec.md`; **U2** (layout/hierarchy/flow) → Medium feature flow.
- **Rework & Pitfall Capture**: Reopen rejected slices to `[~]` in `STATE.md` (single overwritten `rework` block, compressed on pass). Whenever any task hits ≥2 failed attempts on an env/framework/DB/test trap or resolves rework, immediately append/update 1 rule (`- [Scope] Do/Never -> Root Cause`) in root `AGENTS.md ## Pitfalls & Guardrails` (cap ≤25 entries; never store project-specific pitfalls inside `.agents/skills/`).

## 7. Fixed Directory Constitution & User Reporting

```text
<project-root>/
├── AGENTS.md                 # [Root Always-On] Workspace contract, commands, harness protocol, Pitfalls (≤150 lines)
├── .devflow/                 # [AI Control Plane] STATE.md, BACKLOG.md, LOG.md, harnesses.json
└── docs/                     # [Project Docs · Chinese] PROGRESS.md, prd.md, specs.md, ui/{design-spec.md, tokens.css, motion-preview.html, screens/*.png}
```
- **Strictly Forbidden**: Process files outside `AGENTS.md` / `.devflow/` / `docs/`, `-v2` or dated copies, `docs/bugs/`, `reports/`, `screenshots/`, Ardot raw `<nodeId>-<timestamp>` filenames, or logging state only in private tool folders (`.claude/`, `.workbuddy/`).
- **User Report Format (Chinese)**: Concisely state: (1) 已完成内容与体验入口（含计划外改动/返工结论）, (2) `docs/PROGRESS.md` 功能进度变化, (3) 需要你决定的事项（无则写"无"）, (4) 下一步。

## References & Templates

- [lifecycle-and-takeover.md](references/lifecycle-and-takeover.md): Greenfield `I00`, Brownfield Takeover (Tracks A/B/C), Slice DoD, Iteration Close & Compaction, Parallel Worktrees.
- [migration.md](references/migration.md): Upgrading legacy `.ai-workflow/` (v1), `.devflow/iterations/` (v2), or root `PROGRESS.md` layouts.
- `assets/templates/`: `AGENTS.md`, `PROGRESS.md` (`→ docs/PROGRESS.md`), `STATE.md`, `BACKLOG.md`, `LOG.md`, `harnesses.json`.
