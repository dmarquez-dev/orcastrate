/**
 * Row shapes as they exist in SQLite, and the mappers between them and the
 * frozen contract shapes in `contracts/events.ts`.
 *
 * The database uses snake_case; the contract uses camelCase. Nothing outside
 * this module should see a raw row.
 */

import type {
  EventPayload,
  EventType,
  Lane,
  LaneKind,
  LaneStatus,
  NormalizedEvent,
  PermissionMode,
  Pod,
  PodStatus,
} from '../../shared/contracts/events';
import { EventStoreError } from './errors';

export interface PodRow {
  id: string;
  title: string;
  cwd: string;
  cc_session_id: string | null;
  permission_mode: string;
  env_overrides: string;
  tab_order: number;
  status: string;
  created_at: string;
  last_active_at: string;
  /** The Pod's `pod_models.model`, or null when it has no row there (migration 11). */
  model: string | null;
  /**
   * A JSON array of the Pod's `pod_secrets` names, in no particular order;
   * `[]` when it has none (migration 11). Never a ciphertext.
   */
  secret_names: string;
}

/** A `pod_secrets` row as `getPodSecrets` reads it (migration 11). */
export interface PodSecretRow {
  name: string;
  ciphertext: Uint8Array;
}

export interface LaneRow {
  id: string;
  pod_id: string;
  kind: string;
  tool_use_id: string | null;
  agent_id: string | null;
  parent_lane_id: string | null;
  depth: number;
  subagent_type: string | null;
  description: string | null;
  status: string;
  started_at: string;
  ended_at: string | null;
  resumed_at: string | null;
}

export interface EventRow {
  id: number;
  pod_id: string;
  lane_id: string;
  seq: number;
  type: string;
  payload: string;
  created_at: string;
}

/** A `pod_terminal_slash_commands` row's stored set (migration 10). */
export interface TerminalSlashCommandsRow {
  names: string;
}

/**
 * Parses a JSON column. A parse failure means the file is corrupt or was
 * written by something other than this store, which is an IO condition rather
 * than a caller mistake.
 */
export function parseJson(column: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new EventStoreError('IO', `corrupt JSON in column "${column}"`, { cause: err });
  }
}

/**
 * The Pod's `secretNames`: the stored names, ascending by UTF-16 code unit
 * (`Array.prototype.sort()` order). Sorted here rather than in SQL because
 * SQLite's BINARY collation orders by UTF-8 bytes, which disagrees with
 * UTF-16 code-unit order for characters outside the Basic Multilingual Plane.
 * A stored value that is not a JSON array of strings is corrupt and throws IO.
 */
function toSecretNames(text: string): string[] {
  const names = parseJson('secret_names', text);
  if (!Array.isArray(names) || !names.every((name): name is string => typeof name === 'string')) {
    throw new EventStoreError('IO', 'corrupt secret names: not a JSON array of strings');
  }
  return names.sort();
}

export function toPod(row: PodRow): Pod {
  const env = parseJson('env_overrides', row.env_overrides);
  return {
    id: row.id,
    title: row.title,
    cwd: row.cwd,
    ccSessionId: row.cc_session_id,
    // The CHECK constraint on permission_mode guarantees the narrowing; SQLite
    // has no enum type to express it to TypeScript.
    permissionMode: row.permission_mode as PermissionMode,
    envOverrides: (env ?? {}) as Record<string, string>,
    tabOrder: row.tab_order,
    status: row.status as PodStatus,
    createdAt: row.created_at,
    lastActiveAt: row.last_active_at,
    model: row.model,
    secretNames: toSecretNames(row.secret_names),
  };
}

export function toLane(row: LaneRow): Lane {
  return {
    id: row.id,
    podId: row.pod_id,
    kind: row.kind as LaneKind,
    toolUseId: row.tool_use_id,
    agentId: row.agent_id,
    parentLaneId: row.parent_lane_id,
    depth: row.depth,
    subagentType: row.subagent_type,
    description: row.description,
    status: row.status as LaneStatus,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    resumedAt: row.resumed_at,
  };
}

/**
 * Maps an `events` row to the contract shape. The store does not read
 * `events.raw`, so an event read back never carries a `raw` key, whatever the
 * column holds.
 */
export function toEvent(row: EventRow): NormalizedEvent {
  const event: NormalizedEvent = {
    id: row.id,
    podId: row.pod_id,
    laneId: row.lane_id,
    seq: row.seq,
    type: row.type as EventType,
    payload: parseJson('payload', row.payload) as EventPayload,
    createdAt: row.created_at,
  };
  return event;
}
