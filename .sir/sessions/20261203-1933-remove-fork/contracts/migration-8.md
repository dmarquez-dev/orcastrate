<!-- frozen: 20261203-1933-remove-fork, Gate 2 -->

# CONTRACT C2 - migration 8: `pods` without the ancestry columns

Defined by T1 (database). Consumed by T4 (test), which records the commit
that ships it in `SHIPPED_BLOB` of `tests/unit/store/migration-frozen.test.ts`
and reads it through `shippedMigration(8)`; and, at runtime, by
`SqliteEventStore.migrate()`, which applies every `MIGRATIONS` entry above the
on-disk version. A migration constant is applied through that list, never
called by name.

Markdown, because the declaration is a SQLite schema state, not a TypeScript
type. Declarations only: the target state, the names, the error cases. No SQL
text is frozen here beyond the names below; the in-repo shape precedent is
`MIGRATION_6` in `src/main/store/schema.ts`.

## Source home

`src/main/store/schema.ts` (T1): a constant `MIGRATION_8` (template literal),
appended to `MIGRATIONS` as `{ version: 8, sql: MIGRATION_8 }`, so
`CURRENT_SCHEMA_VERSION` becomes 8. Migrations 1-7 render byte-identically to
the blobs that shipped them (the frozen-migration guard); their SQL and the
prose of migration 5 are not edited.

## Pinned lists

Two new migration-local constants, written out, never derived from the live
`PERMISSION_MODES` / `POD_STATUSES` and never shared with migration 6's:

| Name | Members, in this order | Declared as |
|---|---|---|
| `MIGRATION_8_PERMISSION_MODES` | `default`, `acceptEdits`, `plan`, `bypassPermissions`, `dontAsk`, `auto` | `[...] as const satisfies readonly PermissionMode[]` |
| `MIGRATION_8_POD_STATUSES` | `closed`, `idle`, `running`, `waiting`, `beached` | `[...] as const satisfies readonly PodStatus[]` |

Both are the same members, in the same order, as `MIGRATION_6_PERMISSION_MODES`
and `MIGRATION_6_POD_STATUSES` (schema.ts:339-346 and :358-364 at b76ddf4), so
the CHECK constraints admit exactly what they admitted at version 7. They
become the schema head: `_UncoveredAtSchemaHead` and
`_PodStatusCoveredAtSchemaHead` are keyed to them instead of migration 6's.
The declaration form must stay readable by `readEnum` in the frozen-migration
guard: `const NAME = [ ... ] as const`, with no `]` inside the array.

## Target state of `pods` after migration 8

A STRICT table named `pods` with exactly these ten columns, in this order:

| # | Column | Type | Constraint |
|---|---|---|---|
| 1 | `id` | TEXT | PRIMARY KEY |
| 2 | `title` | TEXT | NOT NULL |
| 3 | `cwd` | TEXT | NOT NULL |
| 4 | `cc_session_id` | TEXT | nullable |
| 5 | `permission_mode` | TEXT | NOT NULL, CHECK IN `MIGRATION_8_PERMISSION_MODES` |
| 6 | `env_overrides` | TEXT | NOT NULL DEFAULT `'{}'` |
| 7 | `tab_order` | INTEGER | NOT NULL |
| 8 | `status` | TEXT | NOT NULL, CHECK IN `MIGRATION_8_POD_STATUSES` |
| 9 | `created_at` | TEXT | NOT NULL |
| 10 | `last_active_at` | TEXT | NOT NULL |

- `forked_from_pod_id` and `forked_from_cc_session_id` are gone.
- `pods` declares no foreign key: `PRAGMA foreign_key_list('pods')` is empty,
  so `fk_pods_forked_from_pod_id` is gone.
- `pods` carries no index of its own: `PRAGMA index_list('pods')` lists only
  the primary key's autoindex (origin `pk`); `idx_pods_forked_from` is absent
  from `sqlite_master`.
- `lanes.pod_id` and `events.pod_id` still reference `pods(id)` `ON DELETE
  CASCADE`; `PRAGMA foreign_key_list` of `lanes` and of `events` is unchanged.
- Every index on `lanes` and `events` keeps the DDL it had at version 7.

## Data

- Every `pods` row survives with the same values in all ten columns. A Pod
  that was a fork stays as an ordinary Pod with its own lanes and events; only
  its two ancestry values are discarded.
- `pods`, `lanes` and `events` row counts are unchanged.
- No `lanes` or `events` row is written.
- `schema_version` gains exactly one row, version 8; versions 1-7 keep their
  `applied_at`.
- A fresh database (migrations 1-8) and a database upgraded from version 7
  end with identical `sqlite_master` DDL for every object.
- The template contains no `forked_from` text: the rationale lives in the
  docblock above the constant, not in SQL comments.

## Procedure

The 12-step rebuild `MIGRATION_6` uses (create `pods_new`, copy the ten columns
with one `INSERT ... SELECT`, `DROP TABLE pods`, rename), relying on
`SqliteEventStore.migrate()` suspending `PRAGMA foreign_keys` around the
migration transaction. No index is recreated, because none is left on `pods`.

## Error cases

These surface through the existing `migrate()`; migration 8 adds no new path.

| Condition | Surfaces as |
|---|---|
| `PRAGMA foreign_key_check` reports any violation after the migration | `EventStoreError('IO', 'migration left N orphaned row(s); rolled back (versions ...)')`, the transaction rolls back and no `schema_version` row 8 is written |
| A `pods` row violates the CHECK constraints (impossible from a version-7 database, whose constraints are identical) | the SQLite CHECK error through `guard('migrate', ...)`, rolled back |
| The on-disk version is above 8 (a newer build's file) | `EventStoreError('SCHEMA_MISMATCH', ...)`, unchanged |
| An older build (version 7) opens a version-8 file | that build's `SCHEMA_MISMATCH`, so no old reader meets the new shape |

## Ordering and idempotency

Applied after migration 7, inside the same transaction as any other pending
migration. A second `migrate()` finds nothing pending and changes nothing.

## Not reversible

There is no `down` path, consistent with the file docblock. The ancestry values
are discarded and no later migration can recover them; the docblock above
`MIGRATION_8` states this, with that reason.
