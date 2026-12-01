# {{Project Name}} — Agent Workspace Contract

{{One-line technical summary: stack, runtime form, core domain}}

## Gatekeeper Protocol (Always-On · Mandatory Before Every Reply)

1. **Reconcile Before Acting**:
   - Read `.devflow/STATE.md` before modifying code or answering status queries. Compare `baseline` git hash with `git status -sb` and `git log <baseline>..HEAD --oneline`; reconcile any unlogged commits/edits first.
   - **Auto-Heal Dangling Iterations**: If all planned slices in `STATE.md` are `[x]` when new feature/stage work arrives, archive a 1-line summary to `.devflow/LOG.md` and reset `STATE.md` to the next iteration before adding work.
   - **Stage 1 UI Hard Gate**: When `ui_mode` is `ardot`, NEVER begin Stage 2 frontend UI restyle until the user explicitly confirms both Round 1 direction (`awaiting-ui-direction`) and Round 2 final Ardot design & motion sandbox (`gate: awaiting-ui-confirm` cleared and logged in `.devflow/LOG.md`). Once `docs/ui/design-spec.md` is `confirmed`, all subsequent UI slices MUST read and inherit its locked Visual Constitution & Motion Spec without reinventing styles.
2. **In-Place Truth Sync (Zero File Sprawl)**:
   - **Feature / Scope change**: Update `STATE.md` slice card + `PROGRESS.md` (Chinese). Update `docs/prd.md` (Chinese) in place if user flows or business rules changed.
   - **Bug fix**: Regressions inside an unfinished slice are fixed inline; blockers on delivered features add a `[Fix]` slice in `STATE.md`; non-blocking bugs go to `.devflow/BACKLOG.md` (or `STATE.md ## Unplanned` if user asked to fix immediately). Never create bug report files.
   - **UI / Copy tweaks**: **U0** (single-element spacing/size/color/typo, no token/shared-component/layout/meaning change) → merge 1 line per page/day in `STATE.md ## Unplanned`. **U1** (token, shared component, control add/move, responsive fix, rule-changing copy) → `Unplanned` + 1-line note in `docs/ui/design-spec.md` (+ `docs/prd.md` if rule changed). **U2** (layout/hierarchy/flow restructure) → update original Frame in Ardot + user confirmation before rewriting DOM.
   - **Architecture / Stack / Dependency / Rollback**: Append decision to `.devflow/LOG.md`, update `docs/specs.md` in place, and update `## Commands` below if scripts changed. On reverted experiments, restore `docs/` & `PROGRESS.md` to match code.
   - **Acceptance Rework**: Reopen slice to `[~]` in `STATE.md` and overwrite a single `rework` block each round; once accepted, compress to `symptom -> root cause -> dead end -> fix & check`. Stop after 3 failed attempts (3-Strike Rule) and offer options.
   - Refresh `STATE.md` `baseline` (`git rev-parse --short HEAD`, append `+dirty` if uncommitted) before every delivery. Never log state solely in private tool dirs (`.claude/`, `.workbuddy/`).
3. **Immediate Pitfall Capture**:
   - Whenever you hit ≥2 failed attempts on an env/framework/DB/API/test trap, resolve acceptance rework, or discover a hidden repo invariant, immediately add or refine 1 actionable rule under `## Pitfalls & Guardrails` below before replying.

## Commands (Verified)

| Action | Command | Notes |
|---|---|---|
| Install | `{{pnpm install}}` | |
| Dev | `{{pnpm dev}}` | `{{http://localhost:3000}}` |
| Test | `{{pnpm test}}` | Unit / API integration |
| E2E / Smoke | `{{pnpm test:e2e}}` | Output artifacts to `$TEMP` |
| Build | `{{pnpm build}}` | |

## Layout & Truth Map

- Human Dashboard (Chinese): `PROGRESS.md` · Product Spec (Chinese): `docs/prd.md`
- AI Control Plane: `.devflow/STATE.md` (active workbench) · `.devflow/BACKLOG.md` · `.devflow/LOG.md`
- Technical Specs & Schema: `docs/specs.md`
- Source & Tests: `{{src/, public/assets/, tests/}}`
- Design & Tokens (if GUI): `{{src/styles/tokens.css}}` · `docs/ui/design-spec.md` · `docs/ui/motion-preview.html` · Ardot `{{fileUrl or none}}`

## Project Rules

- {{Repo-specific architectural constraints only, e.g., All UI colors/spacing must reference semantic CSS variables in `src/styles/tokens.css`; never edit generated migration files}}

## Pitfalls & Guardrails

<!-- Actionable project memory read automatically every turn. Format: `- [Scope] Do / Never do -> Root cause (Iter)`. Keep <= 25 high-leverage entries; codify in scripts/tests where possible and prune obsolete entries. -->
- {{e.g., `[Test/Win]` Run `pnpm exec playwright install chromium` once before E2E -> fresh clone lacks browser binary (`I00`)}}
