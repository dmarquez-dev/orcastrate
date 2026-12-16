# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Four `--oc-mode-*` tokens at the frozen values; `TOKENS` additions only | T1 (C1, C2, C3) | covered | met (T1 C1, C2, C3 met, `reviews/T1.md`) |
| 2. 4.5:1 floor on the three tab surfaces, asserted from `tokens.css` | T1 (C8) | covered | met (T1 C8 met, reviewer-reproduced) |
| 3. Figures recorded beside the tokens and asserted | T1 (C5, C9, C10; instrument controls C12) | covered | met (T1 C5, C9, C10, C12 met, re-verified after revision round 1, `346b0c1`) |
| 4. Mode values distinct from each other, danger and every status | T1 (C11) | covered | met (T1 C11 met, reviewer-reproduced) |
| 5. The family equals the worded modes | T1 (C7) | covered | met (T1 C7 met, reviewer-reproduced) |
| 6. `data-mode` on the chip alone | T2 (C1) | covered | met (T2 C1 met, injected defect) |
| 7. Each mode's outline and word in its own token | T2 (C3) | covered | met (T2 C3 met, injected defect) |
| 8. One per-mode rule per worded mode, two properties each | T2 (C4, C7, C11) | covered | met (T2 C4, C7, C11 met) |
| 9. Four distinct tokens; no danger token on a mode chip | T2 (C5, C6) | covered | met (T2 C5, C6 met) |
| 10. Chip shape kept: hairline outline, transparent ground, bypass type | T2 (C8, C9) | covered | met (T2 C8, C9 met) |
| 11. Word, accessible name, title, role and class unchanged | T2 (C2) | covered | met (T2 C2 met) |
| 12. Bypass chip unchanged and newly pinned | T2 (C10) | covered | met (T2 C10 met, injected defect) |
| 13. Neutral-chip prose rewritten | T2 (C12, C13, C14) | covered | met (T2 C12, C13, C14 met) |
| 14. No shipped line cites a session, task id or `.sir/` path | T1 (C6), T2 (C16) | covered | met (T1 C6, T2 C16 met) |
| 15. Repo-wide typecheck and whole suite (207 files) | T2 (C17, C18, C19) | covered | met (T2 C17, C18, C19 met; C19: 207 files, 3462 tests passed) |
| 16. H1, the human check in the real app | none: Gate 3 human check | uncovered: D3 routed it to a Gate 3 human check, setup and prediction as DoD 16 words them | met: H1 passed at Gate 3, observed against `npm --prefix <worktree> run dev` (settled after approval; it should have been settled before) |
| 17. Gate 3 backlog edit removes the row this session closes | orchestrator (no task can own `.sir/backlog.md`) | uncovered: D3 gave it to the orchestrator at Gate 3. Evidence: `grep -c "Colour-code the Pod tab's mode chips" .sir/backlog.md` prints 0 in the records commit (1 at base). End state written as applied with the records commit, since the edit follows approval | met: `grep -c "Colour-code the Pod tab's mode chips" .sir/backlog.md` printed 0 after the Gate 3 edit (rendered `applied after approval` in the report) |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `--oc-mode-accept-edits` | T1 (`tokens.css:179`) | T2 (C3, via `var()` in `PodBar.module.css`) | covered; predicted `applied` (a token is read as data, never called) | applied: `var()` in `.modeBadge[data-mode='acceptEdits']`, `PodBar.module.css:243-244` at `f72bc09` (absent at base `5ae9c3b`); prediction confirmed |
| `--oc-mode-plan` | T1 (`tokens.css:180`) | T2 (C3, via `var()` in `PodBar.module.css`) | covered; predicted `applied` | applied: `var()` in `.modeBadge[data-mode='plan']`, `PodBar.module.css:248-249` at `f72bc09` (absent at base); prediction confirmed |
| `--oc-mode-dont-ask` | T1 (`tokens.css:181`) | T2 (C3, via `var()` in `PodBar.module.css`) | covered; predicted `applied` | applied: `var()` in `.modeBadge[data-mode='dontAsk']`, `PodBar.module.css:253-254` at `f72bc09` (absent at base); prediction confirmed |
| `--oc-mode-auto` | T1 (`tokens.css:182`) | T2 (C3, via `var()` in `PodBar.module.css`) | covered; predicted `applied` | applied: `var()` in `.modeBadge[data-mode='auto']`, `PodBar.module.css:258-259` at `f72bc09` (absent at base); prediction confirmed |
