# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. P1 prints no hit for any of the five files | T1 C1, T2 C1, T3 C1; tail T3 C8 (all five) | covered | met (T1 C1, T2 C1, T3 C1, T3 C8 met, `reviews/T1.md`, `reviews/T2.md`, `reviews/T3.md`) |
| 2. P3 prints no hit for any of the five files | T1 C2, T2 C2, T3 C2 | covered | met (T1 C2, T2 C2, T3 C2 met) |
| 3. P4 prints exactly the CLI-session and fixture lines | T1 C3, T2 C3, T3 C3 | covered | met (T1 C3, T2 C3, T3 C3 met) |
| 4. No self line citation in renderer-theme.ts; blocks named | T1 C4, C5, C6 | covered | met (T1 C4, C5, C6 met) |
| 5. Facts survive, enforcers named by path | T1 C9-C13, T2 C6-C8, T3 C6 | covered | met (T1 C9-C13, T2 C6-C8, T3 C6 met; T1 C12 met; its advisory A1 on the spacing-half clause fixed at Gate 3 in revision round 1, `51c48da`, and re-reviewed met in `reviews/T1.md` round 2) |
| 6. Identical with comments removed; only the two title tags change | T1 C7, C8; T2 C4, C5; T3 C4, C5 | covered | met (T1 C7, C8; T2 C4, C5; T3 C4, C5 met) |
| 7. No pin shape, marker literal or criterion tag spelled | T1 C12, C14, C15; T2 C9; T3 C7 | covered | met (T1 C12, C14, C15; T2 C9; T3 C7 met) |
| 8. Suite and typecheck pass at the tip | T3 C9, C10 | covered | met (T3 C9, C10 met at `e5e3b91`: 203 files, 3369 tests passed; typecheck exit 0. Re-run by the orchestrator at the Gate 3 tip `51c48da`, with the same figures and exit 0) |
| 9. Row 37 deleted once P1 prints nothing | orchestrator | uncovered; the orchestrator's (Gate 2 D1). No task can edit `.sir/backlog.md`. Evidence at Gate 3: `git grep -cE` of P1 at the tip over the five files prints no hit, its output recorded in this cell; then row 37 is deleted in the records commit. End state until that commit: `pending (applied in the records commit)` | met (applied after approval, rendered so in the approved report). The orchestrator's row, per Gate 2 D1. P1 by `git grep -cE` over the five files printed nothing (exit 1) at `e5e3b91`, and again at the Gate 3 tip `51c48da`; the same command at `90f2e0b` printed 14, 7, 1, 5, 5 (positive control). Row 37 was deleted from `.sir/backlog.md` after approval, in the edit the records commit carries |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
