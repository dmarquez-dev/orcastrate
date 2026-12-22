# Coverage

## Definition of done

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Activation read returns the newest page, ascending, bounded by the latest `/clear` | T1 C9, C12; T3 C1, C15 | covered | met (T1 32/32, T3 25/25) |
| 2. Load earlier pages backwards by `beforeSeq` = lowest returned seq | T1 C10, C11; T3 C2, C16 | covered | met (T1 32/32, T3 25/25) |
| 3. Backward `hasMore` means older rows in range; paging stops at the boundary | T1 C11-C13; T3 C16, C17 | covered | met (T1 32/32, T3 25/25) |
| 4. `ReadEventsRequest` gains `beforeSeq` and `fromNewest`; `hasMore` docblocks cover both page ends | T1 C1, C2 | covered | met (T1 32/32) |
| 5. The forward `afterSeq` read stays and answers as before | T1 C8, C14, C18; T3 C24 | covered | met (T1 32/32, T3 25/25) |
| 6. Malformed new keys answer `INVALID_ARGUMENT`; unknown Pod `NOT_FOUND` | T1 C16, C17, C19 | covered | met (T1 32/32) |
| 7. Store query supports the backward read; no migration | T1 C3-C7 | covered | met (T1 32/32) |
| 8. Renderer backfill requests carry `fromNewest` and `fromLatestClear`, never `afterSeq` | T3 C1, C2 | covered | met (T3 25/25) |
| 9. Coalescing, exhaustion only on a returned page, retry re-issues the same request | T3 C3, C6, C7 | covered | met (T3 25/25) |
| 10. A live push during a read is neither dropped nor duplicated and does not move the cursor | T3 C8, C9 | covered | met (T3 25/25) |
| 11. Button above the events, "Load earlier events", test id kept, hidden when `!hasMore` | T2 C1-C4 | covered | met (T2 19/19) |
| 12. Prepending keeps the reader's place | T2 C5, C7 | covered | met (T2 19/19) |
| 13. Stick-to-bottom and no-yank on live pushes unchanged | T2 C6, C8 | covered | met (T2 19/19) |
| 14. Focus as contract C2 states | T2 C9-C11 | covered | met (T2 19/19) |
| 15. Forward-paging docblocks, comments, tests and CSS updated | T1 C2, C20; T2 C12, C13; T3 C10-C14 | covered | met (T1 32/32, T2 19/19, T3 25/25) |
| 16. End to end over the real `PodManager` | T3 C15-C18 | covered (D2: keep the test, named in `MAIN_REACHING_FILES`) | met (T3 25/25) |
| 17. Probe `measureReads` mirrors the new activation read | T1 C21, C22 | covered (D1) | met (T1 32/32) |
| 18. Real-session-load documents stay unchanged | none | uncovered; accepted out of scope (D1: they stay as dated records) | out of scope |
| 19. Repo-wide typecheck and full suite pass | T3 C23, C24 | covered | met (T3 25/25) |
| 20. No added or changed line cites a session id, task id or `.sir/` path | T1 C32, T2 C18, T3 C25 | covered | met (T1 32/32, T2 19/19, T3 25/25) |
| 21. Human check H1 | orchestrator | uncovered; orchestrator's (D3): filled at Gate 3 from the user's answer to H1 | met: human check H1 passed, observed in `npm --prefix <worktree> run dev` at `a7bfbbc` |
| 22. Backlog row retired at Gate 3 | orchestrator | uncovered; orchestrator's (D3): `grep -c -F "Make activating a Pod open on its newest events" .sir/backlog.md` prints 1 at Gate 2 and must print 0 after the Gate 3 backlog edit; end state "applied in the Gate 3 backlog edit" | applied in the Gate 3 backlog edit: `grep -c -F "Make activating a Pod open on its newest events" .sir/backlog.md` printed 1 at Gate 3 before the edit and prints 0 after it |

## Contract operations

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `events.read` with `fromNewest: true` (C1) | T1 (`src/shared/contracts/ipc.ts`) | T3 (`loadMoreEvents`) | covered; predicted `called` | called: `src/renderer/src/state/store.ts:1128-1129`; prediction confirmed |
| `events.read` with the `beforeSeq` cursor (C1) | T1 (`src/shared/contracts/ipc.ts`) | T3 (`loadMoreEvents`) | covered; predicted `called` | called: `src/renderer/src/state/store.ts:1129`; prediction confirmed |
