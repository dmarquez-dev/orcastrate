/**
 * Migration 8 — remove Pod ancestry by rebuilding `pods` without
 * `forked_from_pod_id`, `forked_from_cc_session_id`, their named foreign key
 * and their index.
 *
 * Every assertion runs against a REAL database brought to version 7 by
 * migrations 1-7's own SQL and seeded through a raw connection — including a
 * former fork carrying both ancestry values — then migrated by the store.
 * Nothing is read out of migration 8's SQL string: columns, foreign keys,
 * indexes, constraints and row values are all read back out of SQLite.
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

/** The ten columns `pods` has after migration 8, in table order. */
const POD_COLUMNS_AFTER = [
  'id',
  'title',
  'cwd',
  'cc_session_id',
  'permission_mode',
  'env_overrides',
  'tab_order',
  'status',
  'created_at',
  'last_active_at',
] as const;

const SIX_MODES = ['default', 'acceptEdits', 'plan', 'bypassPermissions', 'dontAsk', 'auto'] as const;
const FIVE_STATUSES = ['closed', 'idle', 'running', 'waiting', 'beached'] as const;

/** The pods columns as migration 6 left them (migration 7 did not touch pods). */
const V7_POD_COLUMNS =
  'id, title, cwd, cc_session_id, permission_mode, env_overrides, tab_order, status, created_at, last_active_at, forked_from_pod_id, forked_from_cc_session_id';
/** The lanes columns as migration 7 left them. */
const V7_LANE_COLUMNS =
  'id, pod_id, kind, tool_use_id, agent_id, parent_lane_id, depth, subagent_type, description, status, started_at, ended_at, resumed_at';

const V7_APPLIED_AT: Record<number, string> = {
  1: '2026-08-18T09:00:00.000Z',
  2: '2026-08-19T09:00:00.000Z',
  3: '2026-08-20T09:00:00.000Z',
  4: '2026-08-21T09:00:00.000Z',
  5: '2026-08-22T09:00:00.000Z',
  6: '2026-08-23T09:00:00.000Z',
  7: '2026-08-24T09:00:00.000Z',
};

/** The ten surviving columns of every pods row, ordered by id. */
function podRows(path: string): Record<string, unknown>[] {
  return rawDb(path)
    .prepare<unknown[], Record<string, unknown>>(`SELECT ${POD_COLUMNS_AFTER.join(', ')} FROM pods ORDER BY id`)
    .all();
}

/** `SELECT COUNT(*)`, executed. Never a literal. */
function count(path: string, table: string, podId?: string): number {
  const db = rawDb(path);
  const row =
    podId === undefined
      ? db.prepare<unknown[], { n: number }>(`SELECT COUNT(*) AS n FROM ${table}`).get()
      : db.prepare<unknown[], { n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE pod_id = ?`).get(podId);
  if (row === undefined) throw new Error(`no count for ${table}`);
  return row.n;
}

function counts(path: string): { pods: number; lanes: number; events: number } {
  return { pods: count(path, 'pods'), lanes: count(path, 'lanes'), events: count(path, 'events') };
}

function versions(path: string): { version: number; applied_at: string }[] {
  return rawDb(path)
    .prepare<unknown[], { version: number; applied_at: string }>(
      'SELECT version, applied_at FROM schema_version ORDER BY version',
    )
    .all();
}

function foreignKeys(path: string, table: string): Record<string, unknown>[] {
  return rawDb(path).prepare<unknown[], Record<string, unknown>>(`PRAGMA foreign_key_list('${table}')`).all();
}

/** `name -> sql` of every index on `table`, read out of sqlite_master. */
function indexDdl(path: string, table: string): Record<string, string | null> {
  return Object.fromEntries(
    rawDb(path)
      .prepare<unknown[], { name: string; sql: string | null }>(
        "SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? ORDER BY name",
      )
      .all(table)
      .map((r) => [r.name, r.sql]),
  );
}

/** Every sqlite_master object, by name. */
function allDdl(path: string): { type: string; name: string; tbl_name: string; sql: string | null }[] {
  return rawDb(path)
    .prepare<unknown[], { type: string; name: string; tbl_name: string; sql: string | null }>(
      'SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY name',
    )
    .all();
}

/**
 * A database at schema version 7 exactly as the previous build left it: Pod
 * `pod-a`, and Pod `pod-b`, a former fork of `pod-a` carrying both ancestry
 * values. Each Pod has a `created_at` different from its `last_active_at`, at
 * least one lane and at least one event, all written through a raw
 * connection.
 */
function makeV7Database(): string {
  const path = tempDbPath('v7.db');
  const db = rawDb(path);
  db.exec(SCHEMA_VERSION_DDL);
  for (const v of [1, 2, 3, 4, 5, 6, 7]) db.exec(migration(v));
  const insertVersion = db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)');
  for (const v of [1, 2, 3, 4, 5, 6, 7]) insertVersion.run(v, V7_APPLIED_AT[v]);

  const insertPod = db.prepare(`INSERT INTO pods (${V7_POD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertPod.run('pod-a', 'Refactor the router', 'C:\\work\\repo', 'cc-session-a', 'auto', '{"FOO":"bar"}', 0, 'running', '2026-08-18T09:00:01.000Z', '2026-08-18T09:05:00.000Z', null, null);
  insertPod.run('pod-b', "A former fork with an apostrophe ' and unicode 🐋", 'C:\\work\\repo', 'cc-session-b', 'dontAsk', '{}', 1, 'closed', '2026-08-18T09:00:02.000Z', '2026-08-18T09:06:00.000Z', 'pod-a', 'cc-session-a');

  const insertLane = db.prepare(`INSERT INTO lanes (${V7_LANE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertLane.run('lane-a', 'pod-a', 'matriarch', null, null, null, 0, null, null, 'running', '2026-08-18T09:00:05.000Z', null, '2026-08-18T09:03:00.000Z');
  insertLane.run('lane-a-calf', 'pod-a', 'calf', 'toolu_01', 'agent-7', 'lane-a', 1, 'reviewer', 'review it', 'done', '2026-08-18T09:00:06.000Z', '2026-08-18T09:04:00.000Z', null);
  insertLane.run('lane-b', 'pod-b', 'matriarch', null, null, null, 0, null, null, 'stopped', '2026-08-18T09:00:08.000Z', '2026-08-18T09:07:00.000Z', null);

  const insertEvent = db.prepare(
    'INSERT INTO events (pod_id, lane_id, seq, type, payload, raw, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  insertEvent.run('pod-a', 'lane-a', 1, 'user_message', '{"text":"go"}', null, '2026-08-18T09:00:10.000Z');
  insertEvent.run('pod-a', 'lane-a-calf', 2, 'assistant_text', '{"text":"working"}', '{"raw":true}', '2026-08-18T09:00:11.000Z');
  insertEvent.run('pod-b', 'lane-b', 1, 'error', '{"message":"boom"}', null, '2026-08-18T09:00:14.000Z');

  db.close();
  return path;
}

function migrate(path: string): void {
  const store = fileStore(path);
  store.migrate();
  store.close();
}

describe('the v7 fixture', () => {
  it('is at version 7 and holds a former fork whose ancestry names the other Pod', () => {
    const path = makeV7Database();
    expect(versions(path).map((r) => r.version)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const fork = rawDb(path)
      .prepare<unknown[], Record<string, unknown>>(
        "SELECT forked_from_pod_id, forked_from_cc_session_id FROM pods WHERE id = 'pod-b'",
      )
      .get();
    expect(fork).toEqual({ forked_from_pod_id: 'pod-a', forked_from_cc_session_id: 'cc-session-a' });
    for (const row of podRows(path)) expect(row['created_at']).not.toBe(row['last_active_at']);
    for (const pod of ['pod-a', 'pod-b']) {
      expect(count(path, 'lanes', pod), pod).toBeGreaterThan(0);
      expect(count(path, 'events', pod), pod).toBeGreaterThan(0);
    }
  });
});

describe('the pods shape after migration 8', () => {
  it('has exactly the ten Pod columns, in order, and no ancestry column', () => {
    const path = makeV7Database();
    migrate(path);
    const columns = rawDb(path)
      .prepare<unknown[], { name: string }>("PRAGMA table_info('pods')")
      .all()
      .map((c) => c.name);
    expect(columns).toEqual([...POD_COLUMNS_AFTER]);
  });

  it('declares no foreign key on pods and leaves the lanes and events foreign keys as they were', () => {
    const path = makeV7Database();
    const lanesBefore = foreignKeys(path, 'lanes');
    const eventsBefore = foreignKeys(path, 'events');
    expect(lanesBefore.length).toBeGreaterThan(0);
    expect(eventsBefore.length).toBeGreaterThan(0);
    migrate(path);
    expect(foreignKeys(path, 'pods')).toEqual([]);
    expect(foreignKeys(path, 'lanes')).toEqual(lanesBefore);
    expect(foreignKeys(path, 'events')).toEqual(eventsBefore);
  });

  it('drops idx_pods_forked_from, leaves pods only its primary-key autoindex, and keeps every lanes and events index', () => {
    const path = makeV7Database();
    const lanesBefore = indexDdl(path, 'lanes');
    const eventsBefore = indexDdl(path, 'events');
    expect(Object.keys(lanesBefore).length).toBeGreaterThan(0);
    expect(Object.keys(eventsBefore).length).toBeGreaterThan(0);
    migrate(path);
    const db = rawDb(path);
    expect(
      db.prepare<unknown[], { n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'idx_pods_forked_from'").get()?.n,
    ).toBe(0);
    const podIndexes = db
      .prepare<unknown[], { origin: string }>("PRAGMA index_list('pods')")
      .all()
      .map((ix) => ix.origin);
    expect(podIndexes).toEqual(['pk']);
    expect(indexDdl(path, 'lanes')).toEqual(lanesBefore);
    expect(indexDdl(path, 'events')).toEqual(eventsBefore);
  });
});

describe('migration 8 preserves every row', () => {
  it('keeps every pods row value in all ten columns identical, the former fork included', () => {
    const path = makeV7Database();
    const before = podRows(path);
    expect(before.map((r) => r['id'])).toEqual(['pod-a', 'pod-b']);
    migrate(path);
    expect(podRows(path)).toEqual(before);
  });

  it('keeps the pods, lanes and events row counts', () => {
    const path = makeV7Database();
    const before = counts(path);
    migrate(path);
    expect(counts(path)).toEqual(before);
  });
});

describe('migration 8 does not cascade the store away', () => {
  it('leaves PRAGMA foreign_key_check clean', () => {
    const path = makeV7Database();
    migrate(path);
    expect(rawDb(path).pragma('foreign_key_check')).toEqual([]);
  });

  it("deleting the former fork removes exactly its lanes and events and leaves the other Pod's", () => {
    const path = makeV7Database();
    migrate(path);
    const keptLanes = count(path, 'lanes', 'pod-a');
    const keptEvents = count(path, 'events', 'pod-a');
    const forkLanes = count(path, 'lanes', 'pod-b');
    const forkEvents = count(path, 'events', 'pod-b');
    expect(forkLanes).toBeGreaterThan(0);
    expect(forkEvents).toBeGreaterThan(0);
    const totals = counts(path);

    rawDb(path).prepare("DELETE FROM pods WHERE id = 'pod-b'").run(); // foreign_keys = ON

    expect(count(path, 'lanes', 'pod-b')).toBe(0);
    expect(count(path, 'events', 'pod-b')).toBe(0);
    expect(count(path, 'lanes', 'pod-a')).toBe(keptLanes);
    expect(count(path, 'events', 'pod-a')).toBe(keptEvents);
    expect(counts(path)).toEqual({
      pods: totals.pods - 1,
      lanes: totals.lanes - forkLanes,
      events: totals.events - forkEvents,
    });
  });
});

describe('the rebuilt CHECK constraints', () => {
  it('accepts each of the six SDK permission modes and refuses manual', () => {
    const path = makeV7Database();
    migrate(path);
    const db = rawDb(path);
    for (const mode of SIX_MODES) {
      expect(() => db.prepare('UPDATE pods SET permission_mode = ? WHERE id = ?').run(mode, 'pod-a'), mode).not.toThrow();
      expect(db.prepare<unknown[], { m: string }>("SELECT permission_mode AS m FROM pods WHERE id = 'pod-a'").get()?.m).toBe(mode);
    }
    expect(() =>
      db.prepare('UPDATE pods SET permission_mode = ? WHERE id = ?').run('manual', 'pod-a'),
    ).toThrowError(/CHECK constraint failed/i);
  });

  it('accepts each of the five Pod statuses and refuses one outside them', () => {
    const path = makeV7Database();
    migrate(path);
    const db = rawDb(path);
    for (const status of FIVE_STATUSES) {
      expect(() => db.prepare('UPDATE pods SET status = ? WHERE id = ?').run(status, 'pod-a'), status).not.toThrow();
      expect(db.prepare<unknown[], { s: string }>("SELECT status AS s FROM pods WHERE id = 'pod-a'").get()?.s).toBe(status);
    }
    expect(() =>
      db.prepare('UPDATE pods SET status = ? WHERE id = ?').run('capsized', 'pod-a'),
    ).toThrowError(/CHECK constraint failed/i);
  });
});

describe('migration 8 is appended, not edited in', () => {
  it('adds schema_version rows 8 to 11, keeps the applied_at of 1-7, and a second migrate() adds none', () => {
    const path = makeV7Database();
    migrate(path);
    const after = versions(path);
    expect(after.map((r) => r.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const v of [1, 2, 3, 4, 5, 6, 7]) {
      expect(after.find((r) => r.version === v)?.applied_at, `version ${v}`).toBe(V7_APPLIED_AT[v]);
    }
    migrate(path);
    expect(versions(path)).toEqual(after);
  });

  it('is followed only by migrations 9, 10 and 11: versions read 1 to 11 and CURRENT_SCHEMA_VERSION is 11', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(CURRENT_SCHEMA_VERSION).toBe(11);
  });
});

describe('fresh and upgraded-from-v7 databases converge', () => {
  it('produces the same sqlite_master DDL for every object whether built fresh or upgraded from v7', () => {
    const freshPath = tempDbPath('fresh.db');
    migrate(freshPath);
    const upgradedPath = makeV7Database();
    migrate(upgradedPath);
    const fresh = allDdl(freshPath);
    expect(fresh.length).toBeGreaterThan(0);
    expect(allDdl(upgradedPath)).toEqual(fresh);
  });
});
