# {{Project Name}} — Agent Workspace Contract

{{One-line technical summary: stack, runtime form, core domain}}

## Gatekeeper Protocol (Always-On · Mandatory Before Every Reply)

1. **Reconcile Before Acting**:
   - Read `.devflow/STATE.md` before modifying code or answering status queries. Compare `baseline` git hash with `git status -sb` and `git log <baseline>..HEAD --oneline`; reconcile any unlogged commits/edits first.
   - **Auto-Heal Dangling Iterations**: If all planned slices in `STATE.md` are `[x]` when new feature/stage work arrives, archive a 1-line summary to `.devflow/LOG.md` and reset `STATE.md` to the next iteration before adding work.
   - **UI Design Gate**: When `ui_mode` is `ardot`, NEVER begin Stage 2 frontend UI restyle until the user confirms Round 1 direction (`awaiting-ui-direction`) and Round 2 final Ardot design & motion sandbox (`awaiting-ui-confirm` cleared in `LOG.md`). When `ui_mode` is `ardot-existing` (pre-existing user `.ardot` file), keep `.ardot` read-only by default and build directly on extracted `docs/ui/tokens.css` + `docs/ui/design-spec.md`. Once `design-spec.md` is `confirmed`, all subsequent UI slices inherit its locked Visual Constitution & Motion Spec.
2. **In-Place Truth Sync (Zero File Sprawl)**:
   - **Feature / Scope change**: Update `.devflow/STATE.md` + `docs/PROGRESS.md` (Chinese), and update `docs/prd.md` (Chinese) in place if user flows or business rules changed.
   - **Bug fix**: Fix unfinished-slice regressions inline; delivered-feature blockers add a `[Fix]` slice in `STATE.md`; non-blockers go to `.devflow/BACKLOG.md` (or `STATE.md ## Unplanned` if requested immediately). Never create standalone bug files.
   - **UI / Copy tweaks**: **U0** (single-element size/gap/color/wording; no token, shared component, layout, or rule change) → merge 1 line per page/day in `STATE.md ## Unplanned`. **U1** (token, shared component, control add/move, responsive fix, rule-changing copy) → `Unplanned` + 1-line note in `docs/ui/design-spec.md` (+ `docs/prd.md` if rule changed). **U2** (layout/hierarchy/flow restructure) → update Ardot Frame + user confirmation before rewriting DOM.
   - **Architecture / Stack / Rollback**: Log decision in `.devflow/LOG.md`, update `docs/specs.md` (Chinese with exact code paths/identifiers) in place, and sync `## Commands` below. On reverted experiments, restore `docs/` to match working code.
   - **Acceptance Rework**: Reopen slice to `[~]` in `STATE.md` and overwrite a single `rework` block each round; on pass, compress to `symptom -> root cause -> dead end -> fix & check`. Stop after 3 failed attempts (3-Strike Rule) and offer options.
   - Refresh `STATE.md` `baseline` (`git rev-parse --short HEAD`, append `+dirty` if uncommitted) before every delivery. Never log state solely in private tool dirs (`.claude/`, `.workbuddy/`).
3. **Immediate Pitfall Capture**:
   - Whenever you hit ≥2 failed attempts on an env/framework/DB/API/test trap, resolve acceptance rework, or uncover a hidden repo invariant, append or refine 1 actionable rule under `## Pitfalls & Guardrails` before replying.

## Lead-Orchestrator & Harness-Adaptive Subagent Protocol

1. **Main Agent Owns Architecture & Final Sign-Off (IQ Floor & Single-Writer Ledger)**:
   - **Main Agent only**: PRD alignment, stack & schema decisions, ambiguous root-cause diagnosis, surgical briefs (objective, allowed target files, contracts/invariants, relevant `Pitfalls & Guardrails`, verification commands), line-by-line `git diff` review, and **all** edits to `docs/PROGRESS.md`, `AGENTS.md`, and `.devflow/{STATE.md, BACKLOG.md, LOG.md}`.
2. **Persistent Multi-Device & Multi-Harness Dispatch Registry (`.devflow/harnesses.json`)**:
   - Resolve active environment key `<hostname>:<os>:<harness>` (lowercase hostname + `win32|darwin|linux` + active harness ID such as `antigravity`, `claude-code`, `codex`, `cursor`, `windsurf`, `pi`).
   - **Reuse First, Probe & Verify Models**: If `.devflow/harnesses.json` already contains `profiles["<hostname>:<os>:<harness>"]` and its mapped tools & verified `model` selections match current session declarations, reuse that dispatch mapping directly. On a new device/harness (or when a role's `model` is unverified/edited), check declared subagent tools & valid `Model` enum options, run a 1-turn live read-only verification ping before setting `modelVerified: true`, and **upsert ONLY `profiles["<hostname>:<os>:<harness>"]`** — never overwrite or delete other entries. If a harness has no subagent tools (`nativeSubagents: false`), record `in-process-sequential` and run layered narrow reads, single-slice edits, and `$TEMP`-filtered test logs directly in Main Agent.
   - **Abstract Single-Layer Roles** (never spawn nested sub-subagents; execute trivial 1–2 file lookups/edits directly in Main Agent):
     - `scout`: read-only exploration, brownfield audit, and call-graph scan (zero repo writes);
     - `verify`: CLI test, build, and smoke execution & log triage (zero repo source writes, temp outputs to `$TEMP`);
     - `worker`: bounded code/test slice or UI restyle with an explicit file write allowlist;
     - `browser`: live WebView / browser UI walkthrough, responsive/motion check, or reference URL probe.
3. **Mandatory Post-Worker Audit**:
   - After every delegated `worker` run, inspect `git status -sb` and `git diff` against the permitted file allowlist and surgical brief, and verify test pass/fail counts before updating `.devflow/STATE.md` or `docs/PROGRESS.md`.

## Commands (Verified)

| Action | Command | Notes |
|---|---|---|
| Install | `{{verified install cmd}}` | |
| Dev | `{{verified dev cmd}}` | `{{http://localhost:3000}}` |
| Test | `{{verified test cmd}}` | Unit / API integration |
| E2E / Smoke | `{{verified e2e cmd}}` | Output artifacts to `$TEMP` |
| Build | `{{verified build cmd}}` | |

## Layout & Truth Map

- Human Docs (Chinese): `docs/PROGRESS.md` (10s dashboard) · `docs/prd.md` (product spec) · `docs/specs.md` (architecture, schema & contracts)
- AI Control Plane: `.devflow/STATE.md` · `.devflow/BACKLOG.md` · `.devflow/LOG.md` · `.devflow/harnesses.json`
- Source & Tests: `{{src/, public/assets/, tests/}}`
- Design & Tokens (if GUI): `{{src/styles/tokens.css}}` · `docs/ui/design-spec.md` · `docs/ui/motion-preview.html` · Ardot `{{fileUrl or none}}`

## Project Rules

- {{Repo-specific architectural constraints only, e.g., All UI colors/spacing must reference semantic CSS variables in `src/styles/tokens.css`; never edit generated migration files}}

## Pitfalls & Guardrails

<!-- Actionable project memory read automatically every turn. Format: `- [Scope] Do / Never do -> Root cause (Iter)`. Keep <= 25 high-leverage entries; codify in scripts/tests where possible and prune obsolete entries. -->
- {{e.g., `[Test/Win]` Reuse cached Playwright browser binary -> avoid unrequested multi-hundred-MB downloads (`I00`)}}
