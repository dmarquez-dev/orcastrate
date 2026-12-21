-- frozen: 20261221-1908-pod-model-backend, Gate 2
--
-- CONTRACT C3 - migration 11. Declarations only.
--
-- Source home: `const MIGRATION_11` in `src/main/store/schema.ts`, owned by
-- T2, appended to `MIGRATIONS` as `{ version: 11, sql: MIGRATION_11 }`, so
-- `CURRENT_SCHEMA_VERSION` becomes 11. The template holds EXACTLY the two
-- statements below, character for character from `CREATE` to the final `;`
-- of each, separated by one blank line, with a leading and a trailing newline
-- as `MIGRATION_10`'s template has. It interpolates nothing and carries no
-- SQL comment: its docblock in `schema.ts` carries the rationale, in the
-- style of `MIGRATION_10`'s docblock.
--
-- Checked at authoring against better-sqlite3 from the repository's own
-- node_modules: both statements parse; the objects created are exactly the
-- tables `pod_models` and `pod_secrets` and their primary-key indexes
-- `sqlite_autoindex_pod_models_1` and `sqlite_autoindex_pod_secrets_1`; each
-- table's foreign key runs from `pod_id` to `pods`.`id` with `on_delete`
-- `CASCADE`; the `pod_secrets` index covers (`pod_id`, `name`), with `pod_id`
-- leading; a TEXT value written to `ciphertext` is refused with
-- `SQLITE_CONSTRAINT_DATATYPE`; a BLOB reads back as a Node `Buffer`.
--
-- What the docblock must state, in place, citing no session and no `.sir`
-- path:
--   - `pod_models` holds at most one row per Pod: its model. No row means the
--     Pod has no model (the CLI default applies).
--   - `pod_secrets` holds at most one row per Pod and variable name: that
--     secret's ciphertext, as main's injected cipher produced it. No
--     plaintext is ever written to it.
--   - WHY TABLES AND NOT `pods` COLUMNS: as migration 10 explains, every
--     rebuild of `pods` lists every column it carries, and a child table is
--     untouched by one.
--   - Deletion goes with the Pod through `ON DELETE CASCADE`, armed by
--     `PRAGMA foreign_keys = ON`; no code path deletes these rows by hand on
--     a Pod delete.
--   - No separate index: each primary key's automatic index leads with
--     `pod_id`, the foreign-key column, and serves the cascade lookup and
--     every store query.
--   - Keys and foreign keys are named with explicit `CONSTRAINT` clauses.
--   - SHAPE ONLY: both tables start empty; no `pods`, `lanes`, `events` or
--     `pod_terminal_slash_commands` row is written. Moving a plaintext token
--     out of `env_overrides` is NOT this migration's job: it needs the
--     cipher, which a migration does not have, and it runs at startup in main
--     (the plaintext sweep, contract C4).
--   - NOT REVERSIBLE: no `down` path, as every migration here; dropping the
--     tables would discard every stored model and secret.

CREATE TABLE pod_models (
  pod_id TEXT NOT NULL
    CONSTRAINT pk_pod_models PRIMARY KEY
    CONSTRAINT fk_pod_models_pod_id REFERENCES pods(id) ON DELETE CASCADE,
  model  TEXT NOT NULL
) STRICT;

CREATE TABLE pod_secrets (
  pod_id     TEXT NOT NULL
    CONSTRAINT fk_pod_secrets_pod_id REFERENCES pods(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  ciphertext BLOB NOT NULL,
  CONSTRAINT pk_pod_secrets PRIMARY KEY (pod_id, name)
) STRICT;
