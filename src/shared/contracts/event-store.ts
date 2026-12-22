/**
 * CONTRACT — EventStore. Frozen at Gate 2; amended at Gate 3 (E1 only) with the
 * user's approval: `EventStoreError` is a real class rather than an ambient
 * declaration. Nothing else in this file changed, and it is frozen again.
 *
 * Boundary between: T3 (implementer, SQLite) and T4 PodRunner / T5 LaneRouter /
 * T7 IPC handlers (consumers), plus sub-session 2's transcript hydration.
 *
 * Backed by better-sqlite3 in Electron `userData`. All methods are SYNCHRONOUS
 * because better-sqlite3 is synchronous; callers must not await them.
 */

import type {
  AgentId,
  Lane,
  LaneId,
  LaneStatus,
  NewEvent,
  NormalizedEvent,
  PermissionMode,
  Pod,
  PodId,
  PodStatus,
  Seq,
  ToolUseId,
} from './events';

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Base class for every error this module throws. Consumers may catch this and
 * narrow with `instanceof`.
 *
 * AMENDED at Gate 3 (E1). This was `export declare class`, which is an
 * *ambient* declaration: TypeScript emits no runtime value for it, so a
 * consumer writing `catch (e) { if (e instanceof EventStoreError) ... }`
 * against an import of THIS module got `undefined is not a constructor`. It is
 * now a real exported class, and this file is its single definition — the
 * implementation in `src/main/store/errors.ts` re-exports it rather than
 * declaring a parallel one, so the two cannot drift and no compile-time
 * assignability pin is needed.
 *
 * A contract file carrying a runtime value is not new here: `SCHEMA_TABLES`
 * below and `EVENT_CHANNELS` in `./ipc` are both emitted values.
 */
export class EventStoreError extends Error {
  readonly code: EventStoreErrorCode;

  constructor(code: EventStoreErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'EventStoreError';
    this.code = code;
    // Keeps `instanceof` correct when a consumer's bundler transpiles this
    // down to an ES5-style constructor function.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export type EventStoreErrorCode =
  /** No row with the given PodId / LaneId. */
  | 'NOT_FOUND'
  /** A uniqueness constraint was violated (duplicate pod id, duplicate seq). */
  | 'CONFLICT'
  /** The underlying SQLite call failed (disk, corruption, locked). */
  | 'IO'
  /** Schema version on disk is newer than this build understands. */
  | 'SCHEMA_MISMATCH';

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export interface CreatePodInput {
  id: PodId;
  title: string;
  cwd: string;
  permissionMode: PermissionMode;
  envOverrides: Record<string, string>;
  tabOrder: number;
  /** Absent or null: the Pod has no model. */
  model?: string | null;
  /** Ciphertext by variable name, as the caller's cipher produced it. Absent or `{}`: none. */
  secrets?: Readonly<Record<string, Uint8Array>>;
}

/**
 * The second parameter of `EventStore.updatePod`. Every key optional; only the
 * supplied keys change.
 *
 *   - `model`: a string stores it; null removes it.
 *   - `secrets`: per name, a `Uint8Array` stores (or replaces) that name's
 *     ciphertext and null removes it (no error when nothing was stored). A
 *     name the patch does not mention is left as it is.
 *   - `lastActiveAt` keeps its rule: every `updatePod` call refreshes it to
 *     now unless the patch supplies it, a patch that supplies only `model` or
 *     only `secrets` included.
 */
export type UpdatePodPatch = Partial<
  Pick<
    Pod,
    | 'title'
    | 'ccSessionId'
    | 'permissionMode'
    | 'envOverrides'
    | 'tabOrder'
    | 'status'
    | 'lastActiveAt'
    | 'model'
  >
> & {
  secrets?: Readonly<Record<string, Uint8Array | null>>;
};

/** One stored secret, as `getPodSecrets` returns it. */
export interface PodSecretCiphertext {
  name: string;
  /** The stored bytes, exactly as written. */
  ciphertext: Uint8Array;
}

export interface CreateLaneInput {
  id: LaneId;
  podId: PodId;
  kind: Lane['kind'];
  toolUseId: ToolUseId | null;
  agentId: AgentId | null;
  parentLaneId: LaneId | null;
  depth: number;
  subagentType: string | null;
  description: string | null;
}

export interface ReadEventsQuery {
  podId: PodId;
  /** Restrict to one lane. Omit for the whole Pod. */
  laneId?: LaneId;
  /** Return events with `seq > afterSeq`. Omit to start from the beginning. */
  afterSeq?: Seq;
  /** Return only events with `seq < beforeSeq`. Omit for no upper bound. */
  beforeSeq?: Seq;
  /** Max rows. Default 500, max 5000. Values above the max are clamped. */
  limit?: number;
  /**
   * `true`: return the `limit` HIGHEST-seq rows of the range instead of the
   * lowest. Absent or `false`: the `limit` lowest-seq rows. Either way the
   * result is ascending by `seq`.
   */
  fromNewest?: boolean;
}

// ---------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------

export interface EventStore {
  /**
   * Applies pending migrations. Idempotent. Must be called before any other
   * method. Throws SCHEMA_MISMATCH if the on-disk schema is from a newer build.
   */
  migrate(): void;

  // -- pods ----------------------------------------------------------------

  /**
   * Throws CONFLICT if the id already exists. Also stores `input.model` and
   * `input.secrets`.
   *
   * ALL OR NOTHING. The `pods` row, the model and every secret are written in
   * one transaction: any failure, a duplicate id (CONFLICT) or a refused
   * secret write included, leaves no `pods` row, no model and no secret for
   * `input.id`.
   *
   * Returns the Pod as stored, with `model` and `secretNames`.
   */
  createPod(input: CreatePodInput): Pod;

  /**
   * Returns null rather than throwing when the Pod does not exist. Every Pod
   * the store returns carries `model` (null when the Pod has none) and
   * `secretNames` (`[]` when it has none).
   */
  getPod(id: PodId): Pod | null;

  /** Ordered by `tabOrder` ascending, then `createdAt` ascending. */
  listPods(): Pod[];

  /**
   * Partial update. Only the supplied keys change. Also refreshes
   * `lastActiveAt` to now unless `lastActiveAt` is supplied explicitly.
   *
   * ALL OR NOTHING. Every change the patch asks for, to the `pods` row, the
   * model and the secrets, is made in one transaction: any failure leaves the
   * Pod's row, model and secrets exactly as they were.
   *
   * Errors:
   *   - no Pod has `id`: throws NOT_FOUND and writes nothing.
   *   - a database failure throws `EventStoreError` as every write does, and
   *     writes nothing.
   *
   * Returns the Pod as stored after the update, with `model` and `secretNames`.
   */
  updatePod(id: PodId, patch: UpdatePodPatch): Pod;

  /**
   * Deletes the Pod and CASCADEs to its lanes, its events, its model and its
   * secrets. Throws NOT_FOUND.
   */
  deletePod(id: PodId): void;

  /**
   * The Pod's stored secrets, ascending by `name` (as `secretNames` orders
   * them). `[]` for a Pod with none and for an id no Pod has (not an error).
   * Read-only. Main's only route to a ciphertext; the renderer never calls it.
   *
   * Errors: a database failure throws `EventStoreError` (IO).
   */
  getPodSecrets(podId: PodId): PodSecretCiphertext[];

  // -- lanes ---------------------------------------------------------------

  /** Throws CONFLICT on duplicate id, NOT_FOUND if the Pod does not exist. */
  createLane(input: CreateLaneInput): Lane;

  getLane(id: LaneId): Lane | null;

  /**
   * Lane lookup by the correlating `tool_use_id` within one Pod — the hot path
   * for spec 4.3 routing. Returns null when no Calf owns that id.
   */
  getLaneByToolUseId(podId: PodId, toolUseId: ToolUseId): Lane | null;

  /** The Matriarch lane for a Pod. Returns null before the Pod's first lane exists. */
  getMatriarchLane(podId: PodId): Lane | null;

  /** Ordered: Matriarch first, then Calves by `startedAt` ascending. */
  listLanes(podId: PodId): Lane[];

  /**
   * Sets `status`.
   *
   * Terminal status ('done' | 'orphaned' | 'stopped'): stamps
   *   `endedAt = at ?? <store's now>`. `resumedAt` is left as it was.
   *
   * 'running', from a lane whose stored status is terminal (a resume): clears
   *   `endedAt` and stamps `resumedAt = at ?? <store's now>`.
   *
   * 'running', from a lane whose stored status is already 'running': no
   *   change to `endedAt` (null) or `resumedAt`; `at` is ignored.
   *
   * Returns the row as stored after the update, `resumedAt` included.
   * Throws NOT_FOUND when no lane has id `id` (nothing is written).
   */
  setLaneStatus(id: LaneId, status: LaneStatus, at?: string): Lane;

  /** Backfills `agentId` once the CLI surfaces it. Throws NOT_FOUND. */
  setLaneAgentId(id: LaneId, agentId: AgentId): Lane;

  // -- events --------------------------------------------------------------

  /**
   * Appends one event, assigning the next per-Pod `seq` (previous max + 1,
   * starting at 1) and the row `id`. Returns the event as given with `id` and
   * `seq` assigned, carrying the very `raw` it was given; that `raw` is not
   * stored, so the same event read back through `readEvents` carries no `raw`.
   * `appendMany` returns its events the same way.
   *
   * ORDERING GUARANTEE consumers may rely on: within a single Pod, `seq` is
   * strictly increasing, gap-free, and assigned in call order. Assignment and
   * insert happen in one transaction, so a concurrent append cannot interleave
   * a duplicate seq. `seq` is NOT unique across Pods.
   *
   * NOT idempotent — calling twice with the same NewEvent stores two rows.
   * Deduplication, if any, belongs to the caller.
   */
  append(event: NewEvent): NormalizedEvent;

  /**
   * Appends many events in ONE transaction, preserving array order.
   * All-or-nothing: any failure rolls back the whole batch.
   */
  appendMany(events: NewEvent[]): NormalizedEvent[];

  /**
   * Ascending by `seq`, whichever end of the range `fromNewest` cuts the rows
   * from. Returns [] for an unknown Pod rather than throwing.
   * No event it returns carries `raw`: the store does not store it.
   */
  readEvents(query: ReadEventsQuery): NormalizedEvent[];

  /** Highest `seq` for the Pod, or 0 when the Pod has no events. */
  latestSeq(podId: PodId): Seq;

  /**
   * The greatest `seq` among the Pod's stored events that mark a `/clear`
   * boundary, or `null` when the Pod has none.
   *
   * An event marks a `/clear` boundary when its `payload.type` is `'system'`
   * and it carries `CONVERSATION_CLEARED_SUBTYPE` (from
   * `src/shared/conversation-boundary.ts`) by the same precedence the
   * renderer's `conversationBoundaryOf`
   * (`src/renderer/src/transcript/transcript-filter.ts`) applies: when
   * `payload.subtype` holds a boundary marker it answers; only when it holds
   * none does `payload.data.subtypeMarker` answer. So an event whose
   * `payload.subtype` is `CONVERSATION_COMPACTED_SUBTYPE` is never a `/clear`
   * boundary, whatever `payload.data.subtypeMarker` says.
   *
   * A `/compact` boundary (`CONVERSATION_COMPACTED_SUBTYPE`) is NOT a `/clear`
   * boundary and never contributes.
   *
   * Errors:
   *   - an unknown `podId` is not an error: it returns `null`.
   *   - a database failure throws `EventStoreError` (IO), like every other read.
   *
   * Read-only. Writes nothing, adds no table, no column and no index, and needs
   * no migration.
   */
  latestClearSeq(podId: PodId): Seq | null;

  // -- terminal slash commands ---------------------------------------------

  /**
   * The Pod's stored terminal slash-command set, in the order it was written,
   * or `[]` when nothing is stored for the Pod (never written, or written as
   * an empty set). The array returned is a fresh copy.
   *
   * Stored in the `pod_terminal_slash_commands` table (migration 10), one row
   * per Pod, `names` holding a JSON array of strings.
   *
   * Errors:
   *   - an unknown `podId` is not an error: it returns `[]`, as `readEvents`
   *     does for an unknown Pod.
   *   - a stored `names` value that is not a JSON array whose every member is
   *     a string throws `EventStoreError` (IO), as the store does for corrupt
   *     JSON in any other column. Nothing is repaired or rewritten.
   *   - a database failure throws `EventStoreError` (IO), like every other read.
   *
   * Read-only: writes nothing.
   */
  getTerminalSlashCommands(podId: PodId): string[];

  /**
   * REPLACES the Pod's stored terminal slash-command set with `names`, in the
   * order given. `[]` is stored as an empty set, not as "nothing stored"; the
   * two read back the same through `getTerminalSlashCommands`.
   *
   * Writes the `pod_terminal_slash_commands` row and nothing else: the `pods`
   * row is untouched, so `lastActiveAt` (which `updatePod` refreshes) does not
   * move, and no lane or event row is written.
   *
   * Idempotent: writing the same `names` twice leaves the same row.
   *
   * Errors:
   *   - no Pod row has `podId`: throws NOT_FOUND and writes nothing. Pre-checked,
   *     as `createLane` is, so a missing Pod is reported as NOT_FOUND and not as
   *     the foreign-key CONFLICT the database would otherwise raise.
   *   - a database failure throws `EventStoreError` (IO) and leaves the
   *     previously stored set as it was.
   */
  setTerminalSlashCommands(podId: PodId, names: readonly string[]): void;

  // -- lifecycle -----------------------------------------------------------

  close(): void;
}

/**
 * Factory. `filename` is an absolute path, or ':memory:' for tests.
 * Does NOT call migrate() — the caller does, so migration failures are
 * attributable.
 */
export type OpenEventStore = (filename: string) => EventStore;

/** Table/column names the SQLite schema must use, so tests can assert on them. */
export const SCHEMA_TABLES = [
  'pods',
  'lanes',
  'events',
  'schema_version',
  'pod_terminal_slash_commands',
  'pod_models',
  'pod_secrets',
] as const;
