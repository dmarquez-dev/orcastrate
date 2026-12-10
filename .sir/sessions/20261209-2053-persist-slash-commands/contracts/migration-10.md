<!-- frozen: 20261209-2053-persist-slash-commands, Gate 2 -->

# CONTRACT C1 - migration 10: the `pod_terminal_slash_commands` table

Defined by T1 (database). Consumed by T3 (test), which records the commit that
ships it in `SHIPPED_BLOB` of `tests/unit/store/migration-frozen.test.ts` and
reads it through `shippedMigration(10)`; and, at runtime, by
`SqliteEventStore.migrate()`, which applies every `MIGRATIONS` entry above the
on-disk version. A migration constant is applied through that list, never
called by name.

Markdown, because the declaration is a SQLite shape, not a TypeScript type.
Declarations only: the statement, the names, the target state, the error cases.

## Source home

`src/main/store/schema.ts` (T1): a constant `MIGRATION_10` (template literal),
appended to `MIGRATIONS` as `{ version: 10, sql: MIGRATION_10 }`, so
`CURRENT_SCHEMA_VERSION` becomes 10. Migrations 1-9, their docblocks and every
line of `schema.ts` up to and including the closing backtick of `MIGRATION_9`
(`schema.ts:1081` at 7026037) are not edited.

`SCHEMA_TABLES` in `src/shared/contracts/event-store.ts` (T1) gains the entry
`'pod_terminal_slash_commands'`; its four existing entries are unchanged.

## The statement

The template holds exactly this one statement, surrounding whitespace aside:

    CREATE TABLE pod_terminal_slash_commands (
      pod_id TEXT NOT NULL
        CONSTRAINT pk_pod_terminal_slash_commands PRIMARY KEY
        CONSTRAINT fk_pod_terminal_slash_commands_pod_id REFERENCES pods(id) ON DELETE CASCADE,
      names  TEXT NOT NULL
    ) STRICT;

- `pod_id` is the Pod's id. One row per Pod at most (the primary key).
- `names` is a JSON array of strings: the Pod's stored terminal slash-command
  set, in the order it was written. A Pod with no row has nothing stored.
- The key and the foreign key are named with explicit `CONSTRAINT` clauses,
  on the precedent of `fk_pods_forked_from_pod_id` (migration 5).
- No separate index. The primary key's automatic index
  (`sqlite_autoindex_pod_terminal_slash_commands_1`) serves the foreign key's
  child lookup on `DELETE FROM pods` and both store queries, which look up by
  `pod_id`.
- The template contains no backtick and no `${`: it interpolates nothing, and
  the frozen-migration guard reads a template with a non-greedy match up to the
  first backtick. It carries no SQL comment; the rationale lives in the
  docblock above the constant.

## Target state after migration 10

- `sqlite_master` holds the table `pod_terminal_slash_commands` and its
  automatic primary-key index, and nothing else new.
- `PRAGMA table_info('pod_terminal_slash_commands')` names exactly two columns,
  `pod_id` (TEXT, NOT NULL, pk 1) and `names` (TEXT, NOT NULL, pk 0).
- `PRAGMA foreign_key_list('pod_terminal_slash_commands')` names exactly one
  key: `pod_id` to `pods(id)`, `on_delete` `CASCADE`.
- The table is empty: the migration backfills nothing.
- Every `pods`, `lanes` and `events` row is unchanged, as are their row counts.
- The DDL of every object that existed at version 9 is unchanged.
- `schema_version` gains exactly one row, version 10; versions 1-9 keep their
  `applied_at`.
- A fresh database (migrations 1-10) and a database upgraded from version 9
  end with identical `sqlite_master` DDL for every object.

## Shape change only

Migration 10 adds a table and changes no data, kept apart from any data change
so a failure is possible to isolate.

## Deletion

Deleting a Pod deletes its row here through `ON DELETE CASCADE`, which
`SqliteEventStore` arms with `PRAGMA foreign_keys = ON` in its constructor
(`sqlite-event-store.ts:81` at 7026037), exactly as it deletes the Pod's lanes
and events. No code path deletes a row here by hand.

## Why a table and not a `pods` column

`pods` has been rebuilt by create-copy-drop-rename four times (migrations 2, 3,
6 and 8), and each rebuild lists every column it carries. A column here would
be one more that every future rebuild must carry, and a rebuild that missed it
would silently discard every stored set. A child table is untouched by a
`pods` rebuild: `migrate()` suspends foreign-key enforcement around the
migration transaction, so `DROP TABLE pods` does not cascade, and the rename
re-points the `REFERENCES pods` clause, as it already does for `lanes` and
`events` (`sqlite-event-store.ts:126-139` at 7026037).

## Error cases

These surface through the existing `migrate()`; migration 10 adds no new path.

| Condition | Surfaces as |
|---|---|
| The `CREATE TABLE` fails (I/O, disk full, a table of that name exists) | the SQLite error through `guard('migrate', ...)` as `EventStoreError` (`IO`); the migration transaction rolls back and no `schema_version` row 10 is written |
| `PRAGMA foreign_key_check` reports a violation after the migrations | `EventStoreError('IO', ...)`, rolled back, unchanged; migration 10 writes no row, so it cannot cause one |
| The on-disk version is above 10 (a newer build's file) | `EventStoreError('SCHEMA_MISMATCH', ...)`, unchanged |
| An older build (version 9) opens a version-10 file | that build's `SCHEMA_MISMATCH` |

## Ordering and idempotency

Applied after migration 9, inside the same transaction as any other pending
migration. A second `migrate()` finds nothing pending and changes nothing.

## Not reversible

There is no `down` path, consistent with the file docblock of `schema.ts`.
Dropping the table would discard every stored set, and no earlier schema has
anywhere to hold one; the docblock above `MIGRATION_10` states this, with that
reason.
