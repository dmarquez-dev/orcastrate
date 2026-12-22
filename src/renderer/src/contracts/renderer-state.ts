/**
 * CONTRACT — Renderer state layer. Frozen at Gate 2.
 *
 * Boundary between:
 *   - T5 (PRODUCER)  writes `src/renderer/src/state/**` and is the only task
 *                    that calls `window.orcastrate`.
 *   - T4 (Pod bar / New Pod dialog / shell), T6 (lane rail / transcript),
 *     T7 (composer / permission cards) — CONSUMERS. They render; they never
 *     touch `window.orcastrate` directly.
 *   - T8 (renderer test suite) asserts the guarantees stated here.
 *
 * This file deliberately does NOT restate `@shared/contracts/ipc`. It imports
 * from it. Anything reachable on `window.orcastrate` keeps its frozen shape;
 * what is defined here is the renderer's own view of that data.
 *
 * SECURITY POSTURE this file inherits and must not weaken (spec 3):
 * `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. No
 * module under `src/renderer/**` may import a `node:` builtin. Every path is
 * an OPAQUE DISPLAY STRING: the renderer shows `Pod.cwd`, and obtains a new
 * one only from `dialog.pickDirectory()`. It never composes, parses, joins, or
 * types a path.
 *
 * ERROR DISCIPLINE, which is the single most-guessed-wrong part of this
 * boundary: every invoke channel resolves an `IpcResult<T>` and NEVER rejects.
 * Every action below mirrors that — it resolves an `ActionResult<T>` and never
 * rejects and never throws. A consumer that writes `try/catch` around an
 * action, or `.catch()` on its promise, has misread this contract; a consumer
 * that fails to branch on `ok` renders a success state for a failure.
 *
 * Everything here is JSON-serializable data plus functions. No Date objects.
 */

import type { ReactNode } from 'react';

import type {
  Lane,
  LaneId,
  LaneStatus,
  NormalizedEvent,
  Pod,
  PodId,
  PodStatus,
  Seq,
  Timestamp,
} from '@shared/contracts/events';
import type {
  CreatePodRequest,
  DeletePodRequest,
  IpcError,
  PermissionRespondRequest,
  PodDeletionResult,
  SlashCommandInfo,
  UpdatePodRequest,
} from '@shared/contracts/ipc';
import type { RoutingMode } from '@shared/contracts/lane-router';

// ---------------------------------------------------------------------------
// Result envelope
// ---------------------------------------------------------------------------

/**
 * The renderer-side mirror of `IpcResult<T>`. Structurally identical on
 * purpose: an action that passes an IPC failure through hands back the SAME
 * `IpcError` object, unmodified, so the message the main process wrote is the
 * message the user reads (spec 7).
 *
 * An action MAY also produce an error that never crossed IPC — a locally
 * detected precondition failure. Those use `INVALID_ARGUMENT` with a
 * renderer-authored `message`, and are the only errors this layer invents,
 * with one exception: `sendComposer`'s refusal for a closed Pod uses
 * `NOT_RUNNING`, the code main uses for a Pod that is not open.
 */
export type ActionResult<T = void> =
  | { ok: true; value: T }
  | { ok: false; error: IpcError };

/**
 * `ActionResult<PodDeletionResult>`, named so the confirmation dialog can hold
 * one (`contracts/pod-deletion.ts` section 4).
 */
export type PodDeletionActionResult = ActionResult<PodDeletionResult>;

/**
 * TODAY'S CAP ON FOLLOWER PANES, and the only place it is written down.
 *
 * The behaviour adopted at Gate 1 is Matriarch-always-primary with ONE
 * follower steered from the rail. That is a CAP on a list, not a different
 * shape: growing to two Calves later is a change to this number plus the
 * layout, and costs neither a further contract amendment nor a rewrite of the
 * pane model's tests. See `contracts/renderer-panes.ts`.
 */
export const MAX_FOLLOWER_PANES = 1;

/** Load lifecycle for anything fetched over IPC. */
export type LoadPhase = 'idle' | 'loading' | 'ready' | 'error';

/**
 * `value` is ALWAYS present and always renderable — an empty array or a null,
 * never `undefined`. Consumers render `value` regardless of `phase`, and use
 * `phase` only to decide whether to show a spinner or `error`. This is what
 * keeps a refetch from blanking a populated pane.
 */
export interface Loadable<T> {
  phase: LoadPhase;
  value: T;
  /** Non-null if and only if `phase === 'error'`. */
  error: IpcError | null;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface WorkspaceProviderProps {
  children: ReactNode;
  /**
   * Test seam. Omitted in the app, where the provider reads
   * `window.orcastrate`. Supplying a stub is how T8 drives the whole renderer
   * without Electron. When `window.orcastrate` is absent AND this is omitted,
   * the provider must render `children` with every `Loadable` in phase
   * `'error'` carrying code `INTERNAL` — it must NOT throw, because a throw
   * during module init blanks the window with no diagnosis.
   */
  api?: typeof window.orcastrate;
}

/**
 * SUBSCRIPTION GUARANTEE. The provider subscribes to every push channel
 * `EVENT_CHANNELS` declares exactly once on mount and calls every returned `Unsubscribe` on unmount. No
 * consumer subscribes; a component that calls `window.orcastrate.on.*` is
 * outside this contract and will double-count events.
 */
export declare function WorkspaceProvider(props: WorkspaceProviderProps): ReactNode;

/**
 * The whole state layer, as one context value. The hooks below are the
 * supported access path; this type exists so the provider and the tests can
 * name it.
 */
export interface WorkspaceStore {
  pods: PodListView;
  activePodId: PodId | null;
  /** Undefined when no Pod is active, or the active Pod has not been opened. */
  session: PodSessionView | undefined;
  /**
   * `null` while unresolved. Resolved from `app.routingMode()` by the startup
   * read or, after that read failed, by a successful `retryRoutingMode()`;
   * constant for the app's lifetime from then on (frozen contract, `ipc.ts`).
   *
   * 'lanes'  -> render the lane rail and route events per lane.
   * 'inline' -> spec 4.3's fallback: every event carries the Matriarch's
   *             laneId, so the rail lists lanes for status only and the
   *             transcript renders dispatches inline.
   * A consumer MUST NOT hardcode either branch.
   */
  routingMode: RoutingMode | null;
  /**
   * Non-null IF AND ONLY IF the most recent SETTLED routing-mode read — the
   * startup read or `retryRoutingMode()` — resolved `{ ok: false }`, and no
   * retry is in flight; it is then that `IpcError` object, passed through
   * unmodified (same message, same code), and `routingMode` stays `null`.
   * `null` before the startup read settles, while a retry is in flight, and
   * after a success. Writers: the startup read and `retryRoutingMode`, nothing
   * else.
   *
   * No bridge (`api === null`): stays `null` — that case already surfaces
   * through `pods`' `INTERNAL` error.
   */
  routingModeError: IpcError | null;
  actions: WorkspaceActions;
}

export declare function useWorkspace(): WorkspaceStore;

// ---------------------------------------------------------------------------
// Pods
// ---------------------------------------------------------------------------

/**
 * ORDERING GUARANTEE: `value` is sorted by `Pod.tabOrder` ascending, ties
 * broken by `createdAt` ascending, then `id`. The order is stable across
 * re-renders and across refetches. The Pod bar renders this array in index
 * order and performs no sorting of its own.
 *
 * PERMISSION MODE: a Pod's `permissionMode` follows `push:podPermissionMode`,
 * the mode the CLI running that Pod's session last reported. The store
 * subscribes to `on.podPermissionMode` in `start()` with the other push
 * channels and unsubscribes it once in `stop()`. A push writes the mode onto
 * the named Pod's row, changes no other field and issues no IPC call. A push
 * for a Pod the list does not hold, for a Pod `deletePod` removed, or carrying
 * the mode the row already holds commits nothing.
 */
export interface PodListView extends Loadable<PodTabVm[]> {}

/** One Pod bar tab. Derived state only — no field here is stored server-side. */
export interface PodTabVm {
  pod: Pod;
  /** `pod.id === activePodId`. */
  active: boolean;
  /**
   * Main holds a live PodRunner for this Pod. DERIVED from `pod.status`: true
   * for `idle`, `running` and `waiting`; false for `closed` and `beached`.
   * Never stored, never latched, never defaulted, and never inferred from a
   * call the renderer made. `status` is the single authoritative field — see
   * `PodStatus` in `events.ts`. A Pod row can exist with no process; the tab
   * renders it dimmed.
   */
  opened: boolean;
  /**
   * Mirrors `pod.status`, restated so a consumer never re-derives it.
   * `opened` beside it IS that derivation, performed once, so a consumer never
   * repeats it either.
   */
  status: PodStatus;
  /**
   * TRUE when this Pod has at least one UNANSWERED permission request, in any
   * of its lanes. Spec 5.4: the badge exists so a BACKGROUNDED Pod waiting on
   * the user is visible without switching to it — so this must be true for
   * non-active Pods, which is exactly the case a naive implementation misses.
   * Cleared when the last pending request for the Pod resolves, including
   * resolution with outcome `'aborted'`.
   */
  awaitingPermission: boolean;
  /** Count of unanswered requests. >= 1 whenever `awaitingPermission`. */
  pendingPermissionCount: number;
  /**
   * Events arrived for this Pod since it was last active. Zero for the active
   * Pod at all times.
   */
  unreadEventCount: number;
}

// ---------------------------------------------------------------------------
// A Pod's session: lanes, transcripts, permissions, composer
// ---------------------------------------------------------------------------

export interface PodSessionView {
  podId: PodId;
  /** Snapshot-replaced wholesale on every `laneChanged` push (see below). */
  lanes: Loadable<LaneRowVm[]>;
  /**
   * AMENDMENT (`contracts/renderer-panes.ts` section 1). The three fields below
   * REPLACE the deleted `selectedLaneId` and `pinnedLaneId`.
   *
   * The lane in the primary pane. NON-NULL once `lanes.value` is non-empty.
   *
   * TODAY'S POLICY, ASSERTED RATHER THAN ENCODED: this is ALWAYS the Matriarch.
   * `primaryLaneId === matriarchOf(lanes).id` holds after every action and
   * after every `laneChanged` snapshot. Nothing in `WorkspaceActions` can move
   * another lane into it — THERE IS NO ACTION THAT WRITES THIS FIELD, which is
   * what makes "the Matriarch is never displaced" a property of the action
   * surface rather than a rule someone has to remember.
   *
   * `null` ONLY while the lane list is empty (before `lanes.list` answers, or
   * for a Pod that has never opened). A consumer renders "No lane selected" for
   * null exactly as it did for `selectedLaneId`.
   */
  primaryLaneId: LaneId | null;
  /**
   * Lanes in follower panes, in DISPLAY ORDER, left to right after the primary.
   *
   * TODAY'S POLICY, ASSERTED RATHER THAN ENCODED: `followerLaneIds.length <= 1`
   * (`MAX_FOLLOWER_PANES`). `WorkspaceLayoutProps.split` is fed
   * `followerLaneIds[0] ?? null`, so an empty array is the unsplit view and a
   * one-element array is today's split.
   *
   * INVARIANT — UNIQUENESS. This replaces the deleted
   * `pinnedLaneId !== selectedLaneId` invariant, and it is one rule at any N:
   *   - `primaryLaneId` is never a member of `followerLaneIds`;
   *   - `followerLaneIds` contains no duplicates;
   *   - every member names a lane in `lanes.value`.
   * The state layer restores all three after every `laneChanged` snapshot.
   *
   * DELETED WITH THE OLD SHAPE: swap-on-pin. Showing a lane that is already in
   * a follower pane no longer exchanges the two panes — see `showLane`.
   */
  followerLaneIds: readonly LaneId[];
  /**
   * Index into `followerLaneIds` naming the pane a rail selection replaces.
   * `null` when `followerLaneIds` is empty.
   *
   * At today's cap of one follower this is always `0` when a follower exists,
   * and the focus rule degenerates to "clicking a Calf updates the Calf pane,
   * always" — which is the whole user-visible point of the change.
   */
  focusedFollowerIndex: number | null;
  /** Per-lane transcript state, keyed by LaneId. Missing key === not yet read. */
  transcripts: Readonly<Record<LaneId, TranscriptView | undefined>>;
  /** Backfill paging cursor, per Pod (not per lane). See `TranscriptView`. */
  backfill: BackfillState;
  /** Unanswered permission requests for this Pod, oldest first. */
  pendingPermissions: PermissionCardVm[];
  /** The Pod-level composer. Bound to the Pod, never to a lane (spec 5.2). */
  composer: ComposerState;
}

/**
 * One lane rail row (spec 5.1). The rail is a LIST, not a tab row.
 *
 * ORDERING GUARANTEE: the Matriarch is index 0, always, even if the push
 * delivered it elsewhere. Calves follow, sorted by `lane.startedAt` ascending,
 * ties broken by `lane.id`. Stable across snapshots: a lane that changes only
 * its status does not move.
 *
 * A FIELD WAS DELETED FROM THIS INTERFACE — the boolean that gated the lane
 * rail's pin control (`contracts/lane-pin-removal.ts` sections 1 and 2). The
 * rail no longer renders that control, so the field had no reader left. The
 * contract is the one place its name still appears, deliberately: reproducing
 * a dead symbol here is how a later reader mistakes a tombstone for a field.
 *
 * NEITHER RULE IT CARRIED WAS DROPPED. The Matriarch's undisplaceability was
 * already a property of `showLane` (branch 2 opens no follower for the
 * primary), and the 'inline'-mode suppression MOVED INTO `showLane` as step 0
 * — into the action, so `jumpToLane` inherits it by delegating, rather than
 * onto a view model every consumer must remember to consult.
 */
export interface LaneRowVm {
  lane: Lane;
  /** `lane.kind === 'matriarch'`. Pinned to the top of the rail. */
  isMatriarch: boolean;
  /**
   * AMENDMENT (`contracts/renderer-panes.ts` section 3). The three fields below
   * REPLACE the deleted `selected` and `pinned`.
   *
   * `lane.id === primaryLaneId`. True for exactly one row, and today that row
   * is always the Matriarch.
   */
  inPrimaryPane: boolean;
  /** `followerLaneIds.includes(lane.id)`. */
  inFollowerPane: boolean;
  /**
   * True when this row's lane is the one a rail click would REPLACE — i.e.
   * `followerLaneIds[focusedFollowerIndex] === lane.id`. Present so the rail
   * can mark the pane it is about to overwrite; a consumer that ignores it is
   * still correct at today's cap of one.
   */
  focusedFollower: boolean;
  /** `lane.subagentType ?? 'matriarch'` — the rail's "agent type" column. */
  agentType: string;
  /** `lane.description`, or null for the Matriarch. */
  description: string | null;
  status: LaneStatus;
  /**
   * The POD's status, when this row reports it INSTEAD OF its lane's — `null`
   * otherwise.
   *
   * `null` is not "unknown". It means: THIS ROW REPORTS ITS LANE STATUS. It is
   * the DEFAULT for every row, and that default is the whole of the
   * pre-amendment behaviour, preserved.
   *
   * THE FOUR RULES (`contracts/lane-row-pod-status.ts` section 2):
   *   1. `null` is the default. Every row for which the state layer has not
   *      decided otherwise carries it, and renders `status` above.
   *   2. Non-null ONLY for the Matriarch, and only while `lane.endedAt === null`.
   *   3. Every Calf row is `null` UNCONDITIONALLY, whatever the Pod is doing. A
   *      Calf is created when dispatched and ends when its subagent finishes,
   *      and a subagent never waits on user input, so a `running` Calf genuinely
   *      is working.
   *   4. Once the Matriarch's lane has ENDED, the terminal `LaneStatus` WINS:
   *      `Stopped` / `Done` / `Orphaned` keep today's word, hue and frozen
   *      `elapsedMs`. A terminal lane state is a real fact with an `endedAt`
   *      behind it, and must not be overwritten by the Pod's status.
   *
   * WHY A DISTINCT FIELD AND NOT A WIDENED `status: LaneStatus | PodStatus`.
   * The two unions COLLIDE on the literal `'running'` — the one value where they
   * disagree about what they mean. `LaneStatus.running` is a LIFETIME flag (a
   * lane is `running` iff it has not ended); `PodStatus.running` is an ACTIVITY
   * flag (the Pod is streaming a turn). `status` is carried into the
   * `data-status` HTML attribute, which is consumed by CSS selectors
   * (`LaneRail.module.css` `.status[data-status='running'] .dot`) and by
   * `row.querySelector('[data-status]')` in three suites (`LaneRail.test.tsx`,
   * `stopped-lane.test.tsx`, `orphaned-lane.test.tsx`). A widened union would put
   * both vocabularies into that one attribute, so the pulse rule would match a
   * streaming Pod and a merely-unended lane alike — which is this defect itself,
   * re-encoded in CSS. A distinct field makes the collision impossible by
   * construction and leaves every existing rule and query untouched.
   */
  podStatus: PodStatus | null;
  /**
   * Milliseconds from when the lane's current run began
   * (`lane.resumedAt ?? lane.startedAt`) to `lane.endedAt`, or to now while
   * the lane is running, so a resumed lane restarts from zero. Recomputed on a timer owned by the state layer, NOT by
   * each row — a running lane's row re-renders about once a second, and a
   * finished lane's `elapsedMs` is frozen and stops re-rendering.
   */
  elapsedMs: number;
  /** Events appended to this lane since it was last shown in a pane. */
  unreadEventCount: number;
  /** This lane has an unanswered permission request. */
  awaitingPermission: boolean;
  /**
   * The lane's agent is WORKING right now. Derived by the state layer from
   * this row's own fields, by exactly these rules:
   *   W1. Matriarch row (`isMatriarch === true`): working iff
   *       `podStatus === 'running'`. Its `status` is never consulted:
   *       `LaneStatus.running` is a lifetime flag and stays `running` for the
   *       Pod's whole life.
   *   W2. Calf row (`isMatriarch === false`): working iff `status === 'running'`.
   *   W3. In both cases, NOT working while `awaitingPermission === true`.
   *
   * In production code, computed in `deriveLaneRail` through `isLaneWorking`
   * and nowhere else (test fixtures also build it); never stored. The
   * transcript reads this field off the same row the rail renders, so the two
   * cannot disagree.
   */
  working: boolean;
}

/**
 * One lane's transcript.
 *
 * ORDERING AND DEDUPE GUARANTEE — the part a consumer must be able to rely on
 * blindly: `events` is strictly ascending by `NormalizedEvent.seq` and contains
 * no duplicate `seq`. It promises NO index stability: backfill pages arrive
 * newest first, so each older page is merged in AHEAD of what is loaded and
 * every event already present moves to a higher index. Key rows by `seq` or
 * `id`, never by position. Backfilled pages and live pushes are merged by
 * `seq`, so a live event that arrives mid-backfill is not duplicated when the
 * page carrying it lands, and is not dropped either.
 *
 * THE `/clear` CUT. `events` starts at the Pod's latest LOADED `/clear`
 * boundary: the greatest `seq`, across every lane of the Pod, of an event
 * `conversationBoundaryOf` reads as `CONVERSATION_CLEARED_SUBTYPE`. Each lane
 * keeps only its events at or after that `seq`, so the boundary event is the
 * Matriarch lane's first element and a lane whose events all precede it is
 * empty. A `/clear` arriving live drops the earlier events from the front, and
 * backfill never pages below the latest boundary. A `/compact` boundary hides
 * nothing. The cut is DERIVED on read and never stored, and with no `/clear`
 * loaded `events` is the stored transcript unchanged.
 */
export interface TranscriptView {
  laneId: LaneId;
  events: NormalizedEvent[];
  phase: LoadPhase;
  error: IpcError | null;
  /** Highest `seq` present in `events`; 0 when empty. */
  highWaterSeq: Seq;
}

/**
 * Backfill from `events.read` (`src/shared/contracts/ipc.ts`): paged BACKWARD
 * from the newest event, every request carrying `fromNewest: true` and
 * `fromLatestClear: true`. The first page is the newest one above the Pod's
 * latest `/clear` boundary; each later page is the one just below `cursorSeq`,
 * asked for as `beforeSeq`. `hasMore` on the response says whether older rows
 * remain above the boundary, and `limit` is clamped to 5000 BY MAIN. The
 * renderer may request any limit; it must read `hasMore` rather than inferring
 * exhaustion from a short page.
 *
 * Paging is backward-only and per Pod: one cursor fills every lane's
 * transcript, because `events.read` without `laneId` returns the Pod's whole
 * stream, each page ascending by `seq`.
 */
export interface BackfillState {
  phase: LoadPhase;
  error: IpcError | null;
  /**
   * `beforeSeq` for the next page: the lowest seq any page has returned for
   * this Pod. `null` until a page returns an event, and the next read then
   * names no `beforeSeq`. A live push never moves it, and a failed read
   * leaves it unchanged.
   */
  cursorSeq: Seq | null;
  /** Straight from the last `ReadEventsResponse`. False before the first read. */
  hasMore: boolean;
  /** Page size the renderer asks for. Main clamps above 5000 regardless. */
  pageSize: number;
}

// ---------------------------------------------------------------------------
// Permission cards (spec 5.4)
// ---------------------------------------------------------------------------

/**
 * One unanswered permission request, rendered INLINE IN THE LANE THAT ASKED —
 * never as a modal. `PermissionRequestedPush` carries `laneId`, so no join and
 * no contract change is needed to place it.
 */
export interface PermissionCardVm {
  podId: PodId;
  /** The lane that raised it. The card renders in THIS lane's transcript. */
  laneId: LaneId;
  requestId: string;
  toolName: string;
  /** Verbatim tool input. Display only; the renderer never interprets it. */
  input: unknown;
  /** When the push arrived, for ordering and for an "asked Ns ago" affordance. */
  receivedAt: Timestamp;
  /**
   * True while a `permissions.respond` call for this requestId is in flight.
   * The card must disable its buttons while true, so a double-click cannot
   * send two decisions for one request.
   */
  submitting: boolean;
  /**
   * Set when a `respond` call came back `{ ok: false }`. The card stays on
   * screen and shows this; it does NOT disappear, because the request is still
   * unanswered.
   */
  error: IpcError | null;
}

/**
 * REMOVAL RULE, which is the whole reason this is spelled out: a card is
 * removed from `pendingPermissions` when — and only when — a
 * `permissionResolved` push arrives for its `requestId`. That includes
 * outcome `'aborted'`, which means the turn was interrupted before the user
 * answered (frozen `ipc.ts`): the card must CLEAR ITSELF, silently, with no
 * error state. A card must not be removed optimistically on click, because a
 * failed `respond` leaves the request genuinely pending.
 *
 * IDEMPOTENCY: a `permissionResolved` for an unknown or already-removed
 * `requestId` is a no-op, not an error. Pushes may be replayed.
 */
export type PermissionOutcome = 'allow' | 'allow_always' | 'deny' | 'aborted';

// ---------------------------------------------------------------------------
// Composer (spec 5.2, 5.3)
// ---------------------------------------------------------------------------

/**
 * THE COMPOSER IS BOUND TO THE POD, NOT THE LANE. Calf lanes are read-only,
 * because Orcastrate cannot address a Calf directly — only the Matriarch can
 * (spec 5.2). There is exactly one `ComposerState` per Pod, and selecting a
 * different lane does not change its text.
 */
export interface ComposerState {
  podId: PodId;
  text: string;
  /**
   * A `pods.send` issued by `sendComposer` is in flight. `sendComposer` issues
   * no `pods.open`, so an open is never what this flag reports. The send
   * button is disabled while true.
   */
  sending: boolean;
  /**
   * The last send failure, the two local refusals of `sendComposer` (empty
   * text, and a closed Pod) included. Cleared on the next edit or send. A
   * failed Start or Resume is NOT recorded here: `usePodStart` raises it as a
   * notification.
   */
  error: IpcError | null;
  /**
   * True when the composer cannot accept a message, so it is disabled with an
   * explanation rather than silently swallowing it. Exactly
   * `disabledReason !== null`.
   */
  disabled: boolean;
  /**
   * Why the composer is disabled, for its own inline text. Derived from the
   * Pod row's status:
   *
   *   status 'beached'                         -> 'beached'
   *   status 'closed'                          -> 'closed'
   *   open status with a pending permission    -> 'awaiting-permission'
   *   anything else                            -> null
   *
   * "Open" is `isPodOpen` ('idle', 'running', 'waiting'). A Pod the list does
   * not hold is derived as status 'closed', so it reads 'closed'. A closed
   * Pod is started or resumed only by its Start or Resume control
   * (`ComposerProps.onStart`), never by a message.
   */
  disabledReason: 'beached' | 'closed' | 'awaiting-permission' | null;
  /**
   * Non-null exactly when `disabledReason === 'closed'`, and null for every
   * other value:
   *   - 'start'  when the Pod row's `ccSessionId` is `null`, and for a Pod the
   *              list does not hold;
   *   - 'resume' when the Pod row's `ccSessionId` is a string.
   *
   * Computed in `deriveComposer` from the Pod row on every derivation. It is
   * never stored: `PodRuntimeState` has no field for it.
   */
  startVerb: PodStartVerb | null;
}

/** The verb a closed Pod's Start or Resume control shows. */
export type PodStartVerb = 'start' | 'resume';

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/**
 * Every method resolves and NEVER rejects (see the header). Every one that
 * mutates is safe to call twice; the state layer, not the component, is
 * responsible for suppressing a redundant in-flight duplicate.
 */
export interface WorkspaceActions {
  // --- Pods ---------------------------------------------------------------

  /** Refetch `pods.list`. Leaves the existing list visible while loading. */
  refreshPods(): Promise<ActionResult<Pod[]>>;

  /**
   * Creates the Pod ROW. IT DOES NOT OPEN THE PROCESS: `pods.open` is the one
   * channel that starts a CLI, and a create that also opened made "the row
   * exists" and "a process is running" a single indivisible outcome no caller
   * could ask for separately — and reported a spawn failure as a failed
   * create, for a Pod that had in fact been created.
   *
   * `cwd` MUST have come from `pickDirectory()`; a renderer-composed path is a
   * contract violation. Main validates it regardless and answers `CWD_MISSING`.
   */
  createPod(req: CreatePodRequest): Promise<ActionResult<Pod>>;

  /**
   * Title, permission mode, env overrides, and `tabOrder`. Drag-to-reorder in
   * the Pod bar goes through here — see `reorderPods` for the multi-tab case.
   */
  updatePod(req: UpdatePodRequest): Promise<ActionResult<Pod>>;

  /**
   * Commits a drag: `orderedPodIds` is the FULL list in its new visual order.
   * The state layer assigns dense `tabOrder` values 0..n-1 and issues the
   * `pods.update` calls. On any failure it refetches and returns the error, so
   * the bar never keeps an order the main process rejected.
   */
  reorderPods(orderedPodIds: PodId[]): Promise<ActionResult<void>>;

  /**
   * AMENDMENT (`contracts/pod-deletion.ts` section 4). Deletes the Pod row and
   * its transcript history, permanently, and — when `req.deleteSession` is
   * true — also moves this Pod's Claude Code session file to the OS recycle
   * bin.
   *
   * Still resolves and never rejects. Still safe to call twice: the second
   * call answers `NOT_FOUND`, which the dialog reports as the Pod already
   * being gone rather than as a failure.
   *
   * ON SUCCESS the state layer removes the Pod's row, its runtime, and clears
   * `activePodId` if it named this Pod. It does this whenever `podDeleted` is
   * true, INDEPENDENTLY of `session`: a Pod whose session file could not be
   * binned is still a deleted Pod, and `session: 'failed'` is a value the
   * dialog reports, not a failed deletion.
   */
  deletePod(req: DeletePodRequest): Promise<PodDeletionActionResult>;

  /**
   * Starts or resumes the CLI process: issues `pods.open(podId)` once per call.
   * The composer's Start or Resume control is the one path that opens a Pod.
   *   - failure -> resolves `{ ok: false, error }` with the bridge's `IpcError`
   *     object itself; nothing is applied to the Pod list.
   *   - success, and `deletePod` has not removed `podId` -> the resolved Pod is
   *     applied to the Pod list; resolves `{ ok: true, value }`.
   *   - success, and `deletePod` removed `podId` while the open was in flight
   *     (the tombstone is read after the open resolves) -> the resolved Pod is
   *     NOT applied, so the deleted Pod's row does not come back; resolves
   *     `{ ok: true, value }` unchanged.
   * It does not touch `composerError`, `composerText` or `composerSending`.
   */
  openPod(podId: PodId): Promise<ActionResult<Pod>>;

  /** Stops the process; the row and transcript survive. */
  closePod(podId: PodId): Promise<ActionResult<void>>;

  /** Re-resume after Beached (spec 8). */
  reconnectPod(podId: PodId): Promise<ActionResult<Pod>>;

  /**
   * Switches the active Pod. Clears that Pod's `unreadEventCount` and, on
   * first activation, triggers the backfill. Idempotent.
   */
  setActivePod(podId: PodId | null): void;

  // --- Composer / turn control -------------------------------------------

  /** Local edit. Clears `ComposerState.error`. */
  setComposerText(podId: PodId, text: string): void;

  /**
   * Sends `ComposerState.text` to the Pod and clears it on success. Resolves
   * on ENQUEUE, not on turn completion (frozen `ipc.ts`). Checks, in this
   * order, each resolving at the first that holds:
   *   1. no bridge -> the `INTERNAL` no-bridge result;
   *   2. empty or whitespace-only text -> a local `INVALID_ARGUMENT`
   *      (`'Type a message before sending.'`), recorded in the Pod's
   *      `composerError`; no IPC;
   *   3. the Pod's status in the Pod list is `'closed'` as the call starts ->
   *      a local `NOT_RUNNING`
   *      (`'Start or resume this Pod before sending a message.'`): no IPC of
   *      any kind (no `pods.send`, no `pods.open`, no `pods.reconnect`); the
   *      error is recorded in the Pod's `composerError` and is the same object
   *      the call resolves; `composerText` is kept unchanged; `composerSending`
   *      is not set; resolves `{ ok: false, error }`;
   *   4. a send already in flight for the Pod -> resolves that send's promise;
   *   5. otherwise `pods.send(podId, text)`: `sending` true while in flight,
   *      text cleared on success, kept on failure, `error` the send's
   *      `IpcError`.
   *
   * No status issues `pods.open` or `pods.reconnect`: a closed Pod is started
   * only by `openPod`. A Pod the Pod list does not hold is not refused at
   * step 3 and goes on to step 4 or 5.
   *
   * The text is sent verbatim whatever it says: `sendComposer` does not know
   * `/exit`. Routing `/exit` to the stop path is the composer connector's job.
   */
  sendComposer(podId: PodId): Promise<ActionResult<void>>;

  /**
   * `Esc` interrupts the ACTIVE Pod's current turn (spec 5.4). Interrupting an
   * idle Pod is a resolving no-op, not an error. Any permission request
   * outstanding when the turn is interrupted resolves with outcome `'aborted'`
   * and its card clears itself.
   */
  interruptPod(podId: PodId): Promise<ActionResult<void>>;

  // --- Calf control -------------------------------------------------------

  /**
   * Stops one running Calf: issues `pods.stopCalf(podId, laneId)` once per
   * call. Failure resolves `{ ok: false, error }` with the bridge's `IpcError`
   * object itself; success resolves `{ ok: true, value: undefined }`. The
   * lane's new status arrives by push; nothing is patched optimistically.
   */
  stopCalf(podId: PodId, laneId: LaneId): Promise<ActionResult<void>>;

  /**
   * Asks the Matriarch to relay `text` to one running Calf: issues
   * `pods.sendToCalf(podId, laneId, text)` once per call, with `text`
   * VERBATIM (not trimmed; main validates it). Failure resolves the bridge's
   * `{ ok: false, error }` unchanged. It does not read or write the Pod's
   * composer: `composerText`, `composerError` and `composerSending` are left
   * as they were.
   */
  sendToCalf(podId: PodId, laneId: LaneId, text: string): Promise<ActionResult<void>>;

  // --- Lanes --------------------------------------------------------------

  /**
   * THE SINGLE LANE-SELECTION VERB. REPLACES the deleted `selectLane`,
   * `pinLane` and `unpinLane`. Puts `laneId` on screen and zeroes its
   * `unreadEventCount`.
   *
   * RESOLUTION ORDER, and a consumer may rely on all four branches:
   *
   *  1. `laneId` names no lane in `lanes.value` -> NO-OP. Legitimate in
   *     'inline' routing mode and for a dispatch whose lane was dropped by a
   *     snapshot. The same tolerance `selectLane` had.
   *  2. `laneId === primaryLaneId` -> the primary pane is already showing it.
   *     Clears its unread count and nothing else. NEVER opens a follower.
   *  3. `laneId` is already in `followerLaneIds` -> FOCUS, DO NOT DUPLICATE.
   *     `focusedFollowerIndex` moves to that lane's index; the array is
   *     unchanged, its length included. This is the uniqueness invariant doing
   *     its job, and it is the branch a push-based implementation gets wrong.
   *  4. Otherwise -> REPLACE THE FOCUSED FOLLOWER. When `followerLaneIds` is
   *     empty, one is opened and `focusedFollowerIndex` becomes 0. When a
   *     follower exists, the lane at `focusedFollowerIndex` is replaced IN
   *     PLACE — the array's length does not change and no lane is appended,
   *     because the cap is `MAX_FOLLOWER_PANES`.
   *
   * WHAT THIS DELIBERATELY CANNOT DO: move a lane into the primary pane.
   */
  showLane(podId: PodId, laneId: LaneId): void;

  /**
   * Closes ONE follower pane and removes its lane from `followerLaneIds`.
   *
   * `laneId` names which pane. A `laneId` that is not currently a follower is
   * a NO-OP, not an error — a double-click on an unpin control must not throw
   * and must not close a different pane. After the removal
   * `focusedFollowerIndex` becomes `null` when the array is empty, and
   * otherwise clamps into range.
   */
  hideLane(podId: PodId, laneId: LaneId): void;

  /**
   * UNCHANGED SIGNATURE, REDEFINED BEHAVIOUR. The inline dispatch card's jump
   * target DELEGATES TO `showLane` — so a jump opens or steers the follower
   * pane rather than replacing the Matriarch's transcript, which is the
   * behaviour the pane model exists to remove. Still a no-op when `laneId`
   * names no known lane, which happens legitimately in 'inline' routing mode
   * and for a dispatch whose lane has been deleted with its Pod.
   */
  jumpToLane(podId: PodId, laneId: LaneId): void;

  /**
   * Re-reads `lanes.list(podId)` for that Pod, in any lane phase.
   *
   * - Synchronously, before the call is issued, the Pod's `lanesPhase` becomes
   *   `'loading'` and its `lanesError` becomes `null` — the same writes the
   *   activation load makes.
   * - `{ ok: false }`: `lanesPhase` `'error'`, `lanesError` that very
   *   `IpcError` object; resolves `{ ok: false, error }` with the same object.
   *   The Pod's existing `lanes` are left as they were.
   * - `{ ok: true }`: `lanes` become the answer, `lanesPhase` `'ready'`,
   *   `lanesError` `null`, and the lane selection is repaired exactly as the
   *   activation load repairs it; resolves `{ ok: true, value: undefined }`.
   * - COALESCES: a call while a `lanes.list` for the same Pod is in flight —
   *   the one `setActivePod` starts included — issues no second call and
   *   resolves that load's outcome.
   * - Does not activate the Pod, does not change `activePodId`, and does not
   *   read the backfill.
   */
  retryLanes(podId: PodId): Promise<ActionResult<void>>;

  // --- Events -------------------------------------------------------------

  /**
   * Fetches the next backfill page for the Pod. The no-op is keyed on
   * `backfill.phase === 'ready' && !backfill.hasMore` ONLY: a page that came
   * back is the only proof of exhaustion. After a failed read the phase is
   * `'error'` and `cursorSeq` is unchanged, so a call re-reads the very page
   * that failed — this is the backfill's retry. While a page is in flight a
   * call coalesces into it. The phase becomes `'loading'` with `error` `null`
   * before the call; a failure sets `'error'` with that very `IpcError`; a
   * success sets `'ready'`.
   *
   * Pages BACKWARD. Every `events.read` it issues carries
   * `fromLatestClear: true` and `fromNewest: true`, and none carries
   * `afterSeq`. The first, made by `setActivePod`, is the activation read: it
   * names no `beforeSeq` and so reads the newest page above the Pod's latest
   * `/clear` boundary. Each later read carries `beforeSeq` equal to
   * `cursorSeq`, the lowest seq any page has returned, and reads the page just
   * below it; paging ends at the boundary, where main answers
   * `hasMore: false`.
   */
  loadMoreEvents(podId: PodId): Promise<ActionResult<void>>;

  // --- Routing mode -------------------------------------------------------

  /**
   * Re-reads `app.routingMode()` when the mode is still unresolved.
   *
   * - `routingMode` already non-null: NO-OP. No IPC call, no state change;
   *   resolves `{ ok: true, value: undefined }`. The mode, once read, is
   *   constant for the app's lifetime.
   * - COALESCES with a routing-mode read already in flight (the startup read
   *   included): no second call; resolves that read's outcome.
   * - Otherwise, synchronously before the call is issued, `routingModeError`
   *   becomes `null`, so it is `null` for as long as the read is in flight.
   * - `{ ok: false }`: `routingModeError` becomes that very `IpcError` object
   *   — and because it passed through `null` while in flight, a subscriber
   *   sees it change even when the bridge answers the same object twice — and
   *   `routingMode` stays `null`; resolves `{ ok: false, error }` with the same
   *   object.
   * - `{ ok: true }`: `routingMode` becomes the answer and `routingModeError`
   *   is `null`; resolves `{ ok: true, value: undefined }`.
   */
  retryRoutingMode(): Promise<ActionResult<void>>;

  // --- Permissions --------------------------------------------------------

  /**
   * Answers one permission request. `reason` is REQUIRED when
   * `decision === 'deny'`; omitting it answers `INVALID_ARGUMENT` from main.
   * The state layer additionally rejects an empty or whitespace-only reason
   * LOCALLY as `INVALID_ARGUMENT`, so the user sees the message next to the
   * field instead of after a round trip.
   *
   * The card is NOT removed here. It is removed by the `permissionResolved`
   * push. See the removal rule above.
   */
  respondToPermission(req: PermissionRespondRequest): Promise<ActionResult<void>>;

  // --- Dialogs ------------------------------------------------------------

  /**
   * The ONLY way the renderer obtains a directory path. Cancellation resolves
   * `{ ok: true, value: { path: null } }` — cancelling is not an error, and a
   * consumer that treats a null path as a failure shows a spurious message.
   */
  pickDirectory(): Promise<ActionResult<{ path: string | null }>>;
}

// ---------------------------------------------------------------------------
// Focused hooks
// ---------------------------------------------------------------------------

/** The Pod bar's whole data dependency. */
export declare function usePods(): PodListView;

/** Undefined when no Pod is active. */
export declare function usePodSession(): PodSessionView | undefined;

/** Lane rail rows for the active Pod, in the guaranteed order. */
export declare function useLaneRail(): Loadable<LaneRowVm[]>;

/**
 * One lane's transcript. Returns an empty, `phase: 'idle'` view for a lane
 * that has no events yet, rather than undefined — so the transcript pane never
 * branches on existence.
 */
export declare function useTranscript(laneId: LaneId | null): TranscriptView;

/** The active Pod's composer. Undefined when no Pod is active. */
export declare function useComposer(): ComposerState | undefined;

/**
 * The unanswered permission cards FOR ONE LANE, oldest first. The transcript
 * renders these inline in that lane. Returns `[]` for any other lane.
 */
export declare function usePermissionCards(laneId: LaneId | null): PermissionCardVm[];

/**
 * The ACTIVE Pod's latest slash-command list, exactly as it was delivered:
 * same order, same entries, no filtering or reordering in the renderer.
 *
 * - A Pod's list comes from two sources: its `push:podCommands` pushes, and
 *   the ONE `pods.commands` pull the store's `start()` issues for every Pod
 *   its first successful `pods.list` returns. That pull is what fills the
 *   list on a fresh renderer (reload, HMR, relaunch) whose Pod had already
 *   reported one before this renderer subscribed.
 * - PUSH WINS: a push for a Pod that lands while that Pod's pull is in flight
 *   drops the pull's answer. A push that landed before the pull was sent, or
 *   a push for another Pod, does not.
 * - A failed pull is silent: no notification, no error, and the list stays
 *   as it was until a push arrives.
 * - No active Pod, or nothing delivered yet for the active Pod: an empty
 *   array.
 * - Per Pod: a push for Pod B never changes what the hook returns while Pod A
 *   is active. Making B active returns B's latest list at once, with no IPC
 *   call.
 * - A push, or an undropped pull answer, REPLACES that Pod's list wholesale.
 *   An empty one empties it.
 * - Referentially stable: between two renders with no new delivery for the
 *   active Pod and no change of active Pod, it returns the same array object.
 * - Never throws, and the hook itself issues no IPC call: the pull belongs to
 *   the store's startup lifecycle, not to a render.
 *
 * The store subscribes to `on.podCommands` in `start()` together with the
 * other push channels, before any read is sent, and calls the returned
 * unsubscribe exactly once in `stop()`. A push for a Pod the store holds no
 * record for creates that Pod's runtime record, as the other per-Pod pushes
 * do.
 */
export declare function useSlashCommands(): readonly SlashCommandInfo[];

/**
 * Main's cached answer to "does the model support auto mode", as the renderer
 * last received it.
 *
 * - `true`: the most recent Pod that produced a defined answer said its model
 *   supports auto mode.
 * - `false`: that Pod said its model does not.
 * - `null`: the renderer has received no push since its workspace store
 *   started. Main pushes only when its cached value changes, so after a
 *   renderer reload this holds until main's cached value next changes.
 *
 * Main derives a Pod's answer from that Pod's `Query.supportedModels()` list
 * and the `model` of its latest `system`/`init`: the matching entries are the
 * object entries whose `value` or `resolvedModel` strictly equals that model;
 * the answer is `true` if any matching entry has `supportsAutoMode === true`,
 * else `false` if any has `supportsAutoMode === false`, else undefined. A Pod
 * with no defined answer leaves the cached value as it was, and a cached
 * value outlives the Pod that produced it.
 */
export type AutoModeSupport = boolean | null;

/**
 * The latest `push:autoModeSupport` value; `null` before the first push. Must
 * be called under `WorkspaceProvider`, like every other hook here, and throws
 * the same error they throw outside it. Never fetches: reading the hook issues
 * no IPC call.
 *
 * App-level, not per Pod, and adds no field to `WorkspaceStore`. The store
 * subscribes to `on.autoModeSupport` in `start()` together with the other
 * push channels and calls the returned unsubscribe exactly once in `stop()`.
 */
export declare function useAutoModeSupport(): AutoModeSupport;

/** Actions are referentially stable for the provider's lifetime. */
export declare function useWorkspaceActions(): WorkspaceActions;
