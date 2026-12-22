/**
 * CONTRACT — Preload IPC surface. Frozen at Gate 2.
 *
 * Boundary between: T1 (writes the preload bridge), T7 (writes the main-process
 * handlers), and ALL of sub-sessions 2 and 3 (the renderer's only capability).
 *
 * Security posture (spec 3): renderer runs with `contextIsolation: true`,
 * `nodeIntegration: false`, `sandbox: true`. This file is the complete,
 * explicitly enumerated capability list. Anything not here is not reachable
 * from the renderer.
 *
 * HARD RULE the renderer depends on: no method here accepts or returns a
 * filesystem path the renderer can act on directly. Paths are opaque display
 * strings; every operation on one is named by id or performed by main.
 *
 * THE HARD RULE, RESTATED FOR BEACHCOMBER AND HELM — because both panels are
 * path-shaped by nature and "we obviously would not do that" is not a rule.
 * Beachcomber rows carry `displayPath` as an OPAQUE DISPLAY STRING: the
 * renderer prints it and never parses, joins, splits, resolves or sends it
 * back. Every mutating call on either namespace names a `BeachcomberEntryId`
 * or a `HelmScopeId` instead — `beachcomber.preview`/`beachcomber.trash` take
 * `{ scanId, ids }` and nothing else, and `helm.load`/`helm.save` take a
 * scopeId-keyed payload and nothing else. Those ids are MAIN-MINTED TOKENS the
 * renderer cannot forge: main alone holds the id -> absolute-path map, so a
 * renderer that wanted to trash or overwrite an arbitrary path on disk has no
 * way to name one. `HelmScope.displayPath` and `BeachcomberEntry.displayPath`
 * travel outward only; neither is ever accepted inward.
 *
 * BEACHCOMBER AND HELM ARE NOW POPULATED. They were held as optional
 * unpopulatable members reserved for sub-sessions 2/3; DIR session
 * 2026-08-19-orcastrate-beachcomber-helm escalated that reservation, had the
 * change approved at Gate 2, and filled both namespaces from the frozen
 * `./beachcomber` and `./helm` contracts. They are non-optional members: every
 * constructor of an `OrcastrateApi` — `src/preload/api.ts` and
 * `src/renderer/src/test-utils/stub-api.ts`, the only two in the tree — must
 * supply them. Changing either namespace's shape is still a contract change
 * and still requires an escalation.
 */

import type {
  Lane,
  LaneId,
  NormalizedEvent,
  PermissionMode,
  Pod,
  PodId,
  Seq,
} from './events';
import type { RoutingMode } from './lane-router';
import type { ProtectedName } from '../pod-backend';
// Type-only, and DELIBERATELY CIRCULAR: `./beachcomber` and `./helm` each
// import `IpcResult` from here. Both directions are `import type`, so nothing
// exists at runtime to cycle. The alternative — declaring those signatures
// inline — would split each panel's contract across two files.
import type { BeachcomberApi } from './beachcomber';
import type { HelmApi } from './helm';
import type { HelmChangedPush } from './helm';

// ---------------------------------------------------------------------------
// Error envelope
// ---------------------------------------------------------------------------

/**
 * EVERY invoke channel resolves with this envelope and NEVER rejects. An
 * Electron IPC rejection loses the error's type across the bridge, so failures
 * are modelled as data. The renderer must branch on `ok`.
 */
export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: IpcError };

export interface IpcError {
  code: IpcErrorCode;
  /** Safe to show the user. For FS errors this is the OS message verbatim (spec 7). */
  message: string;
  /** Present only in development builds. */
  detail?: string;
}

export type IpcErrorCode =
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_ARGUMENT'
  | 'CWD_MISSING'
  | 'SPAWN_FAILED'
  | 'NOT_RUNNING'
  | 'IO'
  | 'UNSUPPORTED'
  | 'INTERNAL';

// ---------------------------------------------------------------------------
// Channel names
// ---------------------------------------------------------------------------

/** Request/response channels, invoked via `ipcRenderer.invoke`. */
export const INVOKE_CHANNELS = {
  podList: 'pod:list',
  podCreate: 'pod:create',
  podUpdate: 'pod:update',
  podDelete: 'pod:delete',
  podOpen: 'pod:open',
  podClose: 'pod:close',
  podSend: 'pod:send',
  podInterrupt: 'pod:interrupt',
  /** Stops one running Calf. See `OrcastrateApi['pods']['stopCalf']`. */
  podStopCalf: 'pod:stopCalf',
  /** Asks the Matriarch to relay text to one running Calf. See `sendToCalf`. */
  podSendToCalf: 'pod:sendToCalf',
  podSetPermissionMode:'pod:setPermissionMode',
  podReconnect: 'pod:reconnect',
  /**
   * The pull of one Pod's visible slash-command list. Its key is the same one
   * `EVENT_CHANNELS` uses for the push; the objects are separate and the wire
   * names stay distinct.
   */
  podCommands: 'pod:commands',
  laneList: 'lane:list',
  eventsRead: 'events:read',
  permissionRespond: 'permission:respond',
  dialogPickDirectory: 'dialog:pickDirectory',
  appRoutingMode: 'app:routingMode',
  beachcomberScan: 'beachcomber:scan',
  beachcomberPreview: 'beachcomber:preview',
  beachcomberTrash: 'beachcomber:trash',
  helmScopes: 'helm:scopes',
  helmLoad: 'helm:load',
  helmSave: 'helm:save',
} as const;

/** Push channels, main -> renderer, delivered via `ipcRenderer.on`. */
export const EVENT_CHANNELS = {
  podEvent: 'push:podEvent',
  podStatus: 'push:podStatus',
  laneChanged: 'push:laneChanged',
  permissionRequested: 'push:permissionRequested',
  permissionResolved: 'push:permissionResolved',
  /** Advisory only. See the `helm.ts` header: the watch is never a guard. */
  helmChanged: 'push:helmChanged',
  /** One Pod's visible slash-command list. See `PodCommandsPush`. */
  podCommands: 'push:podCommands',
  /** The app-level cached auto-mode flag, on change only. See `AutoModeSupportPush`. */
  autoModeSupport: 'push:autoModeSupport',
  /** One Pod's permission mode as its CLI last reported it. See `PodPermissionModePush`. */
  podPermissionMode: 'push:podPermissionMode',
} as const;

// ---------------------------------------------------------------------------
// Request / response payloads
// ---------------------------------------------------------------------------

export interface CreatePodRequest {
  title: string;
  /**
   * Absolute path, obtained ONLY from `dialog.pickDirectory`. The renderer
   * never types one: main validates that it exists and is a directory, and
   * answers CWD_MISSING otherwise.
   */
  cwd: string;
  permissionMode: PermissionMode;
  envOverrides?: Record<string, string>;
  /** Absent or null: no model, the CLI default applies. Otherwise a non-empty string. */
  model?: string | null;
  /** Each a non-empty string. Absent or `{}`: no secret. */
  secrets?: Partial<Record<ProtectedName, string>>;
}

export interface UpdatePodRequest {
  podId: PodId;
  title?: string;
  tabOrder?: number;
  permissionMode?: PermissionMode;
  envOverrides?: Record<string, string>;
  /** A non-empty string sets the model; null clears it. Absent: unchanged. */
  model?: string | null;
  /**
   * Per name: a non-empty string sets (or replaces) that secret, null clears
   * it, and a name left out is unchanged. Absent: no secret changes.
   */
  secrets?: Partial<Record<ProtectedName, string | null>>;
}

// ---------------------------------------------------------------------------
// Pod deletion — AMENDED at Gate 2 of 2026-08-20-orcastrate-workspace-refinement
//
// `pods.delete` used to take a bare `PodId` and resolve `void`. It now takes a
// REQUEST and resolves a REPORT, because deletion can now also move the Pod's
// Claude Code session file to the OS recycle bin — and a caller has to say so
// explicitly, and has to be told what happened to the file.
//
// `INVOKE_CHANNELS.podDelete` keeps its name, `'pod:delete'`. Only the payload
// and the resolved value moved.
// ---------------------------------------------------------------------------

/**
 * A request object rather than a second positional boolean, because
 * `delete(podId, true)` at a call site says nothing about what `true` destroys.
 */
export interface DeletePodRequest {
  podId: PodId;
  /**
   * Also move this Pod's Claude Code session file to the OS recycle bin.
   *
   * REQUIRED, not optional and not defaulted. A caller that has not decided
   * must not be able to omit the field and get either behaviour by accident;
   * the renderer's confirmation dialog is what decides it, and that dialog
   * defaults the checkbox to FALSE.
   */
  deleteSession: boolean;
}

/**
 * What happened to the session file. Modelled as a VALUE for the same reason
 * `BeachcomberTrashResult` is: the Pod row really was deleted, and a failure to
 * also bin a file must not report as a failed deletion and leave the user
 * believing the Pod is still there.
 *
 *   'not-requested'  `deleteSession` was false. Nothing was attempted.
 *   'no-session'     `ccSessionId` was null — the Pod never reached its first
 *                    turn, so there is nothing on disk, or the CLI rejected a
 *                    resume of it and the fresh session has not yet reported
 *                    its own id. NOT an error.
 *   'not-found'      The file was not where it was expected. Already binned by
 *                    hand, or the CLI wrote it elsewhere. NOT an error.
 *   'trashed'        The trash port resolved. The file is in the recycle bin.
 *   'failed'         The trash port rejected. `sessionError` carries the
 *                    platform message VERBATIM.
 */
export type PodSessionRemovalOutcome =
  | 'not-requested'
  | 'no-session'
  | 'not-found'
  | 'trashed'
  | 'failed';

export interface PodDeletionResult {
  podId: PodId;
  /**
   * ALWAYS TRUE on a resolved result. The Pod row and its history are gone.
   * The field exists so the shape reads as a report rather than a bare enum,
   * and so a future soft-delete has somewhere to land without another
   * amendment.
   */
  podDeleted: true;
  session: PodSessionRemovalOutcome;
  /** Non-null if and only if `session === 'failed'`. The OS message verbatim. */
  sessionError: string | null;
}

/**
 * The main-process port that does the disk work, declared HERE rather than in
 * `src/main/pod-session/**` so `src/main/ipc/**` can name it without importing
 * an implementation module. Implemented in `src/main/pod-session/**`,
 * constructed in `src/main/index.ts` — the only place `CLAUDE_HOME` and the
 * application's single `TrashItem` are available — and injected onto
 * `IpcHandlerDeps` as `deletePodSession`.
 *
 * It takes the whole `Pod` rather than a `PodId` because it is called AFTER the
 * row has been read and deleted; a port that had to look the Pod up would need
 * the store.
 *
 * RESOLVES ALWAYS. It never rejects: a `TrashItem` rejection becomes
 * `{ outcome: 'failed', error }`. The rejection is caught THERE rather than in
 * the handler, so the handler has no branch that could turn a binned-file
 * failure into a failed deletion.
 */
export type PodSessionRemover = (
  pod: Pod,
) => Promise<{ outcome: PodSessionRemovalOutcome; error: string | null }>;

/**
 * A read names a range of the Pod's stored events: rows of `podId` (and of
 * `laneId` when present), above a lower bound (`afterSeq`, or the latest
 * `/clear` boundary under `fromLatestClear`) and below an upper bound
 * (`beforeSeq`). The page is `limit` rows of that range, cut from its oldest
 * end or, under `fromNewest`, its newest end, and is ascending by `seq` either
 * way. A request carrying neither `beforeSeq` nor `fromNewest` (or
 * `fromNewest: false`) is answered exactly as the forward read always was. No
 * combination of valid keys is refused: an empty range (for example
 * `afterSeq >= beforeSeq - 1`) answers `{ events: [], hasMore: false }`.
 */
export interface ReadEventsRequest {
  podId: PodId;
  laneId?: LaneId;
  /** Exclusive lower bound of the range: only rows with seq > `afterSeq`. A non-negative integer. */
  afterSeq?: Seq;
  /**
   * Exclusive upper bound of the range: only rows with seq < `beforeSeq`.
   * Omit for no upper bound.
   *
   * Errors: a present value that is not a positive integer (0, a negative
   * number, a non-integer or a non-number) answers `INVALID_ARGUMENT`
   * (`requireReadEventsRequest` in `src/main/ipc/validate.ts`).
   */
  beforeSeq?: Seq;
  /** Clamped to 5000 by main. */
  limit?: number;
  /**
   * When `true` AND `afterSeq` is absent or `0`, main reads as though
   * `afterSeq` were `latestClearSeq(podId) - 1`, so the first returned event
   * is the Pod's latest `/clear` boundary event itself (subject to `laneId`,
   * which filters as it does without the flag).
   *
   *   - The Pod has no `/clear` boundary: identical to the same request
   *     without the flag.
   *   - `afterSeq > 0`: the flag is ignored; the read is exactly the read
   *     without it.
   *   - `false` or absent: the unflagged read, unchanged.
   *   - `hasMore` keeps its meaning, under the same lane filter and never
   *     counting a row below the boundary: for a page cut from the oldest end,
   *     more rows above the last returned `seq`; for a page cut from the
   *     newest end (`fromNewest: true`), more rows below the first returned
   *     `seq`. The flag lowers the range's lower bound whatever `beforeSeq`
   *     and `fromNewest` say.
   *
   * Errors:
   *   - a present value that is not a boolean answers `INVALID_ARGUMENT`
   *     (`requireReadEventsRequest` in `src/main/ipc/validate.ts`), exactly as
   *     a malformed `afterSeq` does.
   *   - an unknown `podId` answers `NOT_FOUND`, unchanged.
   *
   * The validator rebuilds the request from known keys, so the flag reaches
   * `PodManager.readEvents` only if `requireReadEventsRequest` copies it.
   */
  fromLatestClear?: boolean;
  /**
   * Which end of the range the page is cut from. `true` cuts it from the
   * newest end (the range's `limit` highest-seq rows); absent or `false` cuts
   * it from the oldest end (its `limit` lowest-seq rows), as before. The page
   * is ascending by `seq` either way: it is never returned newest-first.
   *
   * Errors: a present value that is not a boolean answers `INVALID_ARGUMENT`
   * (`requireReadEventsRequest` in `src/main/ipc/validate.ts`), as a
   * non-boolean `fromLatestClear` does. The validator rebuilds the request
   * from known keys, so this key and `beforeSeq` reach `PodManager.readEvents`
   * only because it copies them.
   */
  fromNewest?: boolean;
}

export interface ReadEventsResponse {
  /** Strictly ascending by `seq`. */
  events: NormalizedEvent[];
  /**
   * True when the range holds a row beyond the page on the side it was cut
   * away from: a row above the last returned `seq` for a page cut from the
   * oldest end (so a forward read bounded by `beforeSeq` never reports a row at
   * or above `beforeSeq`), a row below the first returned `seq` for a page cut
   * from the newest end (so a backward read under `fromLatestClear` never
   * reports a row below the boundary). Always under the request's lane filter.
   * False for an empty page.
   */
  hasMore: boolean;
}

export interface PermissionRespondRequest {
  podId: PodId;
  requestId: string;
  decision: 'allow' | 'allow_always' | 'deny';
  /** Required when decision === 'deny'; INVALID_ARGUMENT otherwise. */
  reason?: string;
}

export interface PickDirectoryResponse {
  /** null when the user cancelled — cancellation is NOT an error. */
  path: string | null;
}

// ---------------------------------------------------------------------------
// Push payloads
// ---------------------------------------------------------------------------

export interface PodEventPush {
  podId: PodId;
  /** Batched in `seq` order. Never empty. */
  events: NormalizedEvent[];
}

export interface PodStatusPush {
  podId: PodId;
  status: Pod['status'];
  /** Present when status === 'beached'. */
  exitCode?: number | null;
  detail?: string;
}

export interface LaneChangedPush {
  podId: PodId;
  /** Full current lane list for the Pod — a snapshot, not a delta. */
  lanes: Lane[];
}

export interface PermissionRequestedPush {
  podId: PodId;
  laneId: LaneId;
  requestId: string;
  toolName: string;
  input: unknown;
}

export interface PermissionResolvedPush {
  podId: PodId;
  requestId: string;
  /** 'aborted' when the turn was interrupted before the user answered. */
  outcome: 'allow' | 'allow_always' | 'deny' | 'aborted';
}

/**
 * One slash command as the Agent SDK reports it (its `SlashCommand` type),
 * after main has normalized it. Main is the only normalizer, and these are
 * its rules:
 *
 * - `name` is a non-empty string with no leading slash, which is the SDK's own
 *   convention. An SDK entry that is not an object, or whose `name` is not a
 *   non-empty string, is DROPPED, and the entries after it keep their order.
 * - `description` and `argumentHint` are the SDK's string, or `''` when the
 *   SDK value is not a string.
 * - `aliases` holds the string members of the SDK's array, in order. It is
 *   `[]` when the SDK omits the field or sends something that is not an array.
 */
export interface SlashCommandInfo {
  name: string;
  description: string;
  argumentHint: string;
  aliases: string[];
}

/**
 * The WHOLE visible slash-command list for one Pod: a snapshot, not a delta.
 * Each push replaces whatever the renderer held for that Pod, and pushes for
 * one Pod arrive in the order main emitted them, so the latest push is the
 * current list. No push carries a revision.
 *
 * A renderer may also read the same list over `pod:commands`
 * (`OrcastrateApi['pods'].commands`). PUSH WINS: the renderer drops a pull
 * answer for a Pod if a push for that Pod arrived after the pull was sent. A
 * push for that Pod that arrived before the pull was sent does not drop it, and
 * a push for any other Pod never does. When a pull answer is not dropped, it
 * replaces the renderer's list for that Pod wholesale, exactly as a push does.
 */
export interface PodCommandsPush {
  podId: PodId;
  /**
   * In the SDK's order, with the terminal set removed: the commands the
   * session's latest `system`/`init` names in `terminal_slash_commands` or,
   * before the session's first init, the commands in the Pod's stored set
   * (the set the Pod's latest init stored). May be empty.
   */
  commands: SlashCommandInfo[];
}

/**
 * Main's cached answer to "does the model support auto mode", one value for
 * the whole app, not per Pod.
 *
 * Main derives a Pod's answer from two values of that Pod's SDK session: the
 * model list `Query.supportedModels()` returns, and the `model` string of the
 * latest `system`/`init` message. The matching entries are the object entries
 * whose `value` or `resolvedModel` strictly equals that model string; the
 * answer is `true` if any matching entry has `supportsAutoMode === true`, else
 * `false` if any has `supportsAutoMode === false`, else undefined.
 *
 * - A Pod with no defined answer leaves the cached value as it was.
 * - A cached value outlives the Pod that produced it and lasts for the main
 *   process's lifetime.
 * - Main pushes only when the cached value changes, and never pushes `null`;
 *   so a renderer that has received no push since its store started holds
 *   `null`, including after a reload, until the cached value next changes.
 */
export interface AutoModeSupportPush {
  /** The new cached value: whether the most recent defined answer said yes. */
  supported: boolean;
}

/**
 * One Pod's permission mode, as the CLI running that Pod's session last
 * reported it, after main has written it to the Pod row.
 *
 * WHEN MAIN SENDS IT. Main reads `permissionMode` from every `system`/`init`
 * and every `system`/`status` message of an open Pod's session (the SDK's
 * `SDKSystemMessage.permissionMode` and `SDKStatusMessage.permissionMode?`).
 * It writes the value to the Pod row and then sends exactly one push carrying
 * it, when and only when all of these hold:
 *   - the session is not disposed (the Pod has not been closed, beached or
 *     deleted, and no `deletePod` is under way for it);
 *   - the value passes `isAllowedPermissionMode` (src/main/pod/options.ts),
 *     so it is a string member of `ALLOWED_PERMISSION_MODES`;
 *   - the Pod row exists and its `permissionMode` differs from the value.
 * Otherwise main writes nothing, sends nothing, and logs nothing. In
 * particular: a `system`/`status` with no `permissionMode` (a compacting
 * status) changes nothing; a reported `manual` (accepted by the CLI, absent
 * from the SDK union) or a non-string changes nothing and is not an error.
 *
 * ORCASTRATE'S OWN CHANGES. The CLI reports every change of its mode,
 * including the ones Orcastrate asks for. `pods.update` carrying
 * `permissionMode` writes the row before it applies the mode to the CLI, so
 * the report that follows finds the row equal and changes nothing.
 * `pods.setPermissionMode` writes the row after the CLI accepts the change: a
 * report that arrives after that write changes nothing, and one that arrives
 * before it writes and pushes that same mode once, after which
 * `setPermissionMode`'s own write leaves the mode as it is. Either way the
 * renderer receives at most one push per change, and never a mode other than
 * the one the CLI reported last.
 *
 * THE ROW WRITE KEEPS `lastActiveAt`. A CLI report is bookkeeping, not use of
 * the Pod, so the write passes the row's current `lastActiveAt` rather than
 * letting the store restamp it.
 *
 * ORDERING. The row holds the pushed mode before the push is sent, so a
 * `pods.list` issued after a push is received answers that mode or a later
 * one. Pushes for one Pod arrive in the order main sent them and carry no
 * revision: the latest push is the Pod's current mode. Main sends no push on
 * create, open, reopen or update; the renderer has the mode from the `Pod`
 * those calls return.
 *
 * ERRORS. None cross this channel: the push carries no error envelope. A row
 * write that throws is reported in main as one error-level log naming the
 * step and the Pod id, nothing is pushed for that report, and the session's
 * stream continues.
 */
export interface PodPermissionModePush {
  podId: PodId;
  /** Always a member of `ALLOWED_PERMISSION_MODES`; never `null`. */
  permissionMode: PermissionMode;
}

// ---------------------------------------------------------------------------
// The object exposed on `window.orcastrate`
// ---------------------------------------------------------------------------

/** Every `on*` returns an unsubscribe function. Renderer MUST call it on unmount. */
export type Unsubscribe = () => void;

export interface OrcastrateApi {
  /**
   * `Pod.status` IS THE SINGLE AUTHORITATIVE FIELD for whether main holds a
   * live `PodRunner` for a Pod. Nothing else on this surface reports it, and
   * NO METHOD HERE MAY EVER CARRY A PARALLEL OPENNESS FIELD — not on a reply,
   * not on a push, not on a request. This is a PROHIBITION, not a preference:
   * two fields describing one fact are two fields in a position to disagree,
   * which is the exact defect class this rule exists to prevent.
   *
   * OPENNESS IS DERIVED FROM `status`, by exactly one rule, written in the
   * POSITIVE form:
   *
   *     opened  <=>  status === 'idle' || status === 'running' || status === 'waiting'
   *
   * `'closed'` and `'beached'` are the not-open statuses. The positive form is
   * mandatory because it fails CLOSED: a status a future build does not
   * recognise reads as not-open, which shows a redundant run control rather
   * than enabling a composer over a process that is not there. The negative
   * spelling (`status !== 'closed' && status !== 'beached'`) must be
   * re-audited every time the union grows, and is forbidden here for that
   * reason.
   *
   * THERE IS EXACTLY ONE IMPLEMENTATION OF THAT RULE IN THE REPOSITORY, and it
   * lives in the renderer's `derivePodList`. Main does not need it: main knows
   * from its own session registry and simply writes the correct status. No
   * shared helper is exported from this file — `ipc.ts` would become a
   * dependency edge between otherwise independent consumers for a three-token
   * expression.
   *
   * WHAT THAT MEANS FOR THIS NAMESPACE, stated so a later patch cannot drift:
   * every method that returns a `Pod` returns a plain `Pod` — no wrapper type,
   * no projection, no added field. A `PodView`-shaped wrapper WAS PROPOSED and
   * was REJECTED at Gate 2 of DIR session 2026-08-20-orcastrate-pod-lifecycle;
   * it must not reappear. `PodStatusPush` likewise keeps its exact shape:
   * `podId`, `status`, and — for `'beached'` alone — `exitCode` and `detail`.
   *
   * `status` TRAVELS OUTWARD ONLY. No request payload on this surface carries
   * one, so `src/main/ipc/**` performs no status validation; the product's
   * only runtime enforcement of the status set is the SQLite CHECK constraint
   * at the schema head. Adding a status validator at this boundary would be a
   * design change, not a hardening.
   *
   * See `PodStatus` in `./events` for the meaning of each of the five values.
   */
  pods: {
    list(): Promise<IpcResult<Pod[]>>;
    create(req: CreatePodRequest): Promise<IpcResult<Pod>>;
    update(req: UpdatePodRequest): Promise<IpcResult<Pod>>;
    /**
     * Deletes the Pod row and its history, permanently, and — only when
     * `deleteSession` is true — moves this Pod's Claude Code session file to
     * the OS recycle bin. Answers `NOT_FOUND` for an unknown Pod and
     * `INVALID_ARGUMENT` for a payload that is not a `DeletePodRequest`. A
     * trash failure is NOT an error: it is `session: 'failed'` on an `ok`
     * result, because the Pod row really was deleted.
     */
    delete(req: DeletePodRequest): Promise<IpcResult<PodDeletionResult>>;
    /** Starts (or resumes) the CLI process for a Pod. */
    open(podId: PodId): Promise<IpcResult<Pod>>;
    /** Stops the process; the Pod row and transcript survive. */
    close(podId: PodId): Promise<IpcResult<void>>;
    /** Re-resume after Beached (spec 8). */
    reconnect(podId: PodId): Promise<IpcResult<Pod>>;
    /**
     * Main's CURRENT visible slash-command list for the Pod `podId`.
     *
     * WHAT IT ANSWERS, as `{ ok: true, value }`:
     *   - For an open Pod whose session has a visible list: that list. It is
     *     the list main would push now, under the same rules as
     *     `PodCommandsPush`: every entry normalized as `SlashCommandInfo` says,
     *     in the SDK's order, minus the commands the session's latest
     *     `system`/`init` names in `terminal_slash_commands` or, before that
     *     init, the commands in the Pod's stored set (the set the Pod's latest
     *     init stored, empty when nothing is stored). It is equal, entry by
     *     entry on all four fields, to the `commands` of the last
     *     `push:podCommands` main emitted for that session.
     *   - For an open Pod whose session has no catalog yet (the initial read
     *     has not answered, timed out, rejected, or the runner has no command
     *     surface, and no `commands_changed` has arrived): `[]`.
     *   - For a Pod with no live session (`'closed'` or `'beached'`, including
     *     a Pod that had a list before it was closed, and a Pod with a stored
     *     terminal set): `[]`. A list never outlives the session that
     *     reported it.
     *
     * It reads only. It emits no push, writes no row, logs nothing, and starts
     * no `supportedCommands()` read.
     *
     * Resolves, never rejects. ERRORS, as `{ ok: false, error: { code, message } }`:
     *   INVALID_ARGUMENT  `podId` is not a non-empty string
     *   NOT_FOUND         no Pod row has that id
     *   INTERNAL          anything else, through the handler envelope
     */
    commands(podId: PodId): Promise<IpcResult<SlashCommandInfo[]>>;
    /** Enqueues a user message. Resolves on enqueue, not on turn completion. */
    send(podId: PodId, text: string): Promise<IpcResult<void>>;
    interrupt(podId: PodId): Promise<IpcResult<void>>;
    /**
     * Stops one running Calf: main calls `PodRunner.stopAgent(<the lane's
     * agentId>)`. Resolves `{ ok: true, value: undefined }` when the SDK
     * acknowledges. It writes no row, appends no event, pushes nothing, changes
     * no lane or Pod status and settles no permission request: the lane closes
     * later, through the existing routing, when the CLI reports the task's
     * terminal status.
     *
     * Resolves, never rejects. ERRORS, as `{ ok: false, error }`, the first
     * that holds:
     *   INVALID_ARGUMENT  `podId` or `laneId` is not a non-empty string
     *   NOT_RUNNING       no live session for `podId` (also when no Pod row has
     *                     that id, as `send` answers), message
     *                     `Pod <podId> is not open`
     *   NOT_FOUND         no lane `laneId`, or the lane belongs to another Pod:
     *                     `no lane <laneId> in Pod <podId>`
     *   INVALID_ARGUMENT  the lane's `kind` is not `'calf'`:
     *                     `lane <laneId> is not a Calf lane`
     *   INVALID_ARGUMENT  the lane's `agentId` is null:
     *                     `lane <laneId> has no agent id`
     *   INVALID_ARGUMENT  the lane's `status` is not `'running'`:
     *                     `lane <laneId> is not running`
     *   NOT_RUNNING       the runner rejected `NOT_RUNNING`
     *   (classified)      any other runner/SDK rejection, through `toIpcError`
     *                     (a plain `Error` is INTERNAL carrying its message)
     * The lane is read from the store (`EventStore.getLane`), so `agentId` and
     * `status` are the persisted values the renderer's rail also shows.
     */
    stopCalf(podId: PodId, laneId: LaneId): Promise<IpcResult<void>>;
    /**
     * Asks the Matriarch to relay `text` to one running Calf. In order:
     *   1. the checks `stopCalf` makes, with the same codes and messages, plus
     *      `text` not a non-empty string -> INVALID_ARGUMENT (handler);
     *   2. `text` whitespace-only -> INVALID_ARGUMENT `text must not be blank`
     *      (checked after the lane checks);
     *   3. `calfRelayPrompt(lane.agentId, text)` is appended as a `user_message`
     *      on the Pod's Matriarch lane through the same path `send` uses, so it
     *      is persisted, pushed to renderers and recorded as a pending echo
     *      exactly as a typed prompt is, and renders as the user's own turn;
     *   4. `runner.sendToAgent(lane.agentId, text)` is called once, with `text`
     *      verbatim (the runner applies the same framing);
     *   5. a resolved `{ supported: false }` -> UNSUPPORTED
     *      `this Pod cannot relay a message to agent <agentId>`; a rejection is
     *      classified as for `stopCalf`.
     * The append precedes the runner call for the reason `send` gives: the
     * prompt must take a lower `seq` than anything the turn it causes produces.
     * A failure at step 4 or 5 leaves the appended row in place, as `send`
     * does. `text` is never trimmed, normalised or rewritten.
     *
     * CONSENT (design spec 5.3, Security constraint). Nothing on this path
     * reads, answers, settles or aborts a pending permission request: the
     * session's pending map is untouched, no `push:permissionResolved` is
     * emitted, and a Calf's open prompt stays open until `permission:respond`
     * answers it, whatever `text` says.
     */
    sendToCalf(podId: PodId, laneId: LaneId, text: string): Promise<IpcResult<void>>;
    setPermissionMode(podId: PodId, mode: PermissionMode): Promise<IpcResult<void>>;
  };

  lanes: {
    list(podId: PodId): Promise<IpcResult<Lane[]>>;
  };

  events: {
    read(req: ReadEventsRequest): Promise<IpcResult<ReadEventsResponse>>;
  };

  permissions: {
    respond(req: PermissionRespondRequest): Promise<IpcResult<void>>;
  };

  dialog: {
    pickDirectory(): Promise<IpcResult<PickDirectoryResponse>>;
  };

  app: {
    /**
     * Which routing mode the build was compiled against, decided by the T2
     * probe findings. The renderer uses it to choose lane rail vs inline
     * dispatch rendering (spec 4.3 fallback). Constant for the app's lifetime.
     */
    routingMode(): Promise<IpcResult<RoutingMode>>;
  };

  on: {
    podEvent(cb: (p: PodEventPush) => void): Unsubscribe;
    podStatus(cb: (p: PodStatusPush) => void): Unsubscribe;
    laneChanged(cb: (p: LaneChangedPush) => void): Unsubscribe;
    permissionRequested(cb: (p: PermissionRequestedPush) => void): Unsubscribe;
    permissionResolved(cb: (p: PermissionResolvedPush) => void): Unsubscribe;
    /** Advisory. The form goes stale; it does NOT become safe to save. */
    helmChanged(cb: (p: HelmChangedPush) => void): Unsubscribe;
    /** A Pod's visible slash-command list, whole. The latest push wins. */
    podCommands(cb: (p: PodCommandsPush) => void): Unsubscribe;
    /**
     * Main's cached auto-mode flag, sent only when it changes and never as
     * `null`. The latest push wins. See `AutoModeSupportPush`.
     */
    autoModeSupport(cb: (p: AutoModeSupportPush) => void): Unsubscribe;
    /**
     * A Pod's permission mode as its CLI last reported it, after main wrote it
     * to the Pod row. Delivers each payload unchanged; the returned
     * `Unsubscribe` removes exactly this subscription. The latest push for a
     * Pod is its current mode. See `PodPermissionModePush`.
     */
    podPermissionMode(cb: (p: PodPermissionModePush) => void): Unsubscribe;
  };

  /**
   * POPULATED by DIR session 2026-08-19-orcastrate-beachcomber-helm, from the
   * frozen `./beachcomber` and `./helm` contracts. Non-optional: both
   * constructors of this type must supply them.
   */
  beachcomber: BeachcomberApi;
  helm: HelmApi;
}

declare global {
  interface Window {
    orcastrate: OrcastrateApi;
  }
}
