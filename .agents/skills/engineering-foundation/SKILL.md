---
name: engineering-foundation
description: >-
  Establish or evolve technical baseline: greenfield stack selection and runnable walking skeleton (I00), brownfield architecture audit and regression safety net, cross-cutting mechanisms (auth, sync, storage, packaging), timeboxed technical spikes, and multi-step refactors. Routine feature slices belong to feature-development.
---

# Engineering Foundation

Architecture exists to **make subsequent slices faster and less error-prone**, not to add ceremony or layers. Choose the simplest stack capable of delivering `docs/prd.md`.

## 1. When to Invoke

- **Greenfield `I00`**: Stack selection + runnable walking skeleton.
- **Brownfield Takeover**: Missing reliable boot/test commands, unmapped architecture, or pre-UI-overhaul safety net.
- **Cross-Cutting Capability**: Auth, real-time sync, file storage, plugin runtime, desktop packaging, multi-tenancy.
- **Technical Spike / Major Refactor**: Proving an unverified technical constraint or executing a multi-slice migration.

Skip this skill if a task fits cleanly inside the existing architecture as a single `feature-development` slice.

## 2. Stack Selection (Only When Undecided or Blocked)

Evaluate **2–3 genuinely viable candidates** across 6 dimensions (do not invent strawman options; stack choice is a Tier-3 "Must-Ask" user decision presented in Chinese in one batch):
1. **Device & Platform Fit**: Target OS/browser/CLI/native capabilities vs. PRD requirements.
2. **Data, Auth & Offline**: Storage engine, persistence/sync model, privacy & access boundaries.
3. **Runtime & Delivery**: Bundle/binary footprint, startup latency, deployment/packaging & rollback path.
4. **Existing Assets**: User preferences, existing repo code, migration cost.
5. **Ecosystem Health**: Active maintenance, license compatibility, agent familiarity, minimal moving parts (default to monolith, mainstream docs, single repo; avoid premature microservices/queues).
6. **UI Token Readiness (GUI projects only)**: Select a component library (for fast Phase 1 defaults) + CSS variable token styling (`tokens.css`) so Phase 2 Ardot restyling requires zero logic rewrites. For CLI/API/SDK projects, set `ui_mode: none` in `.devflow/STATE.md`.

## 3. Greenfield Walking Skeleton (`I00` Deliverables)

Everything in `I00` must **actually execute**:
1. **1-Command Startup** + **1 End-to-End Thin Path** (e.g., UI → API → DB → rendered state, or CLI arg → core handler → stdout).
2. **Runnable Test Harness**: Unit/API runner + ≥1 smoke test (add Playwright/E2E smoke for GUI apps).
3. **Design Tokens File (GUI apps)**: Semantic CSS variables (`--color-*`, `--space-*`, `--radius-*`, `--font-*`, `--shadow-*`) wired to component themes.
4. **Repo Hygiene**: `.gitignore`, `.env.example` (never commit real secrets).
5. **AI Documentation & Gatekeeper Implantation**:
   - Write `docs/specs.md` (compact AI-facing stack summary, module boundaries, data schema, runtime/deploy contract).
   - **Generate root `AGENTS.md` strictly from `../project-control/assets/templates/AGENTS.md`** — keep `## Gatekeeper Protocol`, `## Lead-Orchestrator & Pi Worker Protocol` (resolving `pi-delegate.mjs` to repo `.agents/skills/project-control/scripts/pi-delegate.mjs` or the global skill directory), and `## Pitfalls & Guardrails` intact, filled with verified commands and paths, and run `node <resolved-pi-delegate.mjs> --init-pi-settings` to write `.pi/settings.json`. **Never hand-write a stripped-down `AGENTS.md`.**
   - Log stack decisions in `.devflow/LOG.md`.

## 4. Brownfield Audit & Pre-Restyle Safety Net

1. **Read-Only Probe + Real Boot**: Inspect manifests, entrypoints, routes, and schemas (offloading wide read-only scans to `pi-delegate.mjs --role scout` when helpful); run start and test commands. Merge `## Gatekeeper Protocol`, `## Lead-Orchestrator & Pi Worker Protocol`, and `## Pitfalls & Guardrails` into root `AGENTS.md` while preserving valid repo conventions, and run `node <resolved-pi-delegate.mjs> --init-pi-settings`. Document current architecture in `docs/specs.md` (never move source directories or swap frameworks unprompted). Park legacy debt and pre-existing broken test baselines in `.devflow/BACKLOG.md` + `AGENTS.md ## Pitfalls & Guardrails`.
2. **Track A UI Overhaul Safety Net**: Before rewriting legacy DOM against a new Ardot design, add minimal core API/flow smoke tests and a `tokens.css` bridge (container-scoped if migrating page-by-page) so business behavior cannot silently regress.

## 5. Spikes, Refactors & Rollback Discipline

- **Timeboxed Spikes**: Prove a concrete hypothesis (`Can library X do Y in environment Z?`) in isolated/throwaway code before mutating `docs/specs.md` or main code.
- **Rollback Hygiene**: If a technical experiment or dependency fails and is reverted, clean `docs/specs.md` to match working code, log the rejected option in `.devflow/LOG.md`, and immediately record the technical trap in `AGENTS.md ## Pitfalls & Guardrails` so future sessions never retry it.
- **Incremental Refactors**: Protect behavior with tests first; split large refactors into `.devflow/BACKLOG.md` slices (max 1 per iteration), keeping external behavior green at every step.
