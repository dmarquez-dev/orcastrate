# Remove the Pod fork feature

Remove Pod forking end to end, and drop the two Pod ancestry columns with a new migration 8 that rebuilds `pods`.

## Context

- Base `main` at `b76ddf4`; branch `chore/remove-fork`, PR mode. The user does not expect to use fork (backlog row "Remove fork, which the user does not expect to use", from 20261119-2021-permission-modes-from-sdk).
- Fork reaches every layer: the store (`forkPod` in `src/main/store/sqlite-event-store.ts`, `EventStore.forkPod` / `ForkPodInput` in `src/shared/contracts/event-store.ts`), the Pod record (`forkedFromPodId` / `forkedFromCcSessionId` in `src/shared/contracts/events.ts`, mapped in `src/main/store/rows.ts`), the manager (`PodManager.forkPod`, the `ForkSession` port in `src/main/pod/fork-session.ts`), IPC (`pod:fork` in `src/shared/contracts/ipc.ts`, `src/main/ipc/handlers.ts`, `src/preload/api.ts`), and the renderer (the `forkPod` action, `fork-control.ts`, `src/shared/fork-eligibility.ts`, and the Fork control on every Pod tab, in every status, `PodTab.tsx:36` at b76ddf4).
- Census at b76ddf4: `git grep -l -i -E fork -- src tests probe docs` lists 56 files. 52 of them are owned by a task below. The other 4 are left alone: `src/renderer/src/lanes/finished-lanes.ts` (unrelated prose, "THE FORK, DECIDED UPSTREAM") and three dated docs (see D1).
- Gate 1's escalation E1 chose to drop the two ancestry columns: migration 5 added them (`schema.ts:816-823`), and migration 6 rebuilt `pods` and carried them forward (`MIGRATION_6`, docblock from `schema.ts:827`). That rebuild is the precedent for migration 8.

## Definition of done

1. `MIGRATIONS` ends with `{ version: 8, sql: MIGRATION_8 }` and `CURRENT_SCHEMA_VERSION` is 8.
2. After migration 8, `pods` has exactly the ten columns of contract C2; `forked_from_pod_id` and `forked_from_cc_session_id` are gone.
3. Every other column value of every `pods` row survives migration 8, former forks included.
4. `pods`, `lanes` and `events` row counts are unchanged by migration 8, and deleting a former fork cascades only to its own lanes and events.
5. `pods` declares no foreign key after migration 8; the foreign keys of `lanes` and `events` are unchanged.
6. `pods` carries only its primary-key autoindex; `idx_pods_forked_from` is gone; every index on `lanes` and `events` keeps its DDL.
7. The `permission_mode` CHECK admits the same six values and refuses `manual`.
8. The `status` CHECK admits the same five values.
9. `schema_version` gains only version 8, and a second `migrate()` is a no-op.
10. The docblock above `MIGRATION_8` declares that it cannot be reversed, with the reason.
11. Migrations 1-7 render byte-identically to the blobs that shipped them.
12. The prose and SQL of migrations 5, 6 and 7 are untouched.
13. The schema-head guards are keyed to `MIGRATION_8_PERMISSION_MODES` / `MIGRATION_8_POD_STATUSES`.
14. `Pod` and `rows.ts` carry no `forkedFrom*`, with an absence test.
15. The store has no `forkPod`, with an absence test.
16. The existing migration suites stay green without losing or inverting a test; migration 5's and 6's ancestry tests are measured at their own version.
17. Migration 8 is recorded in the frozen-migration guard (`SHIPPED_BLOB[8]`).
18. `PodManager.forkPod`, the `ForkSession` port, `fork-session.ts` and its re-exports are removed, with absence tests.
19. The `pod:fork` channel and its handler are removed, with an absence test.
20. The preload bridge's `pods.fork` is removed, with an absence test.
21. `probe/verify-fork-session.ts` and `probe/evidence/fork-session.json` are deleted.
22. `docs/fork-session-verification.md` is deleted (per D1).
23. The renderer's `forkPod` action is removed, with an absence test.
24. A Pod tab shows no Fork control in any of the five statuses, with an absence test.
25. The Pod bar shows no Fork control on any tab, with an absence test.
26. `src/shared/fork-eligibility.ts` and `src/renderer/src/pods/fork-control.ts` are deleted.
27. The renderer's stub API and e2e tests follow the 22-channel surface of contract C3.
28. The delete control's styling is unchanged.
29. `git grep -nw forkPod -- src` prints nothing at the tip.
30. `npm --prefix <worktree> run typecheck` exits 0.
31. `npm --prefix <worktree> test` exits 0.
32. No file under `src`, `tests` or `probe` cites this session or a `.sir/sessions` path.
33. Human checks, observed by the user in the dev app launched with `npm --prefix <worktree> run dev`. That launch opens the real profile database and applies migration 8 to it; only discarding the file undoes it. H1: an open Pod's tab shows the delete cross and no fork glyph. H2: no tab in the Pod bar shows a fork glyph. H3: opening a Pod still works. H4: sending a message to an open Pod still works. H5: stopping a Pod still works. H6, only if the profile holds a former fork: it lists and opens as an ordinary Pod.
34. The backlog row "Remove fork, which the user does not expect to use" is removed from `.sir/backlog.md` by this session's records commit. The row is pending in the Gate 3 report and closed by the commit that follows approval.

## Scope

Four tasks in a strict chain: T1 (database) migration 8, the Pod contract and the store; T2 (backend) IPC, preload, the manager, the SDK fork port and the probe; T3 (frontend) the renderer action, controls, eligibility and stub API; T4 (test) the frozen-migration guard plus the repo-wide gates.

### Not in scope

- Migrations 1-7 and migration 5's prose: not edited (T1 C5, C6 measure this).
- `.sir/` and `.dir-sdlc/` history, and the dated docs `docs/human-checks/chrome-alert-width.md`, `docs/human-checks/message-alerting.md` and `docs/superpowers/specs/2026-08-18-orcastrate-design.md` (per D1). T4 C10's census runs over `src`, `tests` and `probe`, so they stay outside it.
- `src/renderer/src/lanes/finished-lanes.ts`, whose "fork" is unrelated prose.
- Events retention (the separate backlog row from 20261202-2053-composer-exit-command), deferred to a later session.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Rebuild `pods` or `ALTER TABLE ... DROP COLUMN`? | Rebuild (create-copy-drop-rename), as E1's answer says | repo + measurement | `MIGRATION_6` precedent; architect's scratch run showed SQLite refuses `DROP COLUMN forked_from_pod_id` while `idx_pods_forked_from` exists, and the rebuild on a v7-shaped table leaves `foreign_key_check` empty and the `lanes` cascade intact |
| What does migration 8 pin? | New `MIGRATION_8_PERMISSION_MODES` / `MIGRATION_8_POD_STATUSES` with migration 6's members, order and declaration form, and the schema-head guards re-keyed to them | repo | `schema.ts:339-346`, `:358-364` and the pinning docblock at `:348-357` at b76ddf4 |
| Can two builders run at once in this worktree? | Yes: `tsc --noEmit` writes nothing, and vitest writes only `node_modules/.vite` | repo + lesson | `package.json:16-18`; lessons.md (20261103-2240) |
| Which tasks run in parallel? | None. T1 → T2 → T3 → T4: each later task's suites import what an earlier task removes, and T1 and T2 inject defects into production files | repo | manifest `dependsOn`; injection sites below |
| Which tasks inject into production files? | T1 (`schema.ts`, `rows.ts`), T2 (`ipc.ts`, `preload/api.ts`); T3 uses red steps; T4 injects into its own test only | repo | manifest criteria T1 C3/C9/C22-24, T2 C10/C11, T4 C4 |
| Does the frozen-migration guard turn red between T1 and T4? | No. It checks only the versions in its own `it.for` list and has no "every migration has a blob" check, so T1-T3's scoped store runs stay green until T4 adds version 8 | repo | `tests/unit/store/migration-frozen.test.ts:68-76`, `:155` at b76ddf4 |
| Will `SHIPPED_BLOB[8]`'s hash (T1's branch commit) resolve after merge? | Yes: PRs merge with a merge commit, never squash or rebase, so branch commits keep their hashes | repo | `CLAUDE.md` |
| May the existing migration-N tests be edited? | Yes. The frozen guard pins migration SQL only; the tests' version pins and head-level ancestry assertions must move, and migration 5's and 6's ancestry tests are re-pointed at a database of their own version rather than deleted (T1 C27) | repo | `migration-frozen.test.ts:155`; `migration-5.test.ts:175-250`, `migration-6.test.ts:136-193` at b76ddf4 |
| The database discipline says to stage a destructive change. Does that conflict with E1? | E1 wins (the user's answer). In practice the rule's intent holds: readers and writers leave in the same build, and an older build refuses a v8 file with `SCHEMA_MISMATCH` | repo + user | `disciplines/database.md`; `sqlite-event-store.ts:112-118` at b76ddf4 |
| Which discipline rules are load-bearing? | Never edit a shipped migration (T1 C2, C5); declare irreversibility with its reason (T1 C4); test names claim no more than they check (T1 C28, T3 C14); indexed access without `!`/`as` (T3 C17) | discipline files | `disciplines/{database,test,frontend}.md` |
| Does deleting the fork probe break the hygiene probe floor? | No: the floor is 5 files and deleting 2 leaves 9 of 11 | repo | `src/renderer/src/__tests__/hygiene.test.ts:1120` at b76ddf4 |
| What happens to the lesson anchored on `tests/unit/store/fork.test.ts`? | T1 deletes that file, so the lesson's anchor is gone. Flag it for retirement at wrap or a tend; no task edits `.sir/lessons.md` | repo | `.sir/lessons.md` (20261106-0120-fork-hardening) |

## Contracts

- [C1 `contracts/pod-without-ancestry.ts`](contracts/pod-without-ancestry.ts): `Pod` with exactly ten members.
- [C2 `contracts/migration-8.md`](contracts/migration-8.md): migration 8's target `pods` state, pinned lists, data guarantees, error cases, not reversible.
- [C3 `contracts/ipc-without-fork.ts`](contracts/ipc-without-fork.ts): the 22 `INVOKE_CHANNELS` keys and 11 `OrcastrateApi['pods']` methods.

## Open questions

None. Gate 2 decided D1 (delete `docs/fork-session-verification.md`; the other three docs stay as dated records) and D2 (the orchestrator fills items 33 and 34 from the evidence `coverage.md` names).
