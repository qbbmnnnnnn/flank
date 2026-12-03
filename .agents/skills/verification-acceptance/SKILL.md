---
name: verification-acceptance
description: >-
  Independently verify iteration demo readiness, audit Stage 2 Ardot UI restyles across fidelity/motion/viewports, reproduce hard bugs, and run pre-release checks. Read-only on application business code; never fabricates unexecuted checks.
---

# Verification & Acceptance

Goal: **Prove in real runtime that what is handed to the user actually works**, catching regressions and false positives before the user sees them, with zero report bloat.

## 1. Four Verification Scenarios

| Scenario | Core Actions | Where Results Go |
|---|---|---|
| **Iteration Close** | Boot app → run full test suite → walk end-to-end user demo & failure paths in real browser/CLI → write runnable demo guide | `docs/PROGRESS.md` (`🚀 快速体验`, Chinese) + `.devflow/STATE.md` / `LOG.md` |
| **Stage 2 UI Restyle Audit** | Full functional regression + 4-dimension browser audit against `docs/ui/design-spec.md` & `docs/ui/screens/*` | Blockers → `[Fix]` slice in `STATE.md`; minor polish → `BACKLOG.md` |
| **Hard Bug Reproduction** | Isolate minimal deterministic repro steps, environment conditions, and boundary evidence (never guess fixes) | Active slice / `[Fix]` card in `.devflow/STATE.md` |
| **Pre-Release Check** | Production `build` + prod-mode boot smoke + clean DB + upgrade migration run + auth/isolation check + `.env.example` completeness | `.devflow/STATE.md` + Chinese readiness report to user |

## 2. Iteration Close Verification Loop

1. **Environment & Port Safety**: Check `AGENTS.md` commands and active ports; never kill unknown processes — verify ownership or boot the current revision on an isolated port.
2. **Automated Suite & False-Positive Check**: Run unit, API, and E2E suites; record exact commands and pass/fail counts. **Guard against false positives**: verify exit code `0` did not match `0` tests or silently `.skip` critical assertions.
3. **Real End-to-End Walkthrough (Evidence Matched to Risk)**:
   - `build` passing ≠ logic works; HTTP `200` ≠ UI updates or data persists.
   - Walk the iteration's user flows in a real browser/CLI, **reload the page to prove persistence**, trigger key error states (confirm user input is not wiped and submit buttons recover from loading), check auth isolation (unauthenticated + cross-user access), and watch console/network errors.
4. **Strict Triage**:
   - **Blocker** (boot/build failure, broken demo path, failed slice `accept` rule, data loss/leak): Return to `project-control` / `feature-development` as an immediate `[Fix]` slice in `.devflow/STATE.md`, then re-verify.
   - **Non-Blocking** (minor edge visual nit, secondary UX idea, unrelated legacy quirk): Add 1 line to `.devflow/BACKLOG.md` parking lot; **never stall iteration progress**.
5. **Sync Dashboard & Lessons**: Update `docs/PROGRESS.md` (`🚀 快速体验` in concise Chinese + `🗺️ 功能进展`), refresh `.devflow/STATE.md` `baseline`, and promote any recurring trap to `AGENTS.md ## Pitfalls & Guardrails`.

## 3. Four-Dimension UI Restyle Audit

1. **Zero Functional Regression**: Existing tests pass, `data-testid` selectors match, forms/routes/empty/error/loading states work.
2. **Static Visual, Font & Media Fidelity**: Compare real browser at reference viewport against `docs/ui/screens/00-design-system.png` and `docs/ui/screens/*.png` (plus `docs/ui/design-spec.md` `U1` notes — intentional user-requested `U0/U1` tweaks are valid, not drift). Verify `60-30-10` + 3-step tint tokens, **real custom CJK/Latin font loading** (no silent fallback to OS default fonts), uniform **Lucide `1.75px` icons**, WCAG AA contrast, `tabular-nums` alignment, and **100% loaded images (`img.complete && img.naturalWidth > 0`, zero broken URLs)**.
3. **Motion Parity**: Compare mount reveals, hover/press feedback, sliding tabs, modals/drawers, and **rapid repeated clicks/tab switches** against `docs/ui/design-spec.md ## 2. Motion & Micro-Interaction Spec` (and `docs/ui/motion-preview.html` when present); verify smooth interruption, no stuck overlay masks, and full usability under `prefers-reduced-motion: reduce`.
4. **Multi-Viewport Responsiveness**: Test `1440px`, `1280px`, `768px`, and `390px`/`375px` widths — confirm zero unintended horizontal scroll, `≥44×44px` mobile tap targets, zero clipped/unreachable modal buttons, and **no `zoom`, root `transform: scale()`, or global `overflow: hidden` hacks**.

## 4. Boundaries & Repo Hygiene

- **Replay Honesty**: Never report an unexecuted command as passed or a mocked check as real DB verification.
- **Read-Only on App Code**: Verification diagnoses and proves facts; `feature-development` edits business code.
- **Zero Repo Garbage & Secret Redaction**: Direct all Playwright outputs, temp screenshots, traces, and temp DBs to `$TEMP`. Never create `reports/`, `evidence/`, or `screenshots/` in the repo, and never write secrets, tokens, cookies, or PII into any file.
