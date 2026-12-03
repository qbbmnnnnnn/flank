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

## Lead-Orchestrator & Pi Worker Protocol (IQ Floor + Token Economy)

1. **Main Agent Owns Architecture & Final Sign-Off (IQ Floor)**:
   - **Main Agent only**: User requirement/PRD alignment, stack & schema decisions, root-cause diagnosis, surgical implementation specs (target files, function contracts, invariants, relevant `Pitfalls & Guardrails`), line-by-line `git diff` review, and **all** edits to `PROGRESS.md`, `AGENTS.md`, and `.devflow/{STATE,BACKLOG,LOG}.md`.
2. **Single-Layer Pi Worker Delegation (Zero Gemini Subagent Spend · Unified `high` Thinking)**:
   - Never invoke custom host subagents for repo audit, coding, or CLI verification (reserve host built-in `browser` subagent strictly for interactive WebView/UI pages).
   - Offload token-heavy exploration, slice coding, and compile/test-fix loops to headless single-layer `pi` via `{{node .agents/skills/project-control/scripts/pi-delegate.mjs}}` (locks `.pi/settings.json` to `CPA/deepseek-flash`, `CPA/qwen4-max`, `CPA/kimi-k3.1-pro` all at `--thinking high`, strips `subagent*` tools to block 3-tier nesting, and preserves `pi-mcp-adapter`, `pi-web-access`, and global/project skills):
     - **Read-only recon / audit (`scout`)**: `{{node .agents/skills/project-control/scripts/pi-delegate.mjs}} --role scout --prompt-file <$TEMP/brief.md>` (`CPA/deepseek-flash`)
     - **Read-only test / build probe (`verify`)**: `{{node .agents/skills/project-control/scripts/pi-delegate.mjs}} --role verify --prompt-file <$TEMP/brief.md>` (`CPA/deepseek-flash`)
     - **Single-file routine edits / unit tests (`fast`)**: `{{node .agents/skills/project-control/scripts/pi-delegate.mjs}} --role fast --allow "<paths>" --prompt-file <$TEMP/brief.md>` (`CPA/deepseek-flash`)
     - **Multi-file vertical slice / MCP / standard complex code (`coder`)**: `{{node .agents/skills/project-control/scripts/pi-delegate.mjs}} --role coder --allow "<paths>" [--use-skill <name>] --prompt-file <$TEMP/brief.md>` (`CPA/qwen4-max`)
     - **Stage 2 fine visual/CSS geometry restyle / subtle async-native races / 2-strike escalation (`deep`)**: `{{node .agents/skills/project-control/scripts/pi-delegate.mjs}} --role deep --allow "<paths>" [--use-skill <name>] [--file <img/doc>] --prompt-file <$TEMP/brief.md>` (`CPA/kimi-k3.1-pro`)
3. **Mandatory Post-Worker Audit**:
   - After every `fast` / `coder` / `deep` run, confirm `[pi-delegate]` reported zero scope violations, inspect `git diff` against the surgical spec, and verify test counts before updating `.devflow/STATE.md` or `PROGRESS.md`.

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
