# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Deleted-during-open Pod is sent nothing; shown failing with the guard removed | T1 (C1, C2, C3) | covered | met (T1 6/6 met) |
| 2. `sendComposer` docblock and inline comment describe the post-open check | T1 (C4) | covered | met (T1 6/6 met) |
| 3. Second `/exit` while that Pod's stop is in flight issues no second `pods.close` | T2 (C1, C7) | covered | met (T2 11/11 met) |
| 4. Text typed during a deferred stop is kept; a still-exit draft is cleared | T2 (C2, C3, C8) | covered | met (T2 11/11 met) |
| 5. In-flight record released on success and on failure, per `podId` | T2 (C4, C5, C6, C9) | covered | met (T2 11/11 met) |
| 6. Existing `/exit` suites still pass; `onSend` comment accurate | T2 (C10, C11) | covered | met (T2 11/11 met) |
| 7. Orphaned notice ends `Send a message to start this Pod again.` | T3 (C1) | covered | met (T3 8/8 met) |
| 8. Four verbatim pins follow; `Press Open` gone from `src`, `tests`, `probe` | T3 (C2, C3, C6) | covered | met (T3 8/8 met) |
| 9. Both comments justifying the `Open` wording rewritten | T3 (C4) | covered | met (T3 8/8 met) |
| 10. S6 comment pins a stable key and names `pod-lifecycle-actions.test.tsx` | T3 (C5) | covered | met (T3 8/8 met) |
| 11. Repo-wide typecheck and full suite exit 0 at the tip | T3 (C7, C8) | covered | met (T3 8/8 met) |
| 12. The four closed rows are removed from `.sir/backlog.md` at Gate 3, nothing else removed by this item | orchestrator | uncovered; orchestrator's (Gate 2 D2): filled at Gate 3's backlog edit, before the records commit, from `git diff -- .sir/backlog.md` in the main checkout showing exactly those four rows deleted by this item | met (applied after approval): `git diff --stat -- .sir/backlog.md` in the main checkout printed `1 file changed, 4 deletions(-)`, 0 added lines, and the 4 removed lines are the 20261202-2053 rows for `sendComposer`, the `/exit` branch of `onSend`, the S6 comment and the orphaned-Pod notice |

No contract operations: `manifest.json` declares no contracts.

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
