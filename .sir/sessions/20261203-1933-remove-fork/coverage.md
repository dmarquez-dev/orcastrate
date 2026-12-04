# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. `MIGRATIONS` ends with version 8; `CURRENT_SCHEMA_VERSION` 8 | T1 (C1, C21) | covered | met: T1 C1, C21 met (reviews/T1.md) |
| 2. `pods` has exactly the ten columns of C2 | T1 (C12) | covered | met: T1 C12 met |
| 3. Every other column value survives, former forks included | T1 (C13, C22) | covered | met: T1 C13 met, C22 injected defect reviewer-reproduced |
| 4. Row counts unchanged; former-fork delete cascades only to its own rows | T1 (C14, C17) | covered | met: T1 C14, C17 met |
| 5. `pods` has no FK; `lanes`/`events` FKs unchanged | T1 (C15, C23) | covered | met: T1 C15 met, C23 injected defect |
| 6. Only the pk autoindex on `pods`; `idx_pods_forked_from` gone; other index DDL unchanged | T1 (C16, C24) | covered | met: T1 C16 met, C24 injected defect reviewer-reproduced |
| 7. `permission_mode` CHECK: same six, refuses `manual` | T1 (C18) | covered | met: T1 C18 met |
| 8. `status` CHECK: same five | T1 (C19) | covered | met: T1 C19 met |
| 9. `schema_version` gains only 8; second `migrate()` a no-op | T1 (C20) | covered | met: T1 C20 met |
| 10. `MIGRATION_8` docblock declares irreversibility with the reason | T1 (C4) | covered | met: T1 C4 met |
| 11. Migrations 1-7 render byte-identically | T1 (C5) | covered | met: T1 C5 met; T4 C2 (migrations 1-8 each pass) |
| 12. Migrations 5, 6, 7 prose and SQL untouched | T1 (C6; git form reviewer-run) | covered | met: T1 C6 met, reviewer-reproduced |
| 13. Schema-head guards keyed to `MIGRATION_8_*` | T1 (C2, C3) | covered | met: T1 C2 met, C3 injected defect |
| 14. No `forkedFrom*` in `Pod` / `rows.ts`, with absence test | T1 (C7, C9) | covered | met: T1 C7 met, C9 injected defect |
| 15. No store `forkPod`, with absence test | T1 (C8, C10, C11) | covered | met: T1 C8, C11 met, C10 red step |
| 16. Existing migration suites green, no test lost or inverted | T1 (C25-C28) | covered | met: T1 C25-C28 met |
| 17. Migration 8 in the frozen-migration guard | T4 (C1-C5; C1's blob measured by the orchestrator at T4 dispatch) | covered | met: T4 C1-C5 met, C4 injected defect reviewer-reproduced; C5 re-met after revision round 1 (reviews/T4.md) |
| 18. Manager `forkPod`, `ForkSession` port, `fork-session.ts` and re-exports removed, with absence tests | T2 (C4, C5, C6, C12, C13) | covered | met: T2 C4-C6 met, C12 and C13 red step (reviews/T2.md) |
| 19. `pod:fork` channel and handler removed, with absence test | T2 (C1, C2, C10) | covered | met: T2 C1, C2 met, C10 injected defect reviewer-reproduced |
| 20. Preload `pods.fork` removed, with absence test | T2 (C3, C11) | covered | met: T2 C3 met, C11 injected defect reviewer-reproduced |
| 21. Fork probe and its evidence deleted | T2 (C7) | covered | met: T2 C7 met; probe floor held in T4 C8's full suite |
| 22. `docs/fork-session-verification.md` deleted | T2 (C8) | covered (D1: delete this doc, keep the other three as dated records) | met: T2 C8 met |
| 23. Renderer `forkPod` action removed, with absence test | T3 (C1-C4) | covered | met: T3 C1, C2, C4 met, C3 red step, C3 as amended by A1 (reviews/T3.md) |
| 24. No Fork control on a Pod tab in any status, with absence test | T3 (C8, C9) | covered | met: T3 C8 met, C9 red step |
| 25. No Fork control in the Pod bar, with absence test | T3 (C10, C11) | covered | met: T3 C11 met, C10 red step |
| 26. `fork-eligibility.ts` and `fork-control.ts` deleted | T3 (C7) | covered | met: T3 C7 met |
| 27. Stub API and e2e tests follow the 22-channel surface | T3 (C5, C6, C15, C16) | covered | met: T3 C5, C15, C16 met, C6 red step |
| 28. Delete control styling unchanged | T3 (C13, C14) | covered | met: T3 C13, C14 met |
| 29. `git grep -nw forkPod -- src` prints nothing at the tip | T4 (C9; git form run by the orchestrator at the tip), T3 (C19) | covered | met: T4 C9, T3 C19 met; orchestrator re-ran at Gate 3 `git -C <repo> grep -nw forkPod 2a8943f -- src`, printed nothing, exit 1; control at b76ddf4 `\| wc -l` printed 34 |
| 30. `npm run typecheck` exits 0 | T4 (C7) | covered | met: T4 C7 met |
| 31. `npm test` exits 0 | T4 (C8) | covered | met: T4 C8 met, 195 files, 3094 tests |
| 32. No product file cites this session or a `.sir/sessions` path | T1 (C29), T2 (C19), T3 (C20), T4 (C11) | covered | met: T1 C29, T2 C19, T3 C20, T4 C11 met |
| 33. Human checks H1-H6 in the dev app | orchestrator: no task can observe the running app | uncovered, orchestrator (D2). Evidence: the user's answer to each check at Gate 3, recorded in `report.md` and in this cell | met: decided by human check H1-H6; the user answered "All passed" at Gate 3, against `npm --prefix <worktree> run dev` (H6 passed or had no former fork to check) |
| 34. Backlog row "Remove fork, which the user does not expect to use" closed | orchestrator: the backlog edit happens at Gate 3, which no task reaches | uncovered, orchestrator (D2). Evidence: the row's absence from `.sir/backlog.md` in the records commit. Reads `pending` in the approved report and `closed` after that commit | closed: removed in this gate's backlog edit after approval; `grep -c "Remove fork" .sir/backlog.md` prints 0 (1 before the edit), carried by the records commit |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| C1 `Pod` (ten members) | T1 (`src/shared/contracts/events.ts:206`) | T2 (main-side Pod literals and readers), T3 (`makeStubPod`, renderer readers) | covered; predicted `called` | called (pre-existing): `src/main/pod-manager/pod-manager.ts:139` (102 whole-word hits in that file at b76ddf4); prediction confirmed |
| C2 `MIGRATION_8` | T1 (`src/main/store/schema.ts`) | T4 (`SHIPPED_BLOB[8]` / `shippedMigration(8)`); runtime `migrate()` through `MIGRATIONS` | covered; predicted `applied` | applied: its only whole-word reference outside the definition is the `{ version: 8, sql: MIGRATION_8 }` entry of `MIGRATIONS` in `schema.ts`; T4 reads it from the blob through `shippedMigration(8)`; prediction confirmed |
| C2 `MIGRATION_8_PERMISSION_MODES` / `MIGRATION_8_POD_STATUSES` | T1 (`src/main/store/schema.ts`) | `MIGRATION_8` via `sqlIn`; T4 via `readEnum` on the shipped blob | covered; predicted `applied` | applied: interpolated into `MIGRATION_8` through `sqlIn` and read by the two schema-head `Exclude` guards, all in `schema.ts`; prediction confirmed |
| C3 `INVOKE_CHANNELS` (22 keys) | T2 (`src/shared/contracts/ipc.ts`) | T3 (`INVOKE_CHANNEL_METHODS`, failure-paths `INVOKE_KEYS`) | covered; predicted `called` | called (pre-existing): `src/main/ipc/handlers.ts` (also `src/preload/api.ts`, `src/renderer/src/test-utils/stub-api.ts`; all present at b76ddf4); prediction confirmed |
| C3 `OrcastrateApi['pods']` (11 methods) | T2 (`src/shared/contracts/ipc.ts`) | T3 (`store.ts` calls `api.pods.*`; the stub implements them) | covered; predicted `called` | called (pre-existing): `src/renderer/src/state/store.ts` (also `src/preload/api.ts`; both present at b76ddf4); prediction confirmed |
