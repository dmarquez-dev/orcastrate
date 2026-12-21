/**
 * Migration 11 - add the tables `pod_models` (at most one row per Pod: its
 * model) and `pod_secrets` (at most one row per Pod and variable name: that
 * secret's ciphertext).
 *
 * Every upgrade assertion runs against a REAL database brought to version 10
 * by migrations 1-10's own SQL and seeded through a raw connection, then
 * migrated by the store. Nothing is read out of migration 11's SQL string:
 * columns, keys, row values, row counts and DDL are all read back out of
 * SQLite.
 *
 * Migration 11 changes shape and no data: it adds two tables and the
 * automatic index behind each one's primary key, backfills nothing, and leaves
 * every row and the DDL of every object that existed at version 10 as it was.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { CURRENT_SCHEMA_VERSION, MIGRATIONS, SCHEMA_VERSION_DDL } from '../../../src/main/store/schema';
import { cleanupStores, fileStore, podInput, rawDb, tempDbPath } from './helpers';

afterEach(cleanupStores);

const migration = (version: number): string => {
  const found = MIGRATIONS.find((m) => m.version === version);
  if (found === undefined) throw new Error(`no migration ${version}`);
  return found.sql;
};

/** The pods columns as migration 8 left them (migrations 9 and 10 did not touch pods). */
const V10_POD_COLUMNS =
  'id, title, cwd, cc_session_id, permission_mode, env_overrides, tab_order, status, created_at, last_active_at';
/** The lanes columns as migration 7 left them (migrations 8 to 10 did not touch lanes). */
const V10_LANE_COLUMNS =
  'id, pod_id, kind, tool_use_id, agent_id, parent_lane_id, depth, subagent_type, description, status, started_at, ended_at, resumed_at';

/** The `schema_version` stamps the v10 fixture writes, one per migration 1-10. */
const V10_APPLIED_AT: Record<number, string> = {
  1: '2026-08-18T09:00:00.000Z',
  2: '2026-08-19T09:00:00.000Z',
  3: '2026-08-20T09:00:00.000Z',
  4: '2026-08-21T09:00:00.000Z',
  5: '2026-08-22T09:00:00.000Z',
  6: '2026-08-23T09:00:00.000Z',
  7: '2026-08-24T09:00:00.000Z',
  8: '2026-08-25T09:00:00.000Z',
  9: '2026-08-26T09:00:00.000Z',
  10: '2026-08-27T09:00:00.000Z',
};

/** Versions 1 through 10, ascending: the integer keys of `V10_APPLIED_AT`. */
const V10_VERSIONS: readonly number[] = Object.keys(V10_APPLIED_AT).map(Number);

/** The tables the v10 fixture holds rows in, compared row by row across the migration. */
const DATA_TABLES = ['pods', 'lanes', 'events', 'pod_terminal_slash_commands'] as const;

type Row = Record<string, unknown>;

function rows(path: string, sql: string): Row[] {
  return rawDb(path).prepare<unknown[], Row>(sql).all();
}

/** `SELECT COUNT(*)`, executed. Never a literal. */
function count(path: string, sql: string): number {
  const row = rawDb(path).prepare<unknown[], { n: number }>(sql).get();
  if (row === undefined) throw new Error(`no count for ${sql}`);
  return row.n;
}

function versions(path: string): { version: number; applied_at: string }[] {
  return rawDb(path)
    .prepare<unknown[], { version: number; applied_at: string }>(
      'SELECT version, applied_at FROM schema_version ORDER BY version',
    )
    .all();
}

/** Every sqlite_master object, by name. */
function allDdl(path: string): Row[] {
  return rows(path, 'SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY name');
}

/** The `sqlite_master` DDL of one table. */
function tableSql(path: string, table: string): string {
  const row = rawDb(path)
    .prepare<unknown[], { sql: string }>("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table);
  if (row === undefined) throw new Error(`no table ${table}`);
  return row.sql;
}

/**
 * A database at schema version 10 exactly as the previous build left it: Pods
 * `pod-a` and `pod-b`, each with `last_active_at` later than `created_at`, a
 * lane, an event and a `pod_terminal_slash_commands` row on each, all written
 * through a raw connection.
 */
function makeV10Database(): string {
  const path = tempDbPath('v10.db');
  const db = rawDb(path);
  db.exec(SCHEMA_VERSION_DDL);
  for (const v of V10_VERSIONS) db.exec(migration(v));
  const insertVersion = db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)');
  for (const v of V10_VERSIONS) insertVersion.run(v, V10_APPLIED_AT[v]);

  const insertPod = db.prepare(`INSERT INTO pods (${V10_POD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertPod.run('pod-a', 'Refactor the router', 'C:\\work\\repo', 'cc-session-a', 'auto', '{"FOO":"bar"}', 0, 'running', '2026-08-18T09:00:01.000Z', '2026-08-18T09:05:00.000Z');
  insertPod.run('pod-b', "Pod with an apostrophe ' in its title", 'C:\\work\\other', null, 'dontAsk', '{}', 1, 'closed', '2026-08-18T09:00:02.000Z', '2026-08-18T09:06:00.000Z');

  const insertLane = db.prepare(`INSERT INTO lanes (${V10_LANE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertLane.run('lane-a', 'pod-a', 'matriarch', null, null, null, 0, null, null, 'running', '2026-08-18T09:00:05.000Z', null, '2026-08-18T09:03:00.000Z');
  insertLane.run('lane-b', 'pod-b', 'matriarch', null, null, null, 0, null, null, 'stopped', '2026-08-18T09:00:08.000Z', '2026-08-18T09:07:00.000Z', null);

  const insertEvent = db.prepare(
    'INSERT INTO events (pod_id, lane_id, seq, type, payload, raw, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)',
  );
  insertEvent.run('pod-a', 'lane-a', 1, 'user_message', '{"type":"user_message","text":"go"}', '2026-08-18T09:00:10.000Z');
  insertEvent.run('pod-b', 'lane-b', 1, 'error', '{"type":"error","message":"boom"}', '2026-08-18T09:00:14.000Z');

  const insertNames = db.prepare('INSERT INTO pod_terminal_slash_commands (pod_id, names) VALUES (?, ?)');
  insertNames.run('pod-a', '["/review","/ship"]');
  insertNames.run('pod-b', '[]');

  db.close();
  return path;
}

function migrate(path: string): void {
  const store = fileStore(path);
  store.migrate();
  store.close();
}

/** A fresh file-backed database migrated to the head. */
function freshDatabase(): string {
  const path = tempDbPath('fresh.db');
  migrate(path);
  return path;
}

describe('the v10 fixture', () => {
  it('is at version 10, holds two Pods each with a lane, an event and a pod_terminal_slash_commands row, and has neither new table', () => {
    const path = makeV10Database();
    expect(V10_VERSIONS).toHaveLength(10);
    expect(versions(path).map((r) => r.version)).toEqual([...V10_VERSIONS]);
    expect(count(path, "SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('pod_models', 'pod_secrets')")).toBe(0);
    expect(count(path, 'SELECT COUNT(*) AS n FROM pods WHERE last_active_at <> created_at')).toBe(2);
    for (const pod of ['pod-a', 'pod-b']) {
      for (const table of ['lanes', 'events', 'pod_terminal_slash_commands']) {
        expect(count(path, `SELECT COUNT(*) AS n FROM ${table} WHERE pod_id = '${pod}'`), `${table} ${pod}`).toBeGreaterThan(0);
      }
    }
  });
});

describe('migration 11 shape', () => {
  it('gives pod_models exactly pod_id (TEXT, not null, the primary key) and model (TEXT, not null), and pod_secrets exactly pod_id and name (TEXT, not null, the primary key in that order) and ciphertext (BLOB, not null)', () => {
    const path = freshDatabase();
    const columns = (table: string): Row[] =>
      rows(path, `PRAGMA table_info('${table}')`).map((c) => ({
        name: c['name'],
        type: c['type'],
        notnull: c['notnull'],
        pk: c['pk'],
      }));

    expect(columns('pod_models')).toEqual([
      { name: 'pod_id', type: 'TEXT', notnull: 1, pk: 1 },
      { name: 'model', type: 'TEXT', notnull: 1, pk: 0 },
    ]);
    expect(columns('pod_secrets')).toEqual([
      { name: 'pod_id', type: 'TEXT', notnull: 1, pk: 1 },
      { name: 'name', type: 'TEXT', notnull: 1, pk: 2 },
      { name: 'ciphertext', type: 'BLOB', notnull: 1, pk: 0 },
    ]);
  });

  it('gives each table one foreign key, from pod_id to pods.id ON DELETE CASCADE, and names every key and foreign key in its DDL', () => {
    const path = freshDatabase();
    for (const table of ['pod_models', 'pod_secrets']) {
      const keys = rows(path, `PRAGMA foreign_key_list('${table}')`).map((k) => ({
        from: k['from'],
        table: k['table'],
        to: k['to'],
        on_delete: k['on_delete'],
      }));
      expect(keys, table).toEqual([{ from: 'pod_id', table: 'pods', to: 'id', on_delete: 'CASCADE' }]);
    }

    const modelsSql = tableSql(path, 'pod_models');
    expect(modelsSql).toContain('CONSTRAINT pk_pod_models PRIMARY KEY');
    expect(modelsSql).toContain('CONSTRAINT fk_pod_models_pod_id REFERENCES pods(id)');
    const secretsSql = tableSql(path, 'pod_secrets');
    expect(secretsSql).toContain('CONSTRAINT pk_pod_secrets PRIMARY KEY');
    expect(secretsSql).toContain('CONSTRAINT fk_pod_secrets_pod_id REFERENCES pods(id)');
  });
});

describe('migration 11 leaves the version 10 schema as it was', () => {
  it('keeps the sql of every object version 10 held, and adds exactly the tables pod_models and pod_secrets and their indexes sqlite_autoindex_pod_models_1 and sqlite_autoindex_pod_secrets_1', () => {
    const path = makeV10Database();
    const before = allDdl(path);
    const namesBefore = new Set(before.map((o) => o['name']));
    expect(before.length).toBeGreaterThan(0);

    migrate(path);

    const after = allDdl(path);
    expect(after.filter((o) => namesBefore.has(o['name']))).toEqual(before);
    expect(
      after
        .filter((o) => !namesBefore.has(o['name']))
        .map((o) => ({ type: o['type'], name: o['name'], tbl_name: o['tbl_name'] })),
    ).toEqual([
      { type: 'table', name: 'pod_models', tbl_name: 'pod_models' },
      { type: 'table', name: 'pod_secrets', tbl_name: 'pod_secrets' },
      { type: 'index', name: 'sqlite_autoindex_pod_models_1', tbl_name: 'pod_models' },
      { type: 'index', name: 'sqlite_autoindex_pod_secrets_1', tbl_name: 'pod_secrets' },
    ]);
  });
});

describe('migration 11 changes no data', () => {
  it('leaves every pods, lanes, events and pod_terminal_slash_commands row as it was, and both new tables empty', () => {
    const path = makeV10Database();
    const before = Object.fromEntries(
      DATA_TABLES.map((table) => [table, rows(path, `SELECT * FROM ${table} ORDER BY rowid`)]),
    );
    for (const table of DATA_TABLES) expect(before[table]?.length, table).toBeGreaterThan(0);

    migrate(path);

    for (const table of DATA_TABLES) {
      expect(rows(path, `SELECT * FROM ${table} ORDER BY rowid`), table).toEqual(before[table]);
    }
    expect(count(path, 'SELECT COUNT(*) AS n FROM pod_models')).toBe(0);
    expect(count(path, 'SELECT COUNT(*) AS n FROM pod_secrets')).toBe(0);
  });

  it('reads an existing Pod back with model null and secretNames [] through getPod and listPods', () => {
    const path = makeV10Database();
    const store = fileStore(path);
    store.migrate();

    for (const id of ['pod-a', 'pod-b']) {
      const pod = store.getPod(id);
      expect(pod?.model, id).toBeNull();
      expect(pod?.secretNames, id).toEqual([]);
    }
    const listed = store.listPods();
    expect(listed.map((p) => p.id)).toEqual(['pod-a', 'pod-b']);
    for (const pod of listed) {
      expect(pod.model, pod.id).toBeNull();
      expect(pod.secretNames, pod.id).toEqual([]);
    }
  });
});

describe('migration 11 is appended, not edited in', () => {
  it('adds exactly one schema_version row, version 11, keeps the applied_at of 1 to 10, and a second migrate() adds no row', () => {
    const path = makeV10Database();
    migrate(path);
    const after = versions(path);
    expect(after.map((r) => r.version)).toEqual([...V10_VERSIONS, 11]);
    for (const v of V10_VERSIONS) {
      expect(after.find((r) => r.version === v)?.applied_at, `version ${v}`).toBe(V10_APPLIED_AT[v]);
    }

    migrate(path);

    expect(versions(path)).toEqual(after);
  });

  it('is the last entry: MIGRATIONS versions end at 11 and CURRENT_SCHEMA_VERSION is 11', () => {
    expect(MIGRATIONS.map((m) => m.version).slice(-2)).toEqual([10, 11]);
    expect(CURRENT_SCHEMA_VERSION).toBe(11);
  });
});

describe('fresh and upgraded-from-v10 databases converge', () => {
  it('produces the same sqlite_master DDL for every object, pod_models and pod_secrets included, whether built fresh or upgraded from v10', () => {
    const fresh = allDdl(freshDatabase());
    const upgradedPath = makeV10Database();
    migrate(upgradedPath);
    expect(fresh.map((o) => o['name'])).toEqual(
      expect.arrayContaining(['pod_models', 'pod_secrets', 'sqlite_autoindex_pod_models_1', 'sqlite_autoindex_pod_secrets_1']),
    );
    expect(allDdl(upgradedPath)).toEqual(fresh);
  });
});

describe('deletion cascades', () => {
  it('deleting a Pod with a model and two secrets leaves no pod_models and no pod_secrets row for it, and keeps another Pod\'s', () => {
    const path = tempDbPath();
    const store = fileStore(path);
    store.migrate();
    const secrets = { ALPHA: new Uint8Array([1, 2]), BETA: new Uint8Array([3, 4]) };
    const doomed = store.createPod(podInput({ id: 'doomed', model: 'opus', secrets }));
    const kept = store.createPod(podInput({ id: 'kept', model: 'haiku', secrets }));
    const db = rawDb(path);
    const rowsFor = (table: string, podId: string): number =>
      db.prepare<unknown[], { n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE pod_id = ?`).get(podId)?.n ?? -1;
    expect(rowsFor('pod_models', doomed.id)).toBe(1);
    expect(rowsFor('pod_secrets', doomed.id)).toBe(2);

    store.deletePod(doomed.id);

    expect(rowsFor('pod_models', doomed.id)).toBe(0);
    expect(rowsFor('pod_secrets', doomed.id)).toBe(0);
    expect(rowsFor('pod_models', kept.id)).toBe(1);
    expect(rowsFor('pod_secrets', kept.id)).toBe(2);
  });
});
