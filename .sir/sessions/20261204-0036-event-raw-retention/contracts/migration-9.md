# CONTRACT C1 - migration 9: clear `events.raw`

Defined by T1 (database). Consumed by T2 (test), which records the commit that
ships it in `SHIPPED_BLOB` of `tests/unit/store/migration-frozen.test.ts` and
reads it through `shippedMigration(9)`; and, at runtime, by
`SqliteEventStore.migrate()`, which applies every `MIGRATIONS` entry above the
on-disk version. A migration constant is applied through that list, never
called by name.

Markdown, because the declaration is a SQLite data state, not a TypeScript
type. Declarations only: the statement, the names, the target state, the error
cases.

## Source home

`src/main/store/schema.ts` (T1): a constant `MIGRATION_9` (template literal),
appended to `MIGRATIONS` as `{ version: 9, sql: MIGRATION_9 }`, so
`CURRENT_SCHEMA_VERSION` becomes 9. Migrations 1-8, their docblocks and every
line of `schema.ts` up to and including the closing backtick of `MIGRATION_8`
(`schema.ts:1052` at 5fe4e18) are not edited.

## The statement

The template holds exactly one SQL statement, surrounding whitespace aside:

    UPDATE events SET raw = NULL WHERE raw IS NOT NULL;

- It contains no backtick and no `${`: it interpolates nothing, and the
  frozen-migration guard reads a template with a non-greedy match up to the
  first backtick.
- It carries no SQL comment; the rationale lives in the docblock above the
  constant.

## Target state after migration 9

- Every `events` row reads `raw` as SQL NULL, including a row whose `raw` held
  the text `null` (the base store's encoding of a `raw` that was present and
  null, `rows.ts:121-123` at 5fe4e18).
- Every other column of every `events` row (`id`, `pod_id`, `lane_id`, `seq`,
  `type`, `payload`, `created_at`) is unchanged.
- Every `pods` and `lanes` row is unchanged; the `pods`, `lanes` and `events`
  row counts are unchanged.
- The shape is unchanged: `sqlite_master` holds the same DDL for every object
  as at version 8, and `events` still has its `raw TEXT` column, nullable.
  No table rebuild, no `DROP COLUMN`, no `VACUUM`. The file does not shrink;
  SQLite reuses the freed pages for later rows.
- `schema_version` gains exactly one row, version 9; versions 1-8 keep their
  `applied_at`.
- A fresh database (migrations 1-9) and a database upgraded from version 8 end
  with identical `sqlite_master` DDL for every object.

## Data change only

Migration 9 changes data and no shape, kept apart from any shape change so a
failure is possible to isolate. It runs before the store serves any read or
write, and from version 9 on the store neither writes nor reads `raw`
(contract C2), so no reader meets the cleared column.

## Error cases

These surface through the existing `migrate()`; migration 9 adds no new path.

| Condition | Surfaces as |
|---|---|
| The `UPDATE` fails (I/O, disk full) | the SQLite error through `guard('migrate', ...)`; the migration transaction rolls back, every `raw` keeps its value and no `schema_version` row 9 is written |
| `PRAGMA foreign_key_check` reports a violation after the migrations | `EventStoreError('IO', ...)`, rolled back, unchanged; migration 9 writes no key column, so it cannot cause one |
| The on-disk version is above 9 (a newer build's file) | `EventStoreError('SCHEMA_MISMATCH', ...)`, unchanged |
| An older build (version 8) opens a version-9 file | that build's `SCHEMA_MISMATCH`, so no build that reads `raw` meets a cleared file |

## Ordering and idempotency

Applied after migration 8, inside the same transaction as any other pending
migration. A second `migrate()` finds nothing pending and changes nothing.

## Not reversible

There is no `down` path, consistent with the file docblock of `schema.ts`. The
cleared `raw` values are discarded and nothing, including a later migration,
can recover them; the docblock above `MIGRATION_9` states this, with that
reason.
