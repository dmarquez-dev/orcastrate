# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. `task_updated` `'killed'` closes a Calf as `'stopped'` | T1 (C1, C5) | covered | met (T1 C1, C5 met) |
| 2. `task_notification` `'stopped'` closes a Calf as `'stopped'`, once | T1 (C2, C5) | covered | met (T1 C2, C5 met) |
| 3. other terminal statuses, and a stop status on the undeclared message, still close as `'done'` | T1 (C3, C4) | covered | met (T1 C3, C4 met) |
| 4. no new `LaneStatus`, no migration | T1 (C16) | covered | met (T1 C16 met) |
| 5. PodManager persists a stopped Calf's row, event and `laneChanged` push | T1 (C7, C8, C9) | covered | met (T1 C7, C8, C9 met) |
| 6. Pod-close sweep unchanged | T1 (C10, C11) | covered | met (T1 C10 as amended by A1, C11 met) |
| 7. `isDeliberateStopNotice` code unchanged, docblock names both sources | T2 (C1, C8); T1 (C9) supplies the event | covered | met (T2 C1, C8 met; T1 C9 met) |
| 8. main-process and contract comments reworded, including the `'done'` entries of the two `events.ts` docblocks (Gate 2 D2) | T1 (C12-C15, C17, C18, C20) | covered | met (T1 C12-C15, C17, C18, C20 met) |
| 9. renderer comments reworded | T2 (C1-C7, C7b, C9) | covered | met (T2 C1-C7, C7b, C9 met) |
| 10. design spec 5.3 and 4.3 reworded | T3 (C1, C2, C4, C5) | covered | met (T3 C1, C2, C4, C5 met) |
| 11. design spec 4.4 data-model line lists `stopped` | T3 (C3) | covered; kept by Gate 2 decision D1 | met (T3 C3 met) |
| 12. typecheck exits 0, full suite passes | T2 (C12, C13) | covered | met (T2 C12, C13 met: 215 files, 3596 tests) |
| 13. no added line cites a session, task id or `.sir/` path | T1 (C21), T2 (C10), T3 (C7) | covered | met (T1 C21, T2 C10, T3 C7 met) |
| 14. human check H1: a Calf stopped from its rail row reads Stopped, with a stop row in conversation mode | none: human check H1 at Gate 3 | uncovered; routed to human check H1 at Gate 1 (discussion.md Decisions). Its state comes from a running Calf (`node -e "setTimeout(() => console.log('done'), 90000)"`) and the user's Stop on its row. End state is the user's H1 answer | met (human check H1 passed at Gate 3, observed against `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261218-2305-calf-stopped-status run dev` at `50ee2d2`) |

No contracts, so no contract operations.

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
