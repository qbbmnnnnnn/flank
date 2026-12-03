---
name: product-planning
description: >-
  Converge ideas into a one-page living PRD (docs/prd.md), a feature map in docs/PROGRESS.md, and observable slice acceptance criteria; handle new feature requests, ambiguity affecting acceptance, and product pivots. Does not decide technical stack or implementation details.
---

# Product Planning

Answer three questions concisely: **who has what problem, which features ship first (MVP), and what observable behavior proves completion**.

## 1. Outputs & Language Contract (Only These Three)

1. **`docs/prd.md` — One-Page Living PRD** (≤120 lines, **written in Chinese** retaining clear English technical terms like `MVP`, `OAuth`, `Webhook`, `Local-First`):
   - Target user & concrete pain point (cite evidence or explicitly tag as `[假设]`).
   - Core user loops (3–5 loops, each: `进入 → 用户操作 → 系统反馈与结果 → 关键异常/恢复路径`).
   - Global business rules (permissions, data ownership/retention, irreversible action confirmation).
   - Scope boundary: `MVP` / `后续规划` / `明确不做`.
   - Observable success & failure signals.
2. **`docs/PROGRESS.md` (`## 🗺️ 功能进展`) — Feature Map** (**written in Chinese**):
   - 1 row per user capability ("用户可以…"), ordered with an explicit `MVP 交付线`. Granularity: 1 feature ≈ 2–6 vertical slices.
3. **Slice Acceptance Criteria** (written into `.devflow/STATE.md` when planning iterations):
   - 2–4 observable checks per slice (`precondition -> user action -> visible/persisted result`, plus critical failure handling).

## 2. 1-Round Start Threshold (Align Fast, Never Over-Interview)

- Accept casual, unstructured user ideas (even 1–2 sentences, or an already open `.ardot` design file).
- Ask **at most 1 multiple-choice round** (in Chinese, recommended option first) to lock **4 minimum anchors** (plus any conflicting business/status legends discovered if auditing an existing `.ardot` design):
  1. **Core Problem**: Who uses it and what exact pain it solves;
  2. **MVP Closed Loop**: Which 3–5 capabilities form the minimum usable first version;
  3. **Runtime Form**: Web / Mobile / Desktop / CLI-API, single-user local vs. multi-user auth;
  4. **Hard Boundaries**: Where data lives and what is explicitly out of scope.
- Once aligned, write `docs/prd.md` + `docs/PROGRESS.md` immediately for user start confirmation. Leave field-level schemas, minor edge states, and visual layout details to downstream skills under conservative reversible assumptions.

## 3. Product Quality Guardrails

- **Complete Closed Loop**: The first MVP loop must let a user enter → understand available action → submit input → see processing/result → continue, undo, or recover on failure (never clear user input on error; never trap state).
- **Observable Acceptance Only**: Ban unverifiable phrases (`功能正常`, `界面美观`, `体验流畅`, `性能优秀`). Every rule and signal must map to a testable state or user-visible outcome.
- **Challenge Gently, Respect Reversible Choices**: Flag broken loops, contradictory states, or privacy/data-loss risks with a recommendation; if the user insists on a safe, reversible trade-off, note it and proceed.
- **Stop Expanding**: Do not invent speculative future features, questionnaires, discussion drafts, or engineering task lists inside `docs/prd.md`.

## 4. Living Spec Discipline (Zero Sprawl)

- **Always Reflect Current Truth**: Edit `docs/prd.md` **in place** when rules or scope evolve. Never accumulate historical changelog prose ("Originally X, changed to Y in I03") inside `docs/prd.md`; log decision rationale in `.devflow/LOG.md`.
- **Prevent Bloat**: Keep `docs/prd.md` ≤120 lines. Small/medium additions update `docs/prd.md` in place; if an independent complex module requires >30 lines of state/rule tables, place the detailed rules in `docs/specs.md` (Chinese with exact technical identifiers) and link it in 1 line from `docs/prd.md`.
- **Rule-Gap Bugs**: When a bug exposes an undefined business edge case, add 1 clarifying rule in `docs/prd.md` in place.
- **Strictly Forbidden**: Creating `prd-v2.md`, `new-feature.md`, `docs/changes/`, or `docs/proposals/`. Sync `.devflow/STATE.md` and `docs/PROGRESS.md` per root `AGENTS.md`.
