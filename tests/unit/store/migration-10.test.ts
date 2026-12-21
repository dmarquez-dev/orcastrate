/**
 * Migration 10 - add the `pod_terminal_slash_commands` table: one row per Pod
 * at most, keyed by `pod_id`, whose `names` holds the Pod's stored terminal
 * slash-command set as a JSON array of strings.
 *
 * Every assertion runs against a REAL database brought to version 9 by
 * migrations 1-9's own SQL and seeded through a raw connection, then migrated
 * by the store. Nothing is read out of migration 10's SQL string: columns,
 * foreign keys, row values, row counts and DDL are all read back out of
 * SQLite.
 *
 * Migration 10 changes shape and no data: it adds one table (and the automatic
 * index behind its primary key), backfills nothing, and leaves every row and
 * the DDL of every object that existed at version 9 as it was.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { CURRENT_SCHEMA_VERSION, MIGRATIONS, SCHEMA_VERSION_DDL } from '../../../src/main/store/schema';
import { cleanupStores, fileStore, rawDb, tempDbPath } from './helpers';

afterEach(cleanupStores);

const migration = (version: number): string => {
  const found = MIGRATIONS.find((m) => m.version === version);
  if (found === undefined) throw new Error(`no migration ${version}`);
  return found.sql;
};

const NEW_TABLE = 'pod_terminal_slash_commands';
const NEW_INDEX = 'sqlite_autoindex_pod_terminal_slash_commands_1';

/** The pods columns as migration 8 left them (migration 9 did not touch pods). */
const V9_POD_COLUMNS =
  'id, title, cwd, cc_session_id, permission_mode, env_overrides, tab_order, status, created_at, last_active_at';
/** The lanes columns as migration 7 left them (migrations 8 and 9 did not touch lanes). */
const V9_LANE_COLUMNS =
  'id, pod_id, kind, tool_use_id, agent_id, parent_lane_id, depth, subagent_type, description, status, started_at, ended_at, resumed_at';

/** The `schema_version` stamps the v9 fixture writes, one per migration 1-9. */
const V9_APPLIED_AT: Record<number, string> = {
  1: '2026-08-18T09:00:00.000Z',
  2: '2026-08-19T09:00:00.000Z',
  3: '2026-08-20T09:00:00.000Z',
  4: '2026-08-21T09:00:00.000Z',
  5: '2026-08-22T09:00:00.000Z',
  6: '2026-08-23T09:00:00.000Z',
  7: '2026-08-24T09:00:00.000Z',
  8: '2026-08-25T09:00:00.000Z',
  9: '2026-08-26T09:00:00.000Z',
};

/** Versions 1 through 9, ascending: the integer keys of `V9_APPLIED_AT`. */
const V9_VERSIONS: readonly number[] = Object.keys(V9_APPLIED_AT).map(Number);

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

function counts(path: string): { pods: number; lanes: number; events: number } {
  return {
    pods: count(path, 'SELECT COUNT(*) AS n FROM pods'),
    lanes: count(path, 'SELECT COUNT(*) AS n FROM lanes'),
    events: count(path, 'SELECT COUNT(*) AS n FROM events'),
  };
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

function hasNewTable(path: string): boolean {
  return count(path, `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = '${NEW_TABLE}'`) > 0;
}

/**
 * A database at schema version 9 exactly as the previous build left it: Pods
 * `pod-a` and `pod-b`, each with `last_active_at` later than `created_at`, at
 * least one lane and at least one event on each, all written through a raw
 * connection. `events.raw` is NULL on every row, as migration 9 left it.
 */
function makeV9Database(): string {
  const path = tempDbPath('v9.db');
  const db = rawDb(path);
  db.exec(SCHEMA_VERSION_DDL);
  for (const v of V9_VERSIONS) db.exec(migration(v));
  const insertVersion = db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)');
  for (const v of V9_VERSIONS) insertVersion.run(v, V9_APPLIED_AT[v]);

  const insertPod = db.prepare(`INSERT INTO pods (${V9_POD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertPod.run('pod-a', 'Refactor the router', 'C:\\work\\repo', 'cc-session-a', 'auto', '{"FOO":"bar"}', 0, 'running', '2026-08-18T09:00:01.000Z', '2026-08-18T09:05:00.000Z');
  insertPod.run('pod-b', "Pod with an apostrophe ' in its title", 'C:\\work\\other', null, 'dontAsk', '{}', 1, 'closed', '2026-08-18T09:00:02.000Z', '2026-08-18T09:06:00.000Z');

  const insertLane = db.prepare(`INSERT INTO lanes (${V9_LANE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertLane.run('lane-a', 'pod-a', 'matriarch', null, null, null, 0, null, null, 'running', '2026-08-18T09:00:05.000Z', null, '2026-08-18T09:03:00.000Z');
  insertLane.run('lane-a-calf', 'pod-a', 'calf', 'toolu_01', 'agent-7', 'lane-a', 1, 'reviewer', 'review it', 'done', '2026-08-18T09:00:06.000Z', '2026-08-18T09:04:00.000Z', null);
  insertLane.run('lane-b', 'pod-b', 'matriarch', null, null, null, 0, null, null, 'stopped', '2026-08-18T09:00:08.000Z', '2026-08-18T09:07:00.000Z', null);

  const insertEvent = db.prepare(
    'INSERT INTO events (pod_id, lane_id, seq, type, payload, raw, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)',
  );
  insertEvent.run('pod-a', 'lane-a', 1, 'user_message', '{"type":"user_message","text":"go"}', '2026-08-18T09:00:10.000Z');
  insertEvent.run('pod-a', 'lane-a-calf', 2, 'assistant_text', '{"type":"assistant_text","text":"working"}', '2026-08-18T09:00:11.000Z');
  insertEvent.run('pod-b', 'lane-b', 1, 'error', '{"type":"error","message":"boom"}', '2026-08-18T09:00:14.000Z');

  db.close();
  return path;
}

function migrate(path: string): void {
  const store = fileStore(path);
  store.migrate();
  store.close();
}

describe('the v9 fixture', () => {
  it('is at version 9, holds two Pods with a lane and an event on each, and has no pod_terminal_slash_commands table', () => {
    const path = makeV9Database();
    expect(V9_VERSIONS).toHaveLength(9);
    expect(versions(path).map((r) => r.version)).toEqual([...V9_VERSIONS]);
    expect(count(path, 'SELECT MAX(version) AS n FROM schema_version')).toBe(9);
    expect(hasNewTable(path)).toBe(false);
    expect(count(path, 'SELECT COUNT(*) AS n FROM pods')).toBeGreaterThanOrEqual(2);
    expect(count(path, 'SELECT COUNT(*) AS n FROM pods WHERE last_active_at <> created_at')).toBeGreaterThanOrEqual(1);
    for (const pod of ['pod-a', 'pod-b']) {
      expect(count(path, `SELECT COUNT(*) AS n FROM lanes WHERE pod_id = '${pod}'`), pod).toBeGreaterThan(0);
      expect(count(path, `SELECT COUNT(*) AS n FROM events WHERE pod_id = '${pod}'`), pod).toBeGreaterThan(0);
    }
  });
});

describe('migration 10 adds the pod_terminal_slash_commands table', () => {
  it('names exactly pod_id (TEXT, not null, the primary key) and names (TEXT, not null), one foreign key from pod_id to pods.id ON DELETE CASCADE, and holds no row', () => {
    const path = makeV9Database();
    migrate(path);

    const columns = rows(path, `PRAGMA table_info('${NEW_TABLE}')`).map((c) => ({
      name: c['name'],
      type: c['type'],
      notnull: c['notnull'],
      pk: c['pk'],
    }));
    expect(columns).toEqual([
      { name: 'pod_id', type: 'TEXT', notnull: 1, pk: 1 },
      { name: 'names', type: 'TEXT', notnull: 1, pk: 0 },
    ]);

    const keys = rows(path, `PRAGMA foreign_key_list('${NEW_TABLE}')`).map((k) => ({
      from: k['from'],
      table: k['table'],
      to: k['to'],
      on_delete: k['on_delete'],
    }));
    expect(keys).toEqual([{ from: 'pod_id', table: 'pods', to: 'id', on_delete: 'CASCADE' }]);

    expect(count(path, `SELECT COUNT(*) AS n FROM ${NEW_TABLE}`)).toBe(0);
  });
});

describe('migration 10 changes no data', () => {
  it('leaves every pods, lanes and events row, and the three row counts, as they were', () => {
    const path = makeV9Database();
    const podsBefore = rows(path, 'SELECT * FROM pods ORDER BY id');
    const lanesBefore = rows(path, 'SELECT * FROM lanes ORDER BY id');
    const eventsBefore = rows(path, 'SELECT * FROM events ORDER BY id');
    const countsBefore = counts(path);
    expect(podsBefore.length).toBeGreaterThan(0);

    migrate(path);

    expect(rows(path, 'SELECT * FROM pods ORDER BY id')).toEqual(podsBefore);
    expect(rows(path, 'SELECT * FROM lanes ORDER BY id')).toEqual(lanesBefore);
    expect(rows(path, 'SELECT * FROM events ORDER BY id')).toEqual(eventsBefore);
    expect(counts(path)).toEqual(countsBefore);
  });
});

describe('migration 10 leaves the version 9 schema as it was', () => {
  it('keeps the sql of every object version 9 held, and adds only the table pod_terminal_slash_commands and its index sqlite_autoindex_pod_terminal_slash_commands_1, then migration 11\'s tables pod_models and pod_secrets and their indexes sqlite_autoindex_pod_models_1 and sqlite_autoindex_pod_secrets_1', () => {
    const path = makeV9Database();
    const before = allDdl(path);
    const namesBefore = new Set(before.map((o) => o['name']));
    expect(before.length).toBeGreaterThan(0);

    migrate(path);

    // The store migrates to the head, so migration 11's objects are added too.
    const after = allDdl(path);
    expect(after.filter((o) => namesBefore.has(o['name']))).toEqual(before);
    expect(
      after
        .filter((o) => !namesBefore.has(o['name']))
        .map((o) => ({ type: o['type'], name: o['name'], tbl_name: o['tbl_name'] })),
    ).toEqual([
      { type: 'table', name: 'pod_models', tbl_name: 'pod_models' },
      { type: 'table', name: 'pod_secrets', tbl_name: 'pod_secrets' },
      { type: 'table', name: NEW_TABLE, tbl_name: NEW_TABLE },
      { type: 'index', name: 'sqlite_autoindex_pod_models_1', tbl_name: 'pod_models' },
      { type: 'index', name: 'sqlite_autoindex_pod_secrets_1', tbl_name: 'pod_secrets' },
      { type: 'index', name: NEW_INDEX, tbl_name: NEW_TABLE },
    ]);
  });
});

describe('migration 10 is appended, not edited in', () => {
  it('adds schema_version rows 10 and 11, keeps the applied_at of 1-9, and a second migrate() adds no row and changes no DDL', () => {
    const path = makeV9Database();
    migrate(path);
    const after = versions(path);
    expect(after.map((r) => r.version)).toEqual([...V9_VERSIONS, 10, 11]);
    for (const v of V9_VERSIONS) {
      expect(after.find((r) => r.version === v)?.applied_at, `version ${v}`).toBe(V9_APPLIED_AT[v]);
    }
    const ddlAfterFirst = allDdl(path);

    migrate(path);

    expect(versions(path)).toEqual(after);
    expect(allDdl(path)).toEqual(ddlAfterFirst);
  });

  it('is followed only by migration 11: MIGRATIONS versions read 1 to 11 and CURRENT_SCHEMA_VERSION is 11', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(CURRENT_SCHEMA_VERSION).toBe(11);
  });
});

describe('fresh and upgraded-from-v9 databases converge', () => {
  it('produces the same sqlite_master DDL for every object, pod_terminal_slash_commands included, whether built fresh or upgraded from v9', () => {
    const freshPath = tempDbPath('fresh.db');
    migrate(freshPath);
    const upgradedPath = makeV9Database();
    migrate(upgradedPath);
    const fresh = allDdl(freshPath);
    expect(fresh.map((o) => o['name'])).toEqual(expect.arrayContaining([NEW_TABLE, NEW_INDEX]));
    expect(allDdl(upgradedPath)).toEqual(fresh);
  });
});
