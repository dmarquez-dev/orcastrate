# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. `append`/`appendMany` write NULL `raw` | T1 (C13, C14, C15, C21) | covered | met (T1 31/31 met; C13, C14, C15, C21 met) |
| 2. `readEvents` returns no `raw` | T1 (C16, C17, C18, C20) | covered | met (T1 C16, C17, C18, C20 met) |
| 3. Returned events keep `raw`; live push unchanged | T1 (C19) | covered | met (T1 C19 met) |
| 4. Router unchanged in behaviour | T1 (C27, C31); T2 (C7, C9) | covered | met (T1 C27, C31; T2 C7, C9 met) |
| 5. Migration 9 is the data-only statement; `CURRENT_SCHEMA_VERSION` 9 | T1 (C1, C9) | covered | met (T1 C1, C9 met) |
| 6. After `migrate()` every `raw` NULL, all else unchanged | T1 (C4-C8, C10-C12) | covered | met (T1 C4-C8, C10-C12 met) |
| 7. Migration 9 docblock: data only, column kept, no VACUUM, not reversible | T1 (C2) | covered | met (T1 C2 met) |
| 8. Migrations 1-8 unedited | T1 (C3); T2 (C2) | covered | met (T1 C3; T2 C2 met) |
| 9. Frozen-migration guard checks migration 9 | T2 (C1-C6) | covered | met (T2 10/10 met; C1-C6 met) |
| 10. No docblock says the store keeps `raw` | T1 (C26) | covered | met (T1 C26 met) |
| 11. Existing store tests updated, no `it` removed, head pins at 9, titles honest | T1 (C20, C22-C25) | covered | met (T1 C20, C22-C25 met) |
| 12. Repo-wide typecheck exits 0 | T1 (C29); T2 (C8) | covered | met (T1 C29; T2 C8 met) |
| 13. Full suite exits 0 | T2 (C9) | covered | met (T2 C9 met: 196 files, 3108 tests) |
| 14. No file cites the session or a `.sir/sessions` path | T1 (C30); T2 (C10) | covered | met (T1 C30; T2 C10 met) |
| 15. Backlog row :38 removed | orchestrator (no task owns `.sir/backlog.md`; the removal is the Gate 3 backlog edit) | uncovered; D2: orchestrator's row. Evidence: `grep -c "Add retention to the profile database's events table" .sir/backlog.md` prints 0 in the records commit (1 at 5fe4e18). The approved Gate 3 report shows `pending (removed by the Gate 3 backlog edit after approval)`; the fill records the grep result. | met (applied after approval): after the Gate 3 backlog edit the grep prints 0 on `.sir/backlog.md`, and the same grep on `git show 5fe4e18:.sir/backlog.md` prints 1 |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `MIGRATION_9` (C1) | T1 | T2 through `shippedMigration(9)`, which builds the name; runtime `SqliteEventStore.migrate()` through `MIGRATIONS` | covered; predicted `applied` | applied: its only whole-word reference outside the definition is the `MIGRATIONS` entry `{ version: 9, sql: MIGRATION_9 }` (`src/main/store/schema.ts:1096` at d751f51), read by `migrate()`. Prediction confirmed |
| `append` / `appendMany` write no `raw` (C2) | T1 | `PodManager` (pre-existing, unedited) | covered; predicted `called` | called (pre-existing): `src/main/pod-manager/pod-manager.ts:1539` `this.#store.appendMany(prepared)`, present at 5fe4e18 (found by the whole-repo fallback, `git grep -nw -e appendMany -e readEvents d751f51 -- src` excluding tests; the session diff's own hits are T1's definition and docblocks). Prediction confirmed |
| `readEvents` returns no `raw` (C2) | T1 | `PodManager.readEvents` ← `events.read` IPC handler (pre-existing, unedited) | covered; predicted `called` | called (pre-existing): `src/main/pod-manager/pod-manager.ts:1150` `this.#store.readEvents(`, present at 5fe4e18, reached from `src/main/ipc/handlers.ts:199`. Prediction confirmed |
