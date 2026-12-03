/**
 * SQLite-backed `EventStore` (spec 4.4), implementing the frozen contract in
 * `src/shared/contracts/event-store.ts`.
 *
 * Every method is synchronous because better-sqlite3 is synchronous. Do not
 * wrap these in promises: the contract's consumers (PodRunner, LaneRouter, the
 * IPC handlers) call them inline on the main process event loop.
 */

import Database from 'better-sqlite3';

import type {
  CreateLaneInput,
  CreatePodInput,
  EventStore,
  ForkPodInput,
  OpenEventStore,
  ReadEventsQuery,
} from '../../shared/contracts/event-store';
import type {
  AgentId,
  Lane,
  LaneId,
  LaneStatus,
  NewEvent,
  NormalizedEvent,
  Pod,
  PodId,
  Seq,
  ToolUseId,
} from '../../shared/contracts/events';
import { CONVERSATION_CLEARED_SUBTYPE, CONVERSATION_COMPACTED_SUBTYPE } from '../../shared/conversation-boundary';
import { EventStoreError, guard } from './errors';
import { encodeRaw, toEvent, toLane, toPod } from './rows';
import type { EventRow, LaneRow, PodRow } from './rows';
import { CURRENT_SCHEMA_VERSION, MIGRATIONS, SCHEMA_VERSION_DDL } from './schema';

const DEFAULT_READ_LIMIT = 500;
const MAX_READ_LIMIT = 5000;

const POD_COLUMNS = `
  id, title, cwd, cc_session_id, permission_mode, env_overrides,
  tab_order, status, created_at, last_active_at,
  forked_from_pod_id, forked_from_cc_session_id
`;
const LANE_COLUMNS = `
  id, pod_id, kind, tool_use_id, agent_id, parent_lane_id, depth,
  subagent_type, description, status, started_at, ended_at, resumed_at
`;
const EVENT_COLUMNS = `id, pod_id, lane_id, seq, type, payload, raw, created_at`;

/** ISO-8601 UTC with milliseconds, as the contract's `Timestamp` requires. */
function now(): string {
  return new Date().toISOString();
}

/** The columns `updatePod` may set, and the patch key each comes from. */
const POD_PATCH_COLUMNS = {
  title: 'title',
  ccSessionId: 'cc_session_id',
  permissionMode: 'permission_mode',
  envOverrides: 'env_overrides',
  tabOrder: 'tab_order',
  status: 'status',
  lastActiveAt: 'last_active_at',
} as const;

type PodPatchKey = keyof typeof POD_PATCH_COLUMNS;

class SqliteEventStore implements EventStore {
  private readonly db: Database.Database;
  private readonly stmts = new Map<string, Database.Statement<unknown[], unknown>>();

  constructor(filename: string) {
    this.db = guard(`open ${filename}`, () => {
      const db = new Database(filename);
      db.pragma('journal_mode = WAL');
      db.pragma('foreign_keys = ON');
      db.pragma('busy_timeout = 5000');
      return db;
    });
  }

  /**
   * Prepared-statement cache. better-sqlite3 does not cache internally, and
   * `prepare` is the expensive half of a query.
   *
   * The single cast is the price of one heterogeneous cache: `prepare` is
   * generic in its row type, so the map has to be keyed on the erased
   * `unknown` row and re-narrowed here. It is not a workaround for the stale
   * `@types` package.
   */
  private stmt<R>(sql: string): Database.Statement<unknown[], R> {
    const cached = this.stmts.get(sql);
    if (cached !== undefined) return cached as Database.Statement<unknown[], R>;
    const prepared = this.db.prepare(sql);
    this.stmts.set(sql, prepared);
    return prepared as Database.Statement<unknown[], R>;
  }

  // -- migrations ----------------------------------------------------------

  migrate(): void {
    guard('migrate', () => {
      this.db.exec(SCHEMA_VERSION_DDL);

      const row = this.db
        .prepare<unknown[], { v: number | null }>('SELECT MAX(version) AS v FROM schema_version')
        .get();
      const onDisk = row?.v ?? 0;

      if (onDisk > CURRENT_SCHEMA_VERSION) {
        throw new EventStoreError(
          'SCHEMA_MISMATCH',
          `database schema version ${onDisk} is newer than this build understands ` +
            `(${CURRENT_SCHEMA_VERSION}); upgrade Orcastrate to open this file`,
        );
      }

      const pending = MIGRATIONS.filter((m) => m.version > onDisk);
      if (pending.length === 0) return;

      // FOREIGN KEYS ARE SUSPENDED FOR THE MIGRATION TRANSACTION.
      //
      // Changing a CHECK constraint in SQLite requires the documented 12-step
      // table rebuild: create, copy, DROP, rename (migration 2 does exactly
      // this to `pods`). `lanes` and `events` reference `pods(id)` ON DELETE
      // CASCADE, so with enforcement ON that DROP would quietly delete every
      // lane and event and the migration would "succeed" against an emptied
      // store. Enforcement off, the DROP is inert and the rename leaves the
      // other tables' REFERENCES clauses pointing at the rebuilt table.
      //
      // `PRAGMA foreign_keys` is a NO-OP inside a transaction, so the toggle
      // has to happen out here, and `foreign_key_check` runs inside the
      // transaction so a migration that really did orphan a row rolls back
      // rather than committing the damage.
      const fkWasOn = this.db.pragma('foreign_keys', { simple: true }) === 1;
      if (fkWasOn) this.db.pragma('foreign_keys = OFF');

      try {
        // Idempotency comes from the version gate above plus the transaction: a
        // second call finds nothing pending and touches neither schema nor data.
        const apply = this.db.transaction(() => {
          const record = this.db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)');
          for (const migration of pending) {
            this.db.exec(migration.sql);
            record.run(migration.version, now());
          }

          const violations = this.db.pragma('foreign_key_check') as unknown[];
          if (violations.length > 0) {
            throw new EventStoreError(
              'IO',
              `migration left ${violations.length} orphaned row(s); rolled back ` +
                `(versions ${pending.map((m) => m.version).join(', ')})`,
            );
          }
        });
        apply.immediate();
      } finally {
        if (fkWasOn) this.db.pragma('foreign_keys = ON');
      }
    });
  }

  // -- pods ----------------------------------------------------------------

  createPod(input: CreatePodInput): Pod {
    return guard('createPod', () => {
      const timestamp = now();
      const row = this.stmt<PodRow>(
        `INSERT INTO pods (id, title, cwd, cc_session_id, permission_mode, env_overrides,
                           tab_order, status, created_at, last_active_at,
                           forked_from_pod_id, forked_from_cc_session_id)
         -- Born 'closed': a Pod that has never been opened has no PodRunner,
         -- so its tab must offer Open. Under the old four-status union this
         -- row was 'idle', which claimed open-and-quiet about a Pod with no
         -- process. Requires migration 3's widened CHECK.
         -- A created Pod was never forked: both ancestry columns are NULL.
         VALUES (?, ?, ?, NULL, ?, ?, ?, 'closed', ?, ?, NULL, NULL)
         RETURNING ${POD_COLUMNS}`,
      ).get(
        input.id,
        input.title,
        input.cwd,
        input.permissionMode,
        JSON.stringify(input.envOverrides ?? {}),
        input.tabOrder,
        timestamp,
        timestamp,
      );
      if (row === undefined) throw new EventStoreError('IO', 'createPod: insert returned no row');
      return toPod(row);
    });
  }

  getPod(id: PodId): Pod | null {
    return guard('getPod', () => {
      const row = this.stmt<PodRow>(`SELECT ${POD_COLUMNS} FROM pods WHERE id = ?`).get(id);
      return row === undefined ? null : toPod(row);
    });
  }

  listPods(): Pod[] {
    return guard('listPods', () =>
      this.stmt<PodRow>(`SELECT ${POD_COLUMNS} FROM pods ORDER BY tab_order ASC, created_at ASC, id ASC`)
        .all()
        .map(toPod),
    );
  }

  updatePod(id: PodId, patch: Parameters<EventStore['updatePod']>[1]): Pod {
    return guard('updatePod', () => {
      const assignments: string[] = [];
      const values: unknown[] = [];

      for (const key of Object.keys(POD_PATCH_COLUMNS) as PodPatchKey[]) {
        if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
        const value = patch[key];
        if (value === undefined) continue;
        assignments.push(`${POD_PATCH_COLUMNS[key]} = ?`);
        values.push(key === 'envOverrides' ? JSON.stringify(value) : value);
      }

      // "Also refreshes lastActiveAt to now unless lastActiveAt is supplied."
      if (!assignments.some((a) => a.startsWith('last_active_at'))) {
        assignments.push('last_active_at = ?');
        values.push(now());
      }

      const row = this.stmt<PodRow>(
        `UPDATE pods SET ${assignments.join(', ')} WHERE id = ? RETURNING ${POD_COLUMNS}`,
      ).get(...values, id);
      if (row === undefined) throw new EventStoreError('NOT_FOUND', `updatePod: no pod with id ${id}`);
      return toPod(row);
    });
  }

  deletePod(id: PodId): void {
    guard('deletePod', () => {
      // ON DELETE CASCADE on lanes.pod_id and events.pod_id does the rest; it
      // is armed by `PRAGMA foreign_keys = ON` in the constructor.
      const result = this.stmt('DELETE FROM pods WHERE id = ?').run(id);
      if (result.changes === 0) throw new EventStoreError('NOT_FOUND', `deletePod: no pod with id ${id}`);
    });
  }

  /**
   * One IMMEDIATE transaction: the pod row, every lane, every event up to
   * `throughSeq`. Any throw — NOT_FOUND below, IO for a lane reference that
   * names no lane of the parent, or a constraint the database refuses
   * (duplicate pod id, colliding minted LaneId) — rolls the whole transaction
   * back, so no row from this call survives a failure.
   */
  forkPod(input: ForkPodInput): Pod {
    return guard('forkPod', () => {
      const writeFork = (fork: ForkPodInput): Pod => {
        const parent = this.stmt<PodRow>(`SELECT ${POD_COLUMNS} FROM pods WHERE id = ?`).get(fork.parentId);
        if (parent === undefined) {
          throw new EventStoreError('NOT_FOUND', `forkPod: no pod with id ${fork.parentId}`);
        }

        // tab_order is computed by SQLite inside this transaction, over ALL
        // pods, so the fork sorts last however sparse the existing orders are.
        const podRow = this.stmt<PodRow>(
          `INSERT INTO pods (id, title, cwd, cc_session_id, permission_mode, env_overrides,
                             tab_order, status, created_at, last_active_at,
                             forked_from_pod_id, forked_from_cc_session_id)
           VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(tab_order), -1) + 1 FROM pods),
                   'closed', ?, ?, ?, ?)
           RETURNING ${POD_COLUMNS}`,
        ).get(
          fork.id,
          fork.title,
          parent.cwd,
          fork.ccSessionId,
          parent.permission_mode,
          parent.env_overrides,
          fork.now,
          fork.now,
          parent.id,
          fork.sourceCcSessionId,
        );
        if (podRow === undefined) throw new EventStoreError('IO', 'forkPod: insert returned no row');

        // One minted id per parent lane, minted before any lane is written so
        // the map is complete when parent_lane_id is remapped.
        const lanes = this.stmt<LaneRow>(
          `SELECT ${LANE_COLUMNS} FROM lanes WHERE pod_id = ? ORDER BY depth ASC, started_at ASC, id ASC`,
        ).all(parent.id);
        const laneMap = new Map<LaneId, LaneId>();
        for (const lane of lanes) laneMap.set(lane.id, fork.newLaneId());
        // No fallback: a reference outside the map would be written into the
        // fork still naming the parent's (or another Pod's) lane. A dangling
        // reference is corrupt stored data, so it is IO, and the throw rolls
        // back everything this transaction has already written.
        const remap = (id: LaneId, where: string): LaneId => {
          const mapped = laneMap.get(id);
          if (mapped === undefined) {
            throw new EventStoreError(
              'IO',
              `forkPod: ${where} names lane ${id}, which is not a lane of parent pod ${parent.id}; nothing was written`,
            );
          }
          return mapped;
        };

        const insertLane = this.stmt(
          `INSERT INTO lanes (${LANE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const lane of parentsFirst(lanes)) {
          // The fork is born 'closed' and holds no runner, so a lane running in
          // the parent cannot be running in the fork.
          const wasRunning = lane.status === 'running';
          insertLane.run(
            remap(lane.id, 'lanes.id'),
            podRow.id,
            lane.kind,
            lane.tool_use_id,
            lane.agent_id,
            lane.parent_lane_id === null
              ? null
              : remap(lane.parent_lane_id, `lanes.parent_lane_id of lane ${lane.id}`),
            lane.depth,
            lane.subagent_type,
            lane.description,
            wasRunning ? 'stopped' : lane.status,
            lane.started_at,
            wasRunning ? fork.now : lane.ended_at,
            // Copied verbatim, like started_at: the fork's lane ran when the
            // parent's did.
            lane.resumed_at,
          );
        }

        // Same seq as the parent, so the fork's next append is throughSeq + 1
        // through the ordinary MAX(seq) + 1 path.
        const events = this.stmt<EventRow>(
          `SELECT ${EVENT_COLUMNS} FROM events WHERE pod_id = ? AND seq <= ? ORDER BY seq ASC`,
        ).all(parent.id, fork.throughSeq);
        const insertEvent = this.stmt(
          `INSERT INTO events (pod_id, lane_id, seq, type, payload, raw, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const event of events) {
          const remapInEvent = (id: LaneId, where: string): LaneId => remap(id, `${where} of event seq ${event.seq}`);
          insertEvent.run(
            podRow.id,
            remapInEvent(event.lane_id, 'events.lane_id'),
            event.seq,
            event.type,
            remapPayloadLanes(event.type, event.payload, remapInEvent, podRow.id),
            event.raw,
            event.created_at,
          );
        }

        return toPod(podRow);
      };
      return this.db.transaction(writeFork).immediate(input);
    });
  }

  // -- lanes ---------------------------------------------------------------

  createLane(input: CreateLaneInput): Lane {
    return guard('createLane', () => {
      // Pre-checked so a missing Pod reports NOT_FOUND rather than the
      // foreign-key CONFLICT the database would otherwise raise.
      const pod = this.stmt<{ id: string }>('SELECT id FROM pods WHERE id = ?').get(input.podId);
      if (pod === undefined) throw new EventStoreError('NOT_FOUND', `createLane: no pod with id ${input.podId}`);

      const row = this.stmt<LaneRow>(
        `INSERT INTO lanes (id, pod_id, kind, tool_use_id, agent_id, parent_lane_id, depth,
                            subagent_type, description, status, started_at, ended_at, resumed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, NULL, NULL)
         RETURNING ${LANE_COLUMNS}`,
      ).get(
        input.id,
        input.podId,
        input.kind,
        input.toolUseId,
        input.agentId,
        input.parentLaneId,
        input.depth,
        input.subagentType,
        input.description,
        now(),
      );
      if (row === undefined) throw new EventStoreError('IO', 'createLane: insert returned no row');
      return toLane(row);
    });
  }

  getLane(id: LaneId): Lane | null {
    return guard('getLane', () => {
      const row = this.stmt<LaneRow>(`SELECT ${LANE_COLUMNS} FROM lanes WHERE id = ?`).get(id);
      return row === undefined ? null : toLane(row);
    });
  }

  getLaneByToolUseId(podId: PodId, toolUseId: ToolUseId): Lane | null {
    return guard('getLaneByToolUseId', () => {
      const row = this.stmt<LaneRow>(
        `SELECT ${LANE_COLUMNS} FROM lanes WHERE pod_id = ? AND tool_use_id = ?`,
      ).get(podId, toolUseId);
      return row === undefined ? null : toLane(row);
    });
  }

  getMatriarchLane(podId: PodId): Lane | null {
    return guard('getMatriarchLane', () => {
      const row = this.stmt<LaneRow>(
        `SELECT ${LANE_COLUMNS} FROM lanes WHERE pod_id = ? AND kind = 'matriarch'`,
      ).get(podId);
      return row === undefined ? null : toLane(row);
    });
  }

  listLanes(podId: PodId): Lane[] {
    return guard('listLanes', () =>
      this.stmt<LaneRow>(
        `SELECT ${LANE_COLUMNS} FROM lanes WHERE pod_id = ?
         ORDER BY CASE kind WHEN 'matriarch' THEN 0 ELSE 1 END, started_at ASC, id ASC`,
      )
        .all(podId)
        .map(toLane),
    );
  }

  setLaneStatus(id: LaneId, status: LaneStatus, at?: string): Lane {
    return guard('setLaneStatus', () => {
      const stamp = at ?? now();
      // The lanes CHECK constraint ties these two together: terminal implies an
      // `ended_at`, 'running' implies none.
      const endedAt = status === 'running' ? null : stamp;
      // A resume is 'running' written over a STORED terminal status, and only a
      // resume stamps `resumed_at`. The condition reads the row's stored status
      // inside the one UPDATE (SQLite evaluates every SET expression against the
      // pre-update row), so the read and the write cannot be split. A terminal
      // write and 'running' over 'running' both leave `resumed_at` as it was.
      const row = this.stmt<LaneRow>(
        `UPDATE lanes
            SET resumed_at = CASE WHEN ? = 'running' AND status <> 'running' THEN ? ELSE resumed_at END,
                status = ?,
                ended_at = ?
          WHERE id = ?
         RETURNING ${LANE_COLUMNS}`,
      ).get(status, stamp, status, endedAt, id);
      if (row === undefined) throw new EventStoreError('NOT_FOUND', `setLaneStatus: no lane with id ${id}`);
      return toLane(row);
    });
  }

  setLaneAgentId(id: LaneId, agentId: AgentId): Lane {
    return guard('setLaneAgentId', () => {
      const row = this.stmt<LaneRow>(
        `UPDATE lanes SET agent_id = ? WHERE id = ? RETURNING ${LANE_COLUMNS}`,
      ).get(agentId, id);
      if (row === undefined) throw new EventStoreError('NOT_FOUND', `setLaneAgentId: no lane with id ${id}`);
      return toLane(row);
    });
  }

  // -- events --------------------------------------------------------------

  /**
   * Assigns the seq and inserts in ONE statement: the `MAX(seq) + 1` subquery
   * is evaluated by SQLite inside the insert, so no read-modify-write window
   * exists in which a concurrent writer could claim the same number. The
   * UNIQUE (pod_id, seq) index is the backstop.
   */
  private insertOne(event: NewEvent): NormalizedEvent {
    const row = this.stmt<{ id: number; seq: number }>(
      `INSERT INTO events (pod_id, lane_id, seq, type, payload, raw, created_at)
       VALUES (?, ?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM events WHERE pod_id = ?), ?, ?, ?, ?)
       RETURNING id, seq`,
    ).get(
      event.podId,
      event.laneId,
      event.podId,
      event.type,
      JSON.stringify(event.payload),
      encodeRaw(event),
      event.createdAt,
    );
    if (row === undefined) throw new EventStoreError('IO', 'append: insert returned no row');
    return { ...event, id: row.id, seq: row.seq };
  }

  append(event: NewEvent): NormalizedEvent {
    return guard('append', () => {
      const tx = this.db.transaction((e: NewEvent) => this.insertOne(e));
      return tx.immediate(event);
    });
  }

  appendMany(events: NewEvent[]): NormalizedEvent[] {
    return guard('appendMany', () => {
      // One transaction for the whole batch: any throw rolls back every insert,
      // including the ones that already succeeded.
      const tx = this.db.transaction((batch: NewEvent[]) => batch.map((e) => this.insertOne(e)));
      return tx.immediate(events);
    });
  }

  readEvents(query: ReadEventsQuery): NormalizedEvent[] {
    return guard('readEvents', () => {
      const clauses = ['pod_id = ?'];
      const values: unknown[] = [query.podId];

      if (query.laneId !== undefined) {
        clauses.push('lane_id = ?');
        values.push(query.laneId);
      }
      if (query.afterSeq !== undefined) {
        clauses.push('seq > ?');
        values.push(query.afterSeq);
      }
      values.push(clampLimit(query.limit));

      return this.stmt<EventRow>(
        `SELECT ${EVENT_COLUMNS} FROM events WHERE ${clauses.join(' AND ')} ORDER BY seq ASC LIMIT ?`,
      )
        .all(...values)
        .map(toEvent);
    });
  }

  latestSeq(podId: PodId): Seq {
    return guard('latestSeq', () => {
      const row = this.stmt<{ seq: number }>(
        'SELECT COALESCE(MAX(seq), 0) AS seq FROM events WHERE pod_id = ?',
      ).get(podId);
      return row?.seq ?? 0;
    });
  }

  /**
   * The greatest `seq` of the Pod's `/clear` boundaries, or `null` when it has
   * none (an unknown Pod included: `MAX` over no rows is NULL).
   *
   * A row is a `/clear` boundary when `payload.type` is `'system'` and the
   * marker it carries is `CONVERSATION_CLEARED_SUBTYPE`, read with the
   * renderer's `conversationBoundaryOf` precedence: `payload.subtype` answers
   * when it holds either boundary marker, and only otherwise does
   * `payload.data.subtypeMarker`. A `/compact` boundary never contributes,
   * including one whose `data.subtypeMarker` claims `/clear`.
   *
   * Both markers are bound as named parameters, each from its one import, so
   * no marker is spelled in this SQL. No index serves the JSON predicate; the
   * scan is bounded to one Pod's rows by the index behind the events table's
   * `UNIQUE (pod_id, seq)` constraint.
   */
  latestClearSeq(podId: PodId): Seq | null {
    return guard('latestClearSeq', () => {
      const row = this.stmt<{ seq: number | null }>(
        `SELECT MAX(seq) AS seq FROM events
          WHERE pod_id = @podId
            AND json_extract(payload, '$.type') = 'system'
            AND CASE WHEN json_extract(payload, '$.subtype') IN (@clearedMarker, @compactedMarker)
                     THEN json_extract(payload, '$.subtype')
                     ELSE json_extract(payload, '$.data.subtypeMarker')
                END = @clearedMarker`,
      ).get({
        podId,
        clearedMarker: CONVERSATION_CLEARED_SUBTYPE,
        compactedMarker: CONVERSATION_COMPACTED_SUBTYPE,
      });
      return row?.seq ?? null;
    });
  }

  // -- lifecycle -----------------------------------------------------------

  close(): void {
    guard('close', () => {
      this.stmts.clear();
      if (this.db.open) this.db.close();
    });
  }
}

/**
 * Orders lanes so every lane follows the lane its `parent_lane_id` names.
 * `lanes.parent_lane_id` is an immediate foreign key, so a Calf's copy cannot
 * be written before its parent's copy. A parent outside the set imposes no
 * ordering here; `forkPod`'s remap refuses it when the lane is written.
 */
function parentsFirst(lanes: LaneRow[]): LaneRow[] {
  const inSet = new Set(lanes.map((l) => l.id));
  const placed = new Set<string>();
  const ordered: LaneRow[] = [];
  let remaining = lanes;
  while (remaining.length > 0) {
    const ready = remaining.filter(
      (l) => l.parent_lane_id === null || !inSet.has(l.parent_lane_id) || placed.has(l.parent_lane_id),
    );
    if (ready.length === 0) throw new EventStoreError('IO', 'forkPod: lanes form a parent_lane_id cycle');
    for (const lane of ready) {
      ordered.push(lane);
      placed.add(lane.id);
    }
    remaining = remaining.filter((l) => !placed.has(l.id));
  }
  return ordered;
}

/**
 * Rewrites exactly the lane references `forkPod` remaps inside a stored
 * payload, and nothing else:
 *
 *   lane_opened  payload.lane.id, payload.lane.podId (-> forkId), payload.lane.parentLaneId
 *   lane_closed  payload.laneId
 *   tool_use     payload.dispatchedLaneId, when present
 *
 * For those three types the result is
 * "equivalent JSON, lane ids remapped; not byte-identical": the payload is
 * parsed and re-serialized with `JSON.stringify`, so key order and whitespace
 * may differ from the stored text while every other value is equal. `remap` throws on a LaneId that names
 * no lane of the parent; there is no fallback. Every other event type's
 * payload text is returned byte-for-byte.
 */
function remapPayloadLanes(
  type: string,
  payloadText: string,
  remap: (id: LaneId, where: string) => LaneId,
  forkId: PodId,
): string {
  if (type !== 'lane_opened' && type !== 'lane_closed' && type !== 'tool_use') return payloadText;

  let payload: unknown;
  try {
    payload = JSON.parse(payloadText);
  } catch (err) {
    throw new EventStoreError('IO', 'corrupt JSON in column "payload"', { cause: err });
  }
  if (typeof payload !== 'object' || payload === null) return payloadText;
  const p = payload as Record<string, unknown>;

  if (type === 'lane_opened') {
    const lane = p['lane'];
    if (typeof lane === 'object' && lane !== null) {
      const l = lane as Record<string, unknown>;
      if (typeof l['id'] === 'string') l['id'] = remap(l['id'], 'lane_opened payload.lane.id');
      if ('podId' in l) l['podId'] = forkId;
      if (typeof l['parentLaneId'] === 'string') {
        l['parentLaneId'] = remap(l['parentLaneId'], 'lane_opened payload.lane.parentLaneId');
      }
    }
  } else if (type === 'lane_closed') {
    if (typeof p['laneId'] === 'string') p['laneId'] = remap(p['laneId'], 'lane_closed payload.laneId');
  } else if (typeof p['dispatchedLaneId'] === 'string') {
    p['dispatchedLaneId'] = remap(p['dispatchedLaneId'], 'tool_use payload.dispatchedLaneId');
  }
  return JSON.stringify(p);
}

/**
 * Default 500, hard maximum 5000. A non-finite or non-positive limit falls back
 * to the default rather than returning an empty page, which would look like
 * "no more events" to a paginating caller. (Judgment: the contract specifies
 * only the default and the clamp.)
 */
function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_READ_LIMIT;
  const floored = Math.floor(limit);
  if (floored < 1) return DEFAULT_READ_LIMIT;
  return Math.min(floored, MAX_READ_LIMIT);
}

/**
 * Factory. `filename` is an absolute path, or ':memory:' for tests.
 * Deliberately does NOT call migrate() — see the contract.
 */
export const openEventStore: OpenEventStore = (filename: string) => new SqliteEventStore(filename);
