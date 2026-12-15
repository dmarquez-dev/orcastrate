# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3.

     Every `|` inside a cell is written `\|` — an evidence cell naming a
     `grep ... | wc -l` otherwise splits the row. After writing, mask every
     `\|` and then check that each data row's field count equals the
     header's: a count that splits on raw bytes counts the escape too and
     rejects a row that renders correctly. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. `system`/`init` with a differing allowed mode writes the row and pushes once | T1 (C6, C18, C19a) | covered | met (T1 27/27 met, reviews/T1.md) |
| 2. `system`/`status` with a differing allowed mode writes the row and pushes once | T1 (C7, C18, C19b) | covered | met (T1 27/27 met, reviews/T1.md) |
| 3. A status with no `permissionMode` writes and pushes nothing | T1 (C8, C19c) | covered | met (T1 27/27 met, reviews/T1.md) |
| 4. `manual` writes, pushes and logs nothing | T1 (C9, C19d) | covered | met (T1 27/27 met, reviews/T1.md) |
| 5. A non-string mode writes, pushes and logs nothing | T1 (C10, C19d) | covered | met (T1 27/27 met, reviews/T1.md) |
| 6. A mode equal to the row writes and pushes nothing | T1 (C11, C19e) | covered | met (T1 27/27 met, reviews/T1.md) |
| 7. The report after `setPermissionMode` adds no write or push | T1 (C12, C19e) | covered | met (T1 27/27 met, reviews/T1.md) |
| 8. The report after `updatePod`'s live-apply writes and pushes nothing | T1 (C13, C19e) | covered | met (T1 27/27 met, reviews/T1.md) |
| 9. The CLI-reported write keeps `lastActiveAt` | T1 (C14, C19f) | covered | met (T1 27/27 met, reviews/T1.md) |
| 10. A report after `closePod` writes and pushes nothing | T1 (C15, C19g) | covered | met (T1 27/27 met, reviews/T1.md) |
| 11. A report during or after `deletePod` writes and pushes nothing | T1 (C16, C19g) | covered | met (T1 27/27 met, reviews/T1.md) |
| 12. A reopen starts the runner with the reported mode | T1 (C17, C18) | covered | met (T1 27/27 met, reviews/T1.md) |
| 13. The channel exists end to end; the count pins read 9 | T1 (C1, C2, C20, C21, C22) | covered | met (T1 27/27 met, reviews/T1.md) |
| 14. A renderer push writes the mode onto the named Pod row only, with no IPC call and no runtime write | T2 (C3, C5, C10) | covered | met (T2 18/18 met, reviews/T2.md) |
| 15. The renderer ignores a push for an unknown Pod | T2 (C6, C11a) | covered | met (T2 18/18 met, reviews/T2.md) |
| 16. The renderer ignores a push for a deleted Pod, even one a stale list re-listed | T2 (C7, C11b) | covered | met (T2 18/18 met, reviews/T2.md) |
| 17. The renderer ignores a push carrying the held mode | T2 (C8, C11c) | covered | met (T2 18/18 met, reviews/T2.md) |
| 18. The store subscribes once on start and unsubscribes once on stop | T2 (C2, C9) | covered | met (T2 18/18 met, reviews/T2.md) |
| 19. A push to `bypassPermissions` shows the tab's bypass badge | T2 (C12) | covered | met (T2 18/18 met, reviews/T2.md) |
| 20. A push away from `bypassPermissions` hides the badge | T2 (C13) | covered | met (T2 18/18 met, reviews/T2.md) |
| 21. `renderer-state.ts` documents the push rules in place | T2 (C4) | covered | met (T2 18/18 met, reviews/T2.md) |
| 22. The lane router is untouched; a status is still stored as a Matriarch `system` event | T1 (C7), T2 (C18) | covered | met (T1-C7 and T2-C18 met, reviews/T1.md and reviews/T2.md) |
| 23. No added line cites the session or a `.sir/` path | T1 (C27), T2 (C15) | covered | met (T1 27/27 and T2 18/18 met, reviews/T1.md and reviews/T2.md) |
| 24. The whole suite and the typecheck pass at the tip | T2 (C16, C17); T1 (C26) | covered | met (T1 27/27 and T2 18/18 met, reviews/T1.md and reviews/T2.md) |
| 25. F5 removed from `.sir/backlog.md` in the records commit, after Gate 3's approval | orchestrator (no task can edit the backlog at closeout) | uncovered; D1: the orchestrator fills it from `grep -c "F5:" .sir/backlog.md`, which prints 1 at base and must print 0 in the records commit. The end state is worded "removed in the records commit", because this action follows Gate 3's approval | applied after approval: removed in the records commit (`grep -c "F5:" .sir/backlog.md` printed 0 after the Gate 3 edit, 1 before it) |
| 26. Human check H1 answered at Gate 3 | orchestrator (no task can observe the running app) | uncovered; D1: the orchestrator fills it from the user's H1 answer at Gate 3, recorded here and in the report | met, decided by human check H1: passed at Gate 3 against `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261215-1929-permission-mode-from-cli run dev` (the user's answer added one UI backlog item, mode colouring of the Pod tab) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `on.podPermissionMode` (contract section 3) | T1 (definition `src/shared/contracts/ipc.ts:613`) | T2 (`store.ts` `start()`) | covered; predicted `called` | `called`: `src/renderer/src/state/store.ts:365`, absent at 63c504a (`git grep -nw podPermissionMode 63c504a -- src tests` prints nothing). Prediction confirmed. Discarded: T1's `api.ts` and `stub-api.ts` implementations, and test files |
| `PodPermissionModePush` (contract section 2) | T1 (definition `src/shared/contracts/ipc.ts:455`) | T2 (`onPodPermissionMode`'s signature in `store.ts`) | covered; predicted `called` | `called`: `src/renderer/src/state/store.ts:643` (the handler's signature; the import at `:47` is not counted), absent at 63c504a. Prediction confirmed |
| `emit.podPermissionMode` (contract section 4) | T1 (definition `src/renderer/src/test-utils/stub-api.ts:522`, `:778`) | T2 (`pod-permission-mode.test.ts`, `pod-permission-mode.e2e.test.tsx`) | covered; predicted `called` | `called (test seam)`: `src/renderer/src/state/pod-permission-mode.test.ts:91`, `src/renderer/src/__tests__/pod-permission-mode.e2e.test.tsx:47`. Every hit is a test file, and the whole-repository fallback found no other (0 hits at 63c504a, and every file that names it is in the session diff). Prediction confirmed on the outcome. Search control: the same whole-word search found the known consumer `store.ts:365` |
<!-- Gate 2 D2: `EVENT_CHANNELS.podPermissionMode` (contract section 1) stays a
     contract declaration that pins the wire name, with no operation row. Only
     its defining task, T1 (`pushes.ts`, `api.ts`), names it. -->
