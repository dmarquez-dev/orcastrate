# event-raw-retention

Goal: the store stops persisting `events.raw`, and migration 9 clears the `raw` already stored, so the profile database stops keeping a second copy of every stream message.

## Context

At `5fe4e18` every event the store writes keeps the SDK message it was derived from in `events.raw` (`raw TEXT` at `src/main/store/schema.ts:555`, written by `SqliteEventStore.insertOne` through `encodeRaw`, read back by `toEvent` in `src/main/store/rows.ts`). Figures carried from 20261202-2053 and not re-measured: `raw` totalled 17,351,826 bytes against `payload` 10,254,363. No reader outside the store's own codec reads a stored `raw`; the router attaches `raw` in memory (`src/main/lane/lane-router.ts:959`), and `PodManager` pushes the events `appendMany` returns (`src/main/pod-manager/pod-manager.ts:1539-1541`). Gate 1 decided (E1): stop writing `raw`, and clear every existing row's `raw` in migration 9, irreversibly. The source is backlog row `.sir/backlog.md:38` (20261202-2053-composer-exit-command).

## Definition of done

1. `append` and `appendMany` write SQL NULL in `events.raw` for every event, whether it carries an object `raw`, `raw: null` or no `raw`.
2. `readEvents` returns no event with an own `raw` property, including for a row whose `raw` column something else set.
3. The events `append` and `appendMany` return still carry the very `raw` they were given, so the live push is unchanged.
4. The router is unchanged in behaviour: it still sets `raw` on the events it produces.
5. `MIGRATIONS` ends with migration 9, a data-only statement (`UPDATE events SET raw = NULL WHERE raw IS NOT NULL;`), and `CURRENT_SCHEMA_VERSION` is 9.
6. After `migrate()` on a version-8 database every `events.raw` is NULL, including the text `null`, and every other column, row, row count and the DDL are unchanged.
7. Migration 9's docblock states that it changes data only, keeps the column, does no rebuild and no VACUUM, and is not reversible, with the reason.
8. Migrations 1-8 are not edited.
9. The frozen-migration guard checks migration 9 against the commit that ships it.
10. No docblock or comment says the store keeps `raw`.
11. The existing store tests are updated: no `it` is removed, every pin of the schema head moves from 8 to 9, and every title states what its assertions check.
12. `npm run typecheck` exits 0 in the worktree.
13. `npm test` exits 0 in the worktree.
14. No file under `src`, `tests` or `probe` cites this session or a `.sir/sessions` path.
15. Backlog row `.sir/backlog.md:38` (20261202-2053, event `raw` retention) is removed at Gate 3 by the orchestrator's backlog edit.

## Scope

T1 changes the store, migration 9, the docblocks, and the store tests. T2 then records migration 9 in the frozen-migration guard and runs the repo-wide gates.

### Not in scope

- Dropping the `raw` column, rebuilding `events`, or running `VACUUM`. The file does not shrink. (Measured by T1 C7 and its C11 injection.)
- Any change to the router's behaviour or to the live push. (Measured by T1 C19, C27 and T2 C7.)
- Any change to `NormalizedEvent`'s type or the `EventStore` interface's shape. (Measured by T1 C29 and T2 C8: the typecheck shows any consumer that breaks.)
- Launching the app from the worktree. That would apply migration 9 to the user's real profile (lessons.md:46). No human check is planned.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Does the `raw TEXT` column at schema.ts:555 have a comment to fix? | No. It has no comment, and it sits inside the frozen `MIGRATION_1`. | repo | `schema.ts:555` at 5fe4e18 |
| Do the router and conversation-boundary comments fall within "docblocks that say the store keeps `raw`"? | Yes, comments only: lane-router.ts:302, :544, :1016 and :1032-1033 (that one is split across a line break), and conversation-boundary.ts:40-42. | repo | `grep -nE "stored raw\|raw message stored"` prints 3 lines at 5fe4e18; the other sites were read by hand |
| Does `readEvents` keep decoding a non-NULL `raw` that something else wrote? | No. The decode is removed, so no event read back has `raw`. An older build refuses a version-9 file with `SCHEMA_MISMATCH`. | repo | `src/main/store/sqlite-event-store.ts` `migrate()` and `toEvent` at 5fe4e18 |
| Does the event `append` returns keep `raw`? | Yes. `PodManager` pushes what `appendMany` returns, and Gate 1 kept the push unchanged. | repo | `sqlite-event-store.ts:368`, `pod-manager.ts:1539-1541` |
| Does `event-store.ts`'s "Returns the stored event" need rewording? | Yes. Its `raw` is no longer stored. | repo | `event-store.ts:197` |
| Does the database discipline's "a destructive change is staged" conflict with clearing `raw` in this release? | No. Gate 1 E1 decided the clearing. Within the release `migrate()` runs before any read or write, and from version 9 nothing reads or writes `raw`. The column is not dropped. | Gate 1 | discussion.md, E1 |
| Will `SHIPPED_BLOB[9]` pinned to T1's branch commit resolve on `main` after the merge? | Yes. PRs here merge with a merge commit, never squash or rebase, so T1's commit is reachable from `main`. | repo | `CLAUDE.md` |
| Does adding migration 9 break the frozen-migration guard before T2 runs? | No. The guard iterates a fixed `it.for([1, …, 8])` list and does not enumerate `MIGRATIONS`. | repo | `tests/unit/store/migration-frozen.test.ts:156` |
| Which existing tests break with the change? | 18 tests in 9 files under `tests/unit/store`: 12 pin the schema head, 4 preserve rows whose fixture `raw` is now cleared, and 2 are events round-trip tests. Nothing else among the 107 files run broke. `src/renderer` was not run; it imports nothing from `src/main/store`, and T2 C9 runs it. | repo | the architect's prototype run on a scratch copy of `tests`, `src/main`, `src/preload` and `src/shared`; 19 head-pin lines in 8 files reproduced at 5fe4e18 by T1 C22's command |

## Contracts

- [C1 — migration 9: clear `events.raw`](contracts/migration-9.md)
- [C2 — the store keeps no `raw`](contracts/event-raw-storage.md)

## Open questions

None. Gate 2 settled both: T1 retitles the three router tests whose titles say "the stored raw" and leaves their assertions unchanged (D1). DoD 15 is the orchestrator's row, evidenced by `grep -c` of the row's opening text in `.sir/backlog.md` printing 0 in the records commit (D2).
