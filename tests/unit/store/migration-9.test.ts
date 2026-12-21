/**
 * Migration 9 — clear `events.raw`: every `events` row reads `raw` as SQL NULL,
 * including a row whose `raw` held the text `null`, and nothing else changes.
 *
 * Every assertion runs against a REAL database brought to version 8 by
 * migrations 1-8's own SQL and seeded through a raw connection — with events
 * whose `raw` holds a JSON object's text, the text `null`, and SQL NULL — then
 * migrated by the store. Nothing is read out of migration 9's SQL string: row
 * values, row counts, DDL and column info are all read back out of SQLite.
 *
 * Migration 9 changes data and no shape: the `raw` column stays, nullable
 * TEXT, with no table rebuild, so the DDL of every object is what it was at
 * version 8.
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

/** The pods columns as migration 8 left them. */
const V8_POD_COLUMNS =
  'id, title, cwd, cc_session_id, permission_mode, env_overrides, tab_order, status, created_at, last_active_at';
/** The lanes columns as migration 7 left them (migration 8 did not touch lanes). */
const V8_LANE_COLUMNS =
  'id, pod_id, kind, tool_use_id, agent_id, parent_lane_id, depth, subagent_type, description, status, started_at, ended_at, resumed_at';

/** Every `events` column except `raw`: the ones migration 9 must leave alone. */
const EVENT_COLUMNS_KEPT = 'id, pod_id, lane_id, seq, type, payload, created_at';

const V8_APPLIED_AT: Record<number, string> = {
  1: '2026-08-18T09:00:00.000Z',
  2: '2026-08-19T09:00:00.000Z',
  3: '2026-08-20T09:00:00.000Z',
  4: '2026-08-21T09:00:00.000Z',
  5: '2026-08-22T09:00:00.000Z',
  6: '2026-08-23T09:00:00.000Z',
  7: '2026-08-24T09:00:00.000Z',
  8: '2026-08-25T09:00:00.000Z',
};

const RAW_OBJECT_TEXT = '{"type":"assistant","message":{"content":[{"type":"text","text":"hi 🐋"}]}}';
const RAW_NULL_TEXT = 'null';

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

function eventsTableInfo(path: string): Row[] {
  return rows(path, "PRAGMA table_info('events')");
}

/**
 * A database at schema version 8 exactly as the previous build left it: Pods
 * `pod-a` and `pod-b`, at least one lane on each, and events on both whose
 * `raw` holds a JSON object's text, the text `null` (the previous build's
 * encoding of a `raw` that was present and null), or SQL NULL — all written
 * through a raw connection.
 */
function makeV8Database(): string {
  const path = tempDbPath('v8.db');
  const db = rawDb(path);
  db.exec(SCHEMA_VERSION_DDL);
  for (const v of [1, 2, 3, 4, 5, 6, 7, 8]) db.exec(migration(v));
  const insertVersion = db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)');
  for (const v of [1, 2, 3, 4, 5, 6, 7, 8]) insertVersion.run(v, V8_APPLIED_AT[v]);

  const insertPod = db.prepare(`INSERT INTO pods (${V8_POD_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertPod.run('pod-a', 'Refactor the router', 'C:\\work\\repo', 'cc-session-a', 'auto', '{"FOO":"bar"}', 0, 'running', '2026-08-18T09:00:01.000Z', '2026-08-18T09:05:00.000Z');
  insertPod.run('pod-b', "Pod with an apostrophe ' and unicode 🐋", 'C:\\work\\other', null, 'dontAsk', '{}', 1, 'closed', '2026-08-18T09:00:02.000Z', '2026-08-18T09:06:00.000Z');

  const insertLane = db.prepare(`INSERT INTO lanes (${V8_LANE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insertLane.run('lane-a', 'pod-a', 'matriarch', null, null, null, 0, null, null, 'running', '2026-08-18T09:00:05.000Z', null, '2026-08-18T09:03:00.000Z');
  insertLane.run('lane-a-calf', 'pod-a', 'calf', 'toolu_01', 'agent-7', 'lane-a', 1, 'reviewer', 'review it', 'done', '2026-08-18T09:00:06.000Z', '2026-08-18T09:04:00.000Z', null);
  insertLane.run('lane-b', 'pod-b', 'matriarch', null, null, null, 0, null, null, 'stopped', '2026-08-18T09:00:08.000Z', '2026-08-18T09:07:00.000Z', null);

  const insertEvent = db.prepare(
    'INSERT INTO events (pod_id, lane_id, seq, type, payload, raw, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  insertEvent.run('pod-a', 'lane-a', 1, 'user_message', '{"type":"user_message","text":"go"}', RAW_OBJECT_TEXT, '2026-08-18T09:00:10.000Z');
  insertEvent.run('pod-a', 'lane-a-calf', 2, 'assistant_text', '{"type":"assistant_text","text":"working"}', RAW_NULL_TEXT, '2026-08-18T09:00:11.000Z');
  insertEvent.run('pod-a', 'lane-a', 3, 'lane_opened', '{"type":"lane_opened"}', null, '2026-08-18T09:00:12.000Z');
  insertEvent.run('pod-b', 'lane-b', 1, 'error', '{"type":"error","message":"boom"}', '{"type":"system","subtype":"init"}', '2026-08-18T09:00:14.000Z');
  insertEvent.run('pod-b', 'lane-b', 2, 'assistant_text', '{"type":"assistant_text","text":"done"}', null, '2026-08-18T09:00:15.000Z');

  db.close();
  return path;
}

function migrate(path: string): void {
  const store = fileStore(path);
  store.migrate();
  store.close();
}

describe('the v8 fixture', () => {
  it('is at version 8 and holds events on both Pods whose raw is object text, the text null, and SQL NULL', () => {
    const path = makeV8Database();
    expect(versions(path).map((r) => r.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(count(path, 'SELECT COUNT(*) AS n FROM events WHERE raw IS NOT NULL')).toBeGreaterThanOrEqual(2);
    expect(count(path, `SELECT COUNT(*) AS n FROM events WHERE raw = '${RAW_OBJECT_TEXT}'`)).toBeGreaterThanOrEqual(1);
    expect(count(path, "SELECT COUNT(*) AS n FROM events WHERE raw = 'null'")).toBeGreaterThanOrEqual(1);
    expect(count(path, 'SELECT COUNT(*) AS n FROM events WHERE raw IS NULL')).toBeGreaterThanOrEqual(1);
    for (const pod of ['pod-a', 'pod-b']) {
      expect(count(path, `SELECT COUNT(*) AS n FROM lanes WHERE pod_id = '${pod}'`), pod).toBeGreaterThan(0);
      expect(count(path, `SELECT COUNT(*) AS n FROM events WHERE pod_id = '${pod}'`), pod).toBeGreaterThan(0);
    }
  });
});

describe('migration 9 clears events.raw', () => {
  it('leaves no events row with raw IS NOT NULL, the text-null row included', () => {
    const path = makeV8Database();
    migrate(path);
    expect(count(path, 'SELECT COUNT(*) AS n FROM events WHERE raw IS NOT NULL')).toBe(0);
  });
});

describe('migration 9 changes nothing else', () => {
  it('keeps every other events column, every pods and lanes row, and the row counts', () => {
    const path = makeV8Database();
    const eventsBefore = rows(path, `SELECT ${EVENT_COLUMNS_KEPT} FROM events ORDER BY id`);
    const podsBefore = rows(path, 'SELECT * FROM pods ORDER BY id');
    const lanesBefore = rows(path, 'SELECT * FROM lanes ORDER BY id');
    const countsBefore = counts(path);
    expect(eventsBefore.length).toBeGreaterThan(0);

    migrate(path);

    expect(rows(path, `SELECT ${EVENT_COLUMNS_KEPT} FROM events ORDER BY id`)).toEqual(eventsBefore);
    expect(rows(path, 'SELECT * FROM pods ORDER BY id')).toEqual(podsBefore);
    expect(rows(path, 'SELECT * FROM lanes ORDER BY id')).toEqual(lanesBefore);
    expect(counts(path)).toEqual(countsBefore);
  });

  it("leaves the sqlite_master DDL of every version 8 object and the events table_info, raw a nullable TEXT column, as they were, adding only migration 10's table pod_terminal_slash_commands, migration 11's tables pod_models and pod_secrets, and their three automatic indexes", () => {
    const path = makeV8Database();
    const ddlBefore = allDdl(path);
    const namesBefore = new Set(ddlBefore.map((o) => o['name']));
    const infoBefore = eventsTableInfo(path);
    expect(infoBefore.find((c) => c['name'] === 'raw')).toMatchObject({ type: 'TEXT', notnull: 0 });

    migrate(path);

    // The store migrates to the head, so migration 10's table, migration 11's
    // two tables and the automatic index behind each one's primary key are the
    // only objects added; every object the v8 fixture held keeps its DDL.
    const ddlAfter = allDdl(path);
    expect(ddlAfter.filter((o) => namesBefore.has(o['name']))).toEqual(ddlBefore);
    expect(ddlAfter.filter((o) => !namesBefore.has(o['name'])).map((o) => o['name'])).toEqual([
      'pod_models',
      'pod_secrets',
      'pod_terminal_slash_commands',
      'sqlite_autoindex_pod_models_1',
      'sqlite_autoindex_pod_secrets_1',
      'sqlite_autoindex_pod_terminal_slash_commands_1',
    ]);
    expect(eventsTableInfo(path)).toEqual(infoBefore);
  });
});

describe('migration 9 is appended, not edited in', () => {
  it('adds schema_version rows 9, 10 and 11, keeps the applied_at of 1-8, and a second migrate() changes no schema_version or events row', () => {
    const path = makeV8Database();
    migrate(path);
    const after = versions(path);
    expect(after.map((r) => r.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    for (const v of [1, 2, 3, 4, 5, 6, 7, 8]) {
      expect(after.find((r) => r.version === v)?.applied_at, `version ${v}`).toBe(V8_APPLIED_AT[v]);
    }
    const eventsAfterFirst = rows(path, 'SELECT * FROM events ORDER BY id');

    migrate(path);

    expect(versions(path)).toEqual(after);
    expect(rows(path, 'SELECT * FROM events ORDER BY id')).toEqual(eventsAfterFirst);
  });

  it('is followed only by migrations 10 and 11: versions read 1 to 11 and CURRENT_SCHEMA_VERSION is 11', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(CURRENT_SCHEMA_VERSION).toBe(11);
  });
});

describe('fresh and upgraded-from-v8 databases converge', () => {
  it('produces the same sqlite_master DDL for every object whether built fresh or upgraded from v8', () => {
    const freshPath = tempDbPath('fresh.db');
    migrate(freshPath);
    const upgradedPath = makeV8Database();
    migrate(upgradedPath);
    const fresh = allDdl(freshPath);
    expect(fresh.length).toBeGreaterThan(0);
    expect(allDdl(upgradedPath)).toEqual(fresh);
  });
});
