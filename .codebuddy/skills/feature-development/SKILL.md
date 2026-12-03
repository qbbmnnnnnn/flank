---
name: feature-development
description: >-
  Implement vertical slices end-to-end (schema, backend/API, frontend UI, automated tests), fix bugs, and execute confirmed Stage 2 frontend UI restyles. Use whenever writing or modifying application code to deliver a user-observable increment.
---

# Feature Development

Turn a slice into a **genuinely working user increment** from data layer to interface, verify it in real runtime, sync project truth, and stop.

## 1. Inputs & End-to-End Slice Loop

Read the active slice in `.devflow/STATE.md` and root `AGENTS.md` (commands, paths, rules, `Pitfalls & Guardrails`). Read `docs/prd.md`, `docs/specs.md`, and target source files on demand — **and ALWAYS read `docs/ui/design-spec.md` before touching any frontend UI in a project whose design spec is `confirmed`**, inheriting its locked `60-30-10` tint roles, bundled/webfont pairings, spacing/radius scales, Lucide `1.75px` iconography, and motion tokens rather than improvising styles. Never scan the entire repository for one slice.

1. **Locate & Reuse**: Find existing routes, models, shared components/hooks, and tests before creating new ones.
2. **Wire Thinnest Vertical Path**: Schema/storage → backend logic/API → UI/CLI → observable output. Make the main path work before edge cases.
3. **Complete Slice Acceptance**: Add required validation errors, empty/loading states, and permission checks from `accept`. Park out-of-scope ideas in `.devflow/BACKLOG.md`.
4. **Verify (Automated + Real Runtime)**:
   - Write ≥1 targeted test matching slice risk: pure logic → unit test; API/auth/persistence → integration test on isolated DB; cross-page user flow → E2E (`data-testid`); schema change → clean migration run.
   - Run the full test suite (respecting any pre-existing parked failures noted in `AGENTS.md`); fix anything broken by this slice.
   - **GUI slices**: Check port listeners first (never kill unknown processes), boot the app, and walk the acceptance flow in a real browser across desktop (`1280–1440px`) and mobile (`~375px`) widths.
5. **Sync Truth & Report (Mandatory Before Every Delivery)**:
   - Execute `AGENTS.md ## Gatekeeper Protocol`: update `.devflow/STATE.md` (`[x]`, `Unplanned`, or compressed `rework` block + `baseline` hash), `docs/PROGRESS.md` (Chinese), `docs/prd.md` / `docs/specs.md` (Chinese with exact technical identifiers) if contracts changed, and immediately append any ≥2-retry trap or rework lesson to `AGENTS.md ## Pitfalls & Guardrails`.
   - Report to the user in Chinese: what changed, runnable entry/steps, tests executed, assumptions made.

## 2. Two-Phase Frontend Discipline (GUI Projects)

### Phase 1: Functional Prototype (Fast, Clean, Restyle-Ready — When No Confirmed Design Exists Yet)
Goal: **100% working business flows and states, zero premature visual styling** (Note: If `ui_mode` is `ardot-existing` and `docs/ui/design-spec.md` was already extracted via `ui-design` Mode D from a pre-existing user `.ardot` file, **skip throwaway Phase 1 styling** and build vertical slices directly using the locked `tokens.css`, App Shell geometry, and Phase 2 fidelity rules below).
- **Semantic CSS Tokens Only**: Reference `tokens.css` variables (`--color-bg`, `--color-surface`, `--color-text`, `--color-text-muted`, `--color-primary`, `--color-border`, `--color-danger`, `--space-1..8`, `--radius-sm/md/lg`, `--font-size-*`) mapped to component library themes. **Never hardcode hex colors or magic pixel spacing.**
- **Default Component Library**: Use standard library buttons, inputs, tables, dialogs, and icons consistently. Separate data-fetching hooks/services from presentational components so Phase 2 only touches views.
- **Complete Reachable States**: Every data view implements `loading`, `empty` (with action), and `error` (with retry); forms preserve input on failure and disable duplicate submit while pending. Ensure states are reachable for E2E and Ardot capture.
- **Stable Selectors & Accessibility**: Add `data-testid` on page roots, sections, interactive controls, and overlays (`data-state="open|closed"` or `aria-expanded`). Keep keyboard focus/Esc working, `min-width: 0` on flex/grid children, and zero horizontal overflow.

### Phase 2: Confirmed UI Restyle (3-Step Pipeline)
**Hard Prerequisite**: User has explicitly confirmed `docs/ui/design-spec.md` (logged in `.devflow/LOG.md`) — or `ui_mode` is `external`. Follow [ui-restyle.md](references/ui-restyle.md) strictly in order: (1) Ardot MCP static reproduction → (2) Enter/Click/Switch motion pass → (3) 5-viewport responsive pass.

## 3. Backend, Data & Security Guardrails

- **Trust Boundaries**: Validate all external inputs at runtime (request body/query/params/headers, env vars, webhook/queue payloads, 3rd-party API responses, uploaded files) via schema. TypeScript types alone are not validation.
- **Authorization Order**: Verify (1) identity → (2) tenant/workspace membership → (3) role permission → (4) row/resource ownership (including batch/nested IDs) → (5) no existence leakage in error responses.
- **Transactions & External I/O**: Wrap atomic business writes in DB transactions; keep slow external HTTP/LLM calls outside transactions with explicit timeouts and idempotency guards where retries occur.
- **Errors & Privacy**: Map internal/DB errors to stable error codes; never expose SQL, stack traces, or file paths to clients. Never log secrets, tokens, cookies, passwords, or raw PII.
- **Migrations**: Always add new migration files (never edit applied migrations; never hide prod data fixes in app startup). For high-risk/large tables, split into `expand → backfill → switch → contract`. **Ask the user first** before any destructive column drop, truncation, or irreversible data transform; never write fake lossy down-migrations.

## 4. Bug Triage, Rework & Repo Hygiene

- **3-Way Bug Triage**:
  1. *Implementation / Responsive / Motion Bug*: Failing test or repro first → root-cause fix → full suite green (touch neither `prd.md` nor UI spec).
  2. *Product Rule Gap*: Align rule first, update `docs/prd.md` in place + `.devflow/LOG.md`, then code + test.
  3. *UI Layout Defect*: U0/U1 tweaks adapt in place per `AGENTS.md`; if real data breaks layout structure (U2), hand back to `ui-design` to revise the Ardot Frame and confirm with the user before rewriting DOM.
- **3-Strike Rule**: Stop after 3 failed attempts on the same issue; document findings in `.devflow/STATE.md` and pivot or present options.
- **Zero Repo Garbage**: Direct test traces, screenshots, logs, and temp DBs to `$TEMP` or `.gitignore`d paths — never create `reports/` or `screenshots/` folders in the workspace.
