# STATE

baseline: {{git_short_hash_or_none}} | iter: {{I01}} | track: {{two-stage-gui | existing-design-gui | headless | takeover-A | takeover-B | takeover-C | patch}} | ui_mode: {{ardot | ardot-existing | external | none}} | gate: {{none | awaiting-prd | awaiting-ui-direction | awaiting-ui-confirm | awaiting-intake-confirm | awaiting-ardot | blocked:<reason>}} | updated: {{YYYY-MM-DD}}

## ActiveIteration
goal: {{Single observable outcome for this iteration}}

### Slices
- [x] S01 {{Completed slice title}} ({{F01}}) -> `{{key/files/touched}}`, verified via `{{test cmd}}`
- [~] S02 {{Active slice title}} ({{F01}})
  - accept: {{2-4 observable behaviors + key failure/empty state}}
  - out: {{explicit exclusions}}
  - state: {{current progress or blocker}}
  - next: {{exact first action on resume}}
  <!-- If rejected by user during acceptance, maintain ONE overwritten rework block here; compress on pass:
  - rework (round N · in-progress | passed MM-DD): symptom -> root cause -> dead end to avoid -> fix & verification
  -->
- [ ] S03 {{Next slice title}} ({{F02}})
  - accept: {{observable criteria}}

## Unplanned
<!-- U0/U1 UI tweaks (merge U0 by page/day) & minor non-blocking fixes requested inline. Overwrite line on rework. -->
- {{none}}
