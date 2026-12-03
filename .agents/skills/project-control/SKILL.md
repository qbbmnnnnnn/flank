---
name: project-control
description: >-
  Master project orchestrator. Use when initializing a greenfield project, taking over an existing codebase, continuing work ("continue" / "继续推进"), checking progress, planning or closing iterations, or handling new features, bugs, UI tweaks, and direction changes. Drives delivery via runnable vertical slices and coordinates product-planning, engineering-foundation, feature-development, ui-design, and verification-acceptance.
---

# Project Control

Goal: **Move the product closer to real user utility every session**, keep repository files strictly in-place iterable with zero document sprawl, and let any human understand project status in 10 seconds while any new AI session recovers full execution context in under 1 minute.

Progress is measured solely by **runnable feature status changes** in `PROGRESS.md`, never by document count or task churn.

## 1. Language & Human/AI Document Split

- **Human-facing outputs MUST be written in Chinese** (retaining standard English technical terms such as `API`, `MVP`, `Token`, `SQLite`, `E2E`, `SSR` where clearer):
  - All user chat replies, questions, and progress reports.
  - `PROGRESS.md` (the single human-readable project dashboard at repo root, ≤80 lines, updated in place).
  - `docs/prd.md` (one-page living product spec, ≤120 lines, updated in place).
- **AI-facing files MUST be written for AI reading efficiency** (compact, structured English with telegraphic bullets, key-value headers, exact file/command pointers, zero narrative fluff; keep Chinese domain/UI terms in quotes when matching `docs/prd.md`):
  - `AGENTS.md` (always-on workspace rules, commands, path map, sync gatekeeper, and `## Pitfalls & Guardrails`).
  - `.devflow/{STATE.md, BACKLOG.md, LOG.md}` (the 3 fixed control-plane files — **never** create per-iteration `I01.md`, `I02.md` files).
  - `docs/specs.md` (living architecture, data schema, API contracts, and complex module rules) and `docs/ui/design-spec.md`.

## 2. Startup & 15-Second Reconciliation

1. Ensure root `AGENTS.md` is in context; read `.devflow/STATE.md` and `PROGRESS.md`.
2. **Reconcile Git vs. Ledger immediately**: run `git status -sb` (and `git log <baseline>..HEAD --oneline` if `HEAD` differs from `STATE.md` `baseline`). If crashed sessions, manual edits, or ad-hoc tasks left unlogged changes, reconcile them into `STATE.md` and `PROGRESS.md` before starting new work.
3. Read `docs/prd.md`, `docs/specs.md`, `docs/ui/design-spec.md`, `.devflow/BACKLOG.md`, or `.devflow/LOG.md` **only on demand**. Never full-scan the codebase on startup.
4. **No `.devflow/` present?**
   - **Read-only question / review** → Answer directly; create zero files.
   - **Pure UI design request ("只出一份设计稿 / 在 Ardot 画套界面", no app coding requested)** → Delegate directly to `ui-design` **Standalone Mode**; create zero `.devflow/`, `PROGRESS.md`, `docs/`, or code files.
   - **Legacy `.ai-workflow/` or old `.devflow/iterations/` layout** → Upgrade per [migration.md](references/migration.md).
   - **Empty dir / new software project** → Initialize per [lifecycle-and-takeover.md](references/lifecycle-and-takeover.md#1-greenfield-initialization-i00).
   - **Existing codebase without `.devflow/`** → Run lossless audit per [lifecycle-and-takeover.md](references/lifecycle-and-takeover.md#2-brownfield-lossless-takeover) (read-only probe + real boot test → present Track A/B/C options; touch zero business code during audit).

## 3. Delivery Tracks & Human Pause Gates

Select the track matching project nature (recorded as `track` and `phase` in `.devflow/STATE.md`):

### Track 1: Standard Two-Stage GUI Delivery (Default for apps with UI)
```text
[PRD Alignment] ≤1 multiple-choice round on 4 anchors → write docs/prd.md + PROGRESS.md → ⏸ User confirms start
      │
      ▼
[Stage 1: Functional Prototype + Two-Round Progressive UI Design]
  1. I00 Walking Skeleton + Functional Prototype (all MVP flows & automated tests working with semantic tokens; zero premature styling)
  2. Ardot UI Redesign (ui-design curates from built-in style/palette/font/media pool or replicates user reference URL):
     • Round 1 (Direction — Zero Canvas Waste): Surface 1 Recommended + 2–3 Alternative bundled style preview cards (`assets/styles/s01..s08-*.png`) ──► ⏸ Gate (awaiting-ui-direction): User visually picks main style & tweaks
     • Round 2 (Completion): Author `00 · Design System` + full iteration screens on `01-Design` + `00-design-system.png` + `docs/ui/design-spec.md` + `docs/ui/motion-preview.html`
  ──► ⏸ Stage 1 Hard Gate (awaiting-ui-confirm): Deliver runnable prototype + full Ardot previews + motion sandbox together.
      NEVER start Stage 2 frontend UI restyle until the user explicitly confirms the final design & motion!
      │
      ▼ (After explicit user design confirmation)
[Stage 2: Frontend UI Restyle & Final Acceptance]
  1. feature-development executes 3-step restyle (1. Ardot MCP + bundled fonts + Lucide static reproduction → 2. Confirmed motion spec pass → 3. Multi-viewport responsive pass)
  2. verification-acceptance runs full functional + visual/font/media/motion/viewport regression → Final delivery & iteration close
```

### Track 2: Special Operational Modes (All Scenarios Covered)
- **Headless / Non-GUI Fast Track** (CLI, API service, SDK, worker, data pipeline, MCP server): Set `ui_mode: none` in `STATE.md`. Skip `ui-design`, `tokens.css`, and Stage 2 completely; deliver via single-stage vertical slices.
- **Reference URL Replication vs. Skip-Ardot Track**:
  - If the user provides a **reference webpage URL** ("replicate this site's UI & motion"), route through `ui-design` Mode B (Dual Browser Visual+Motion Probe → Ardot adaptation + `docs/ui/motion-preview.html` confirmation).
  - If the user provides an external Figma spec or explicitly waives Ardot ("polish directly without Ardot"), set `ui_mode: external`, log in `LOG.md`, skip Ardot authoring, and apply tokens + motion + responsive checks directly in `feature-development`.
- **Ardot Offline (`NO_ADAPTER`) or Dev-Mode (`m=dev`) Fallback**: If `ardot-design` MCP is disconnected or the open `.ardot` file is locked in read-only Dev Mode (`m=dev`), **do not stall**. Deliver the working Stage 1 prototype immediately in `PROGRESS.md`, set `gate: awaiting-ardot` in `STATE.md`, and ask the user to open a writable `.ardot` file / switch Ardot to「设计模式」(or waive Ardot).
- **External Credential / Service Blocker**: If a required API key, OAuth app, or paid sandbox is unavailable, wrap it behind an interface + local mock/seed adapter, mark `⚠️ 模拟数据(待配置凭据)` in `PROGRESS.md`, and continue unblocked slices.
- **Post-MVP Fast Patch**: Once MVP is live, standalone hotfixes or minor tweaks execute in a lightweight `Patch` cycle in `STATE.md` without ceremony bloat.

**Fixed Human Pause Points**: (1) PRD start confirmation, (2) Stage 1 Ardot design confirmation, (3) Tier-3 "Must-Ask" decisions, (4) Iteration/Final demo handoff. Everything else advances autonomously when the user says "continue".

## 4. Execution Guardrails

1. **Value Filter**: Does this action move a `PROGRESS.md` feature closer to usable? If no → park 1 line in `.devflow/BACKLOG.md` and stay on the main line.
2. **Working > Correct > Pretty > Clean**: Never polish styles, abstract prematurely, or refactor unrelated code before the slice runs end-to-end.
3. **Stop on DoD**: Once slice acceptance criteria and tests pass, mark `[x]` and move on immediately.
4. **3-Strike Rule**: If the same error or rework fails 3 times, **stop**. Record `symptom / tried / hypothesis` in `STATE.md`, then pivot strategy or present 2–3 concrete options to the user. Never loop blindly.
5. **Reversible Assumptions First**: Make conservative, reversible defaults for minor unknowns, log in `STATE.md`, and mention in the user report instead of blocking.
6. **Spike & Rollback Hygiene**: Keep exploratory spikes isolated; never mutate `docs/prd.md` or `docs/specs.md` until an approach works. If an experiment is reverted, ensure `docs/` and `PROGRESS.md` match the reverted code, log why it failed in `LOG.md`, and add technical traps to `AGENTS.md ## Pitfalls & Guardrails`.

## 5. Decision Tiers

| Tier | Scope | Action |
|---|---|---|
| **1. Auto-Decide** | Implementation details, file structure, reversible slice trade-offs, fixing regressions introduced in current slice | Execute directly; note in `STATE.md` only if non-obvious |
| **2. Decide & Inform** | Reasonable product edge assumptions, minor slice reordering, adding standard libraries | Execute, append 1 line to `.devflow/LOG.md`, mention in delivery report |
| **3. Must Ask First** | Changing product goal/MVP scope/core rules; stack/DB replacement or major refactor; **Stage 1 UI design confirmation**; destructive data ops, production/billing/credentials, security/privacy exposure | Pause affected item; present evidence + 2–3 options (recommended first) + impact in one batch. Continue unaffected slices |

## 6. Routing & Change Dispatch

| Need | Target Skill | Execution Mode (Lead Main Agent vs. Single-Layer Pi Worker) |
|---|---|---|
| Product scope, user flows, MVP line, observable acceptance | `product-planning` | **Main Agent only** (direct ≤1-round user alignment; never delegate) |
| Stack selection, `I00` skeleton, takeover audit, cross-module mechanisms, spikes | `engineering-foundation` | **Main Agent** owns `I00`, stack decisions & critical security/native contracts; offload heavy brownfield probes, call-graph scans & `$TEMP` spikes to `scripts/pi-delegate.mjs --role scout` / `--role verify` (`CPA/deepseek-flash`) |
| End-to-end slice implementation (DB + API + UI + tests), bug fixes, Stage 2 UI restyle | `feature-development` | **Main Agent** diagnoses root causes, writes surgical specs & audits `git diff`; offload coding/test-fix loops by tier (all `--thinking high`): single-file/tests → `--role fast` (`CPA/deepseek-flash`), multi-file slices & MCP work → `--role coder` (`CPA/qwen4-max`), Stage 2 fine visual/CSS geometry restyle, subtle async/native races, or 2-strike escalation → `--role deep` (`CPA/kimi-k3.1-pro`) with strict `--allow "<paths>"` |
| Stage 1 Ardot layout/visual redesign, standalone pure-UI design, or URL visual+motion replication | `ui-design` | **Main Agent** owns Round 1 style-card selection & user gates; execute Round 2 Ardot builds, Mode B URL probes & Mode C continuation via Main Agent MCP or `scripts/pi-delegate.mjs --role coder` (`CPA/qwen4-max`, or `--role deep` for intricate visual/URL replication) `--use-skill ui-design` when `ardot-design` is mounted in Pi's `pi-mcp-adapter` |
| Iteration close verification, Stage 2 UI audit, hard bug repro, pre-release check | `verification-acceptance` | Offload CLI test/build/smoke runs & log triage to `scripts/pi-delegate.mjs --role verify` (`CPA/deepseek-flash`, zero repo writes); pair with host built-in `browser` subagent only when live WebView UI interaction is required; **Main Agent** verifies evidence before closing |

### Lead-Orchestrator & Pi Worker Handshake Contract
- **IQ Floor & Single-Writer Ledger Rule**: **Only the Main Agent** diagnoses ambiguous bugs, designs cross-module contracts, reviews `git diff` line-by-line, and writes `PROGRESS.md`, `.devflow/{STATE,BACKLOG,LOG}.md`, and `AGENTS.md`. Never spawn custom Gemini host subagents (`.agents/agents/` stays absent).
- **Single-Layer Execution (No 3-Tier Nesting, Full MCP & Skills Kept)**: Always invoke `pi` via `<project-control-dir>/scripts/pi-delegate.mjs`. It enforces `.pi/settings.json` non-Gemini models (`CPA/deepseek-flash`, `CPA/qwen4-max`, `CPA/kimi-k3.1-pro` — all unified at `--thinking high`), passes `--exclude-tools subagent*,contact_supervisor,bg_wait` to prevent nested `pi-subagents` spawning while keeping `pi-mcp-adapter`, `pi-web-access`, and global + project skills active, and hashes `git status` before/after to block unauthorized file edits.
- **Surgical Spec Briefs (`--prompt-file $TEMP/pi-brief.md`)**: Pass (1) concrete objective, (2) exact target file paths, signatures & invariants, (3) relevant `AGENTS.md ## Pitfalls & Guardrails` bullets, (4) explicit `--allow "<paths>"`, and (5) exact test command + observable DoD — never paste full chat history or vague PRD prose.
- **Graceful Fallback**: If `pi` CLI or `CPA` endpoint is unreachable in a given environment, execute the target `SKILL.md` directly in the Main Agent under the same file boundaries.

### Ongoing Iteration Triage (Zero File Sprawl & Continuation Lock)
- **New Features (3 Sizes — once `docs/ui/design-spec.md` is `confirmed`, NEVER re-run Round 1 style exploration)**:
  - **Small** (reuses existing components/tokens, e.g., new filter/menu action): No Ardot step; 1 slice in `feature-development` (**must read `docs/ui/design-spec.md` first** to match locked typography, 3-step tints, spacing, and Lucide `1.75px` icons).
  - **Medium** (alters layout/flow of an existing screen): Update `docs/prd.md` in place → prototype logic + update original Frame in Ardot via `ui-design` Mode C Continuation Lock (`docs/ui/design-spec.md` & `screens/` overwritten) → ⏸ user confirms → Stage 2 3-step restyle.
  - **Large** (new standalone module/page group): Add `Fxx` to `PROGRESS.md` + rules to `docs/prd.md` (and `docs/specs.md` if >30 lines of state rules) → prototype logic + `ui-design` Mode C Continuation Lock (cloning confirmed App Shell & `00 · Design System` baseline, never reinventing style) → ⏸ user confirms → Stage 2 restyle.
- **Bugs (3 Root Causes — NEVER create `bugs/` files)**:
  1. **Code / Responsive / Motion Bug**: Repro/failing test first → fix → full test suite green. Blocker = `[Fix]` slice in `STATE.md`; non-blocking = `BACKLOG.md` (or `STATE.md ## Unplanned` if user asked to fix immediately).
  2. **Product Rule Gap**: Clarify → update `docs/prd.md` in place + `LOG.md` → fix code & test.
  3. **UI Structure Defect**: If real data breaks layout or flow confuses users, fix original Frame in Ardot and confirm with user before rewriting DOM.
- **UI / Copy Tweaks (U0 / U1 / U2)**:
  - **U0 Micro-tweak** (single element size/gap/color/wording; no token, shared component, layout, or business meaning change): Merge into 1 line per page/day in `STATE.md ## Unplanned`.
  - **U1 Minor adjustment** (token value, shared component, add/move control, responsive fix, copy altering business rule): `STATE.md ## Unplanned` + 1-line note in `docs/ui/design-spec.md` (plus `docs/prd.md` if rule changed).
  - **U2 Structural change** (layout, hierarchy, interaction flow): Treat as Medium feature above (Ardot Frame update + user confirmation).
- **Acceptance Rejection & Rework**: Reopen original slice to `[~]` in `STATE.md` (or overwrite original `Unplanned` line). Overwrite a single `rework` status block each round; once accepted, compress into `symptom -> root cause -> dead end -> fix & verification`.
- **Dangling Iteration Auto-Heal**: If all planned slices in `STATE.md` are `[x]` when new feature/stage work arrives, spend 30 seconds archiving the closed iteration summary to `LOG.md` and resetting `STATE.md` to `I(x+1)` before adding new slices.

## 7. Pitfall Memory Architecture (`AGENTS.md` vs. Skills)

- **Project-specific pitfalls MUST live in target repo root `AGENTS.md` (`## Pitfalls & Guardrails`)**, NOT inside `.agents/skills/`:
  - **Why**: `AGENTS.md` is an Always-On workspace rule automatically injected into every turn and ad-hoc task, whereas skills load progressively on demand and are shared across unrelated projects.
  - **When to write (Immediate Trigger)**: Whenever any task hits ≥2 failed attempts on an env/framework/DB/test trap, uncovers a non-obvious repo constraint, or resolves user acceptance rework — append/update 1 rule in `AGENTS.md` **before replying** (do not wait for iteration close).
  - **Format & Cap**: `- [Scope] Imperative Do/Never -> Root Cause (Iter)`. Keep ≤25 active high-leverage entries; prefer codifying preventable traps into scripts/linters/tests first, then pruning obsolete notes into `.devflow/LOG.md`.

## 8. Fixed Directory Constitution & User Reporting

```text
<project-root>/
├── PROGRESS.md               # [Human · Chinese] One-glance dashboard (≤80 lines, updated in place)
├── AGENTS.md                 # [AI · Always-On] Gatekeeper, commands, path map, Pitfalls & Guardrails (≤150 lines)
├── .devflow/                 # [AI · Control Plane] Strictly 3 living files: STATE.md, BACKLOG.md, LOG.md
└── docs/                     # [Living Specs] prd.md (Human Chinese), specs.md (AI), ui/{design-spec.md, tokens.css, motion-preview.html, screens/*.png}
```
- **Strictly Forbidden**: `-v2` / dated file copies, `docs/bugs/`, `docs/changes/`, `reports/`, `screenshots/`, Ardot raw `<nodeId>-<timestamp>` filenames, or logging progress only in private tool folders (`.claude/`, `.workbuddy/`).
- **User Report Format (Chinese)**: Every delivery or status reply states concisely: (1) 已完成内容与体验入口（含计划外改动/返工结论）, (2) `PROGRESS.md` 功能进度变化, (3) 需要你决定的事项（无则写"无"）, (4) 下一步。

## References & Templates

- [lifecycle-and-takeover.md](references/lifecycle-and-takeover.md): Greenfield `I00`, Brownfield Takeover (Tracks A/B/C), Slice DoD, Iteration Close & State Compaction, Parallel Worktrees.
- [migration.md](references/migration.md): Upgrading legacy `.ai-workflow/` (v1) or `.devflow/iterations/` (v2) projects.
- `scripts/pi-delegate.mjs`: Portable single-layer Pi worker dispatcher (`scout` / `verify` / `fast` / `coder` / `deep`, unified `high` thinking, non-Gemini CPA model guard, git write-scope hash check, `--init-pi-settings`).
- `assets/templates/`: `PROGRESS.md`, `AGENTS.md`, `STATE.md`, `BACKLOG.md`, `LOG.md`, `pi-settings.json`.
