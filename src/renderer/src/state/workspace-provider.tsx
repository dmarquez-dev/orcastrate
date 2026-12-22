/**
 * `WorkspaceProvider` and the focused hooks — the whole access path the
 * frozen `renderer-state.ts` declares. Consumers import from here (or from the
 * `state/` barrel) and never from `store.ts`.
 *
 * WHAT LIVES WHERE:
 *   - `store.ts` holds RAW state and owns every IPC call.
 *   - this file DERIVES the view models on each render — ordering, unread
 *     clamping, `elapsedMs`, `highWaterSeq`, `opened`, `disabled`. None of
 *     them is stored, so none of them can go stale.
 *
 * SUBSCRIPTION GUARANTEE: the provider subscribes to every push channel
 * `EVENT_CHANNELS` declares exactly once on mount and calls every returned `Unsubscribe` on unmount. No
 * consumer subscribes.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type {
  Lane,
  LaneId,
  NormalizedEvent,
  Pod,
  PodId,
  PodStatus,
  Seq,
} from '@shared/contracts/events';
import type { OrcastrateApi, SlashCommandInfo } from '@shared/contracts/ipc';
import type { RoutingMode } from '@shared/contracts/lane-router';
import { CONVERSATION_CLEARED_SUBTYPE } from '@shared/conversation-boundary';

import type {
  AutoModeSupport,
  ComposerState,
  Loadable,
  LaneRowVm,
  PermissionCardVm,
  PodListView,
  PodSessionView,
  PodTabVm,
  TranscriptView,
  WorkspaceActions,
  WorkspaceProviderProps,
  WorkspaceStore,
} from '../contracts/renderer-state';
import { conversationBoundaryOf } from '../transcript/transcript-filter';

import { isLaneWorking } from './lane-working';
import { highWaterSeq } from './merge';
import { PanelProvider } from './panel-provider';
import { orderLanes, orderPods } from './ordering';
import {
  NO_SLASH_COMMANDS,
  WorkspaceStateStore,
  type PodRuntimeState,
  type WorkspaceState,
} from './store';

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const WorkspaceContext = createContext<WorkspaceStore | null>(null);

/**
 * The active Pod's slash-command list, on a context of its own because
 * `WorkspaceStore` does not carry it. Its value is the very array the store
 * holds for the active Pod, so it changes identity only when a delivery for
 * the active Pod lands (a push, or the store's one startup pull when no push
 * beat it) or the active Pod changes.
 */
const SlashCommandsContext = createContext<readonly SlashCommandInfo[]>(NO_SLASH_COMMANDS);

/**
 * The renderer's pushed copy of main's cached auto-mode answer, on a context
 * of its own because `WorkspaceStore` does not carry it. Its value is the
 * store's raw `autoModeSupport`, so it changes only when a push changes it,
 * and it is `null` until the first push.
 */
const AutoModeSupportContext = createContext<AutoModeSupport>(null);

/** How often a RUNNING lane's `elapsedMs` is recomputed. */
const ELAPSED_TICK_MS = 1000;

const EMPTY_CARDS: PermissionCardVm[] = [];

/**
 * The api the provider will use: the test seam when supplied, otherwise the
 * preload bridge. `null` when neither exists — the contract requires the
 * provider to render its children with every `Loadable` in phase `'error'`
 * rather than throw, because a throw during init blanks the window with no
 * diagnosis.
 *
 * This expression is the ONLY reference to `window.orcastrate` in
 * `src/renderer/**`.
 */
function resolveApi(supplied: OrcastrateApi | undefined): OrcastrateApi | null {
  if (supplied !== undefined) return supplied;
  if (typeof window === 'undefined') return null;
  // Typed as always present by the frozen global augmentation, but genuinely
  // absent when the preload script did not run.
  const bridge = window.orcastrate as OrcastrateApi | undefined;
  return bridge ?? null;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function WorkspaceProvider({ children, api }: WorkspaceProviderProps): ReactNode {
  // Resolved ONCE, here, and handed to both stores. `PanelProvider` never
  // reaches for the bridge itself, which is what keeps the whole state layer
  // down to a single reference to it.
  const resolved = useMemo(() => resolveApi(api), [api]);

  // One store per api identity. Constructing it never touches IPC; `start()`
  // below is the explicit lifecycle that does.
  const store = useMemo(() => new WorkspaceStateStore(resolved), [resolved]);

  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);

  useEffect(() => {
    store.start();
    return () => {
      store.stop();
    };
  }, [store]);

  const activeRuntime = state.activePodId === null ? undefined : state.runtimes[state.activePodId];
  const hasRunningLane =
    activeRuntime !== undefined && activeRuntime.lanes.some((lane) => lane.status === 'running');
  // The timer is owned here, once, rather than by each row: a finished lane's
  // elapsed time is frozen and stops re-rendering.
  const nowMs = useElapsedClock(hasRunningLane);
  // Read straight off the raw record: a Pod with no push holds the shared
  // empty array, and so does "no Pod active".
  const slashCommands = activeRuntime?.slashCommands ?? NO_SLASH_COMMANDS;

  const value = useMemo<WorkspaceStore>(
    () => ({
      pods: derivePodList(state),
      activePodId: state.activePodId,
      session: deriveSession(state, nowMs),
      routingMode: state.routingMode,
      routingModeError: state.routingModeError,
      actions: store.actions,
    }),
    [state, nowMs, store],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      <SlashCommandsContext.Provider value={slashCommands}>
        <AutoModeSupportContext.Provider value={state.autoModeSupport}>
          <PanelProvider api={resolved}>{children}</PanelProvider>
        </AutoModeSupportContext.Provider>
      </SlashCommandsContext.Provider>
    </WorkspaceContext.Provider>
  );
}

/**
 * `Date.now()` on a one-second cadence, and only while something is actually
 * running. When nothing runs the value is frozen and no interval exists, so an
 * idle workspace re-renders zero times a second.
 */
function useElapsedClock(running: boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    setNowMs(Date.now());
    const handle = setInterval(() => setNowMs(Date.now()), ELAPSED_TICK_MS);
    return () => {
      clearInterval(handle);
    };
  }, [running]);

  return nowMs;
}

// ---------------------------------------------------------------------------
// Derivation
// ---------------------------------------------------------------------------

/**
 * THE ONE DERIVATION OF OPENNESS, and the only place in the renderer that
 * decides it.
 *
 * Openness is a fact about main's session registry, and `status` is the only
 * field that reports it. Positive form on purpose: a status this build does
 * not recognise reads as not-open, which shows a redundant run control rather
 * than enabling a composer over a dead process. Offering to type into a Pod
 * that may not be running is the worse error.
 */
export const isPodOpen = (status: PodStatus): boolean =>
  status === 'idle' || status === 'running' || status === 'waiting';

function derivePodList(state: WorkspaceState): PodListView {
  const value = orderPods(state.pods).map<PodTabVm>((pod) => {
    const runtime = state.runtimes[pod.id];
    const pending = runtime?.pendingPermissions.length ?? 0;
    const active = pod.id === state.activePodId;
    return {
      pod,
      active,
      // Derived from the Pod row, never from `runtime`. The old
      // `runtime?.opened ?? false` also manufactured "not open" for a merely
      // MISSING runtime record — a different fact wearing the same answer.
      opened: isPodOpen(pod.status),
      status: pod.status,
      // True for a BACKGROUNDED Pod too: that is the whole point of the badge.
      awaitingPermission: pending > 0,
      pendingPermissionCount: pending,
      // Zero for the active Pod at all times.
      unreadEventCount: active ? 0 : (runtime?.unreadEventCount ?? 0),
    };
  });

  return { phase: state.podsPhase, value, error: state.podsError };
}

function deriveSession(state: WorkspaceState, nowMs: number): PodSessionView | undefined {
  const podId = state.activePodId;
  if (podId === null) return undefined;
  const runtime = state.runtimes[podId];
  if (runtime === undefined) return undefined;
  const pod = state.pods.find((candidate) => candidate.id === podId);

  return {
    podId,
    lanes: deriveLaneRail(runtime, nowMs, pod?.status ?? 'closed'),
    primaryLaneId: runtime.primaryLaneId,
    followerLaneIds: runtime.followerLaneIds,
    focusedFollowerIndex: runtime.focusedFollowerIndex,
    transcripts: deriveTranscripts(runtime),
    backfill: runtime.backfill,
    pendingPermissions: runtime.pendingPermissions,
    // A Pod the state layer cannot find is not open, so the fallback is
    // `'closed'` rather than `'idle'`.
    composer: deriveComposer(podId, runtime, pod),
  };
}

/**
 * THE RAIL ROW NO LONGER CARRIES THE PIN-GATING FIELD, and this function no
 * longer needs `routingMode` (`contracts/lane-pin-removal.ts` sections 1 and
 * 2). The pin control is deleted, and the two rules that field encoded now
 * live where they cannot be forgotten by a consumer:
 *   - the Matriarch is structurally undisplaceable — already `showLane`
 *     branch 2, which clears unread and opens no follower;
 *   - 'inline' routing mode opens no follower at all — now `showLane` step 0.
 * Both are properties of the ACTION surface, so `jumpToLane` inherits them by
 * delegating, which a view-model field could never have given it.
 *
 * THE MATRIARCH ROW REPORTS THE POD'S STATUS, and this is the one place that
 * decides it (`contracts/lane-row-pod-status.ts` section 2). `PodStatus` and
 * `LaneStatus` both spell `running`, but the first is an ACTIVITY flag and the
 * second a LIFETIME flag the database enforces — and the Matriarch's lane is
 * open for the Pod's whole life, so `status` alone can never rest. `podStatus`
 * is the second field that breaks the collision; `status` keeps its exact type
 * and meaning. `null` is not "unknown": it means THIS ROW REPORTS ITS LANE
 * STATUS, which is every row's behaviour today, preserved.
 *
 * @param podStatus The active Pod's status, `'closed'` when the state layer
 *   holds no row for it — the same fallback `deriveComposer` takes, because a
 *   Pod that cannot be found is not open.
 */
function deriveLaneRail(
  runtime: PodRuntimeState,
  nowMs: number,
  podStatus: PodStatus,
): Loadable<LaneRowVm[]> {
  const followers = runtime.followerLaneIds;
  const focusedIndex = runtime.focusedFollowerIndex;
  const focusedLaneId =
    focusedIndex === null ? null : (followers[focusedIndex] ?? null);

  const value = orderLanes(runtime.lanes).map<LaneRowVm>((lane) => {
    const isMatriarch = lane.kind === 'matriarch';
    const inPrimaryPane = lane.id === runtime.primaryLaneId;
    const inFollowerPane = followers.includes(lane.id);
    const row: Omit<LaneRowVm, 'working'> = {
      lane,
      isMatriarch,
      inPrimaryPane,
      inFollowerPane,
      focusedFollower: focusedLaneId !== null && lane.id === focusedLaneId,
      agentType: lane.subagentType ?? 'matriarch',
      description: isMatriarch ? null : lane.description,
      status: lane.status,
      // `endedAt === null` rather than `status === 'running'`: the schema
      // `CHECK ((status = 'running') = (ended_at IS NULL))`
      // (`main/store/schema.ts:355`) makes them the same predicate, and
      // `endedAt` is the one that says WHY.
      podStatus: isMatriarch && lane.endedAt === null ? podStatus : null,
      elapsedMs: elapsedMsOf(lane, nowMs),
      // Zero for any lane that is ON SCREEN, in either pane, at all times.
      unreadEventCount:
        inPrimaryPane || inFollowerPane ? 0 : (runtime.laneUnread[lane.id] ?? 0),
      awaitingPermission: runtime.pendingPermissions.some((card) => card.laneId === lane.id),
    };
    // THE ONE PRODUCTION SITE that decides whether a lane is working (test
    // fixtures call `isLaneWorking` too), from this row's own
    // `isMatriarch`, `status`, `podStatus` and `awaitingPermission`. The rail
    // and the transcript both read the result off this row.
    return { ...row, working: isLaneWorking(row) };
  });

  return { phase: runtime.lanesPhase, value, error: runtime.lanesError };
}

/**
 * How long the lane's CURRENT RUN has lasted: from `lane.resumedAt ??
 * lane.startedAt` (when that run began) to `lane.endedAt`, or to `nowMs` while
 * running. A resumed lane therefore restarts from zero rather than counting the
 * time it spent ended. Derived from the lane it is handed on every call, never
 * stored. An unparsable start or end reads 0.
 */
function elapsedMsOf(lane: Lane, nowMs: number): number {
  const started = Date.parse(lane.resumedAt ?? lane.startedAt);
  if (Number.isNaN(started)) return 0;
  const ended = lane.endedAt === null ? nowMs : Date.parse(lane.endedAt);
  if (Number.isNaN(ended)) return 0;
  return Math.max(0, ended - started);
}

/**
 * One lane's latest `/clear` `seq`, or `null` when it holds none, keyed by the
 * lane's stored `events` array BY IDENTITY. See `latestClearSeqOf`.
 */
const clearSeqByEvents = new WeakMap<readonly NormalizedEvent[], Seq | null>();

/**
 * One lane's cut `events` array and the cut it was filtered at, keyed by the
 * lane's stored `events` array BY IDENTITY. See `deriveTranscripts`.
 */
const cutEventsByEvents = new WeakMap<
  readonly NormalizedEvent[],
  { cut: Seq; events: NormalizedEvent[] }
>();

/**
 * The `seq` of the Pod's latest LOADED `/clear` boundary, across every lane,
 * or `null` when none is loaded. A boundary is whatever
 * `conversationBoundaryOf` reads as `CONVERSATION_CLEARED_SUBTYPE` — the very
 * predicate the transcript row draws its divider through, so the cut and the
 * divider cannot disagree. A `/compact` boundary is not a cut.
 *
 * CACHED PER LANE: each lane's latest `/clear` is read from a module-level
 * `WeakMap` keyed by that lane's stored `events` array, by identity, and
 * `conversationBoundaryOf` runs over a lane's events only when its array is
 * not yet in the cache. So a commit that changes no transcript, and the
 * elapsed clock's tick, scan nothing, and a push rescans only the lanes it
 * landed on. The cache cannot go stale: the store replaces a lane's array
 * whenever that lane's events change and never mutates one in place, so a
 * changed lane is a new key. The cache holds nothing the store does not: each
 * entry is a function of the very array it is keyed by.
 */
function latestClearSeqOf(runtime: PodRuntimeState): Seq | null {
  let latest: Seq | null = null;
  for (const transcript of Object.values(runtime.transcripts)) {
    if (transcript === undefined) continue;
    const laneLatest = latestClearSeqOfLane(transcript.events);
    if (laneLatest !== null && (latest === null || laneLatest > latest)) latest = laneLatest;
  }
  return latest;
}

/** One lane's latest `/clear` `seq`, from the cache or by one scan of `events`. */
function latestClearSeqOfLane(events: readonly NormalizedEvent[]): Seq | null {
  const cached = clearSeqByEvents.get(events);
  if (cached !== undefined) return cached;
  let latest: Seq | null = null;
  for (const event of events) {
    if (conversationBoundaryOf(event.payload) !== CONVERSATION_CLEARED_SUBTYPE) continue;
    if (latest === null || event.seq > latest) latest = event.seq;
  }
  clearSeqByEvents.set(events, latest);
  return latest;
}

/**
 * Each lane's view, CUT AT THE LATEST `/clear`: every lane keeps only its
 * events with `seq` at or after the boundary's, so the boundary is the
 * Matriarch's first row and a lane wholly before it reads empty. Stored
 * nowhere in the state — the store keeps the full transcript, so a `/clear`
 * arriving live by push hides the earlier rows with no write of its own. With
 * no `/clear` loaded, each lane's `events` is the stored array.
 *
 * CACHED PER LANE: a lane's cut array is kept in a module-level `WeakMap`
 * keyed by that lane's stored `events` array, by identity, together with the
 * cut it was filtered at, and is reused — the same array — while both the
 * stored array and the cut are unchanged; otherwise the lane is filtered
 * afresh. The cache cannot go stale: the store replaces a lane's array
 * whenever that lane's events change and never mutates one in place, and a
 * moved cut misses on the cut it records.
 */
function deriveTranscripts(
  runtime: PodRuntimeState,
): Readonly<Record<LaneId, TranscriptView | undefined>> {
  const cut = latestClearSeqOf(runtime);
  const out: Record<LaneId, TranscriptView | undefined> = {};
  for (const [laneId, transcript] of Object.entries(runtime.transcripts)) {
    if (transcript === undefined) continue;
    const events = cut === null ? transcript.events : cutEventsOf(transcript.events, cut);
    out[laneId] = {
      laneId,
      events,
      phase: transcript.phase,
      error: transcript.error,
      highWaterSeq: highWaterSeq(events),
    };
  }
  return out;
}

/** One lane's events at or after `cut`, from the cache or filtered afresh. */
function cutEventsOf(events: readonly NormalizedEvent[], cut: Seq): NormalizedEvent[] {
  const cached = cutEventsByEvents.get(events);
  if (cached !== undefined && cached.cut === cut) return cached.events;
  const kept = events.filter((event) => event.seq >= cut);
  cutEventsByEvents.set(events, { cut, events: kept });
  return kept;
}

/**
 * The composer's verdict, from the Pod row's status. A `'closed'` Pod's
 * composer is DISABLED: it is started or resumed only by its Start or Resume
 * control, never by a message.
 *
 *   status 'beached'                         -> 'beached'
 *   status 'closed'                          -> 'closed'
 *   open status with a pending permission    -> 'awaiting-permission'
 *   anything else                            -> null
 *
 * `startVerb` is non-null exactly for `'closed'`: `'resume'` when the row's
 * `ccSessionId` is a string, `'start'` when it is `null` or when the list
 * holds no row (`pod` undefined, whose status is taken as `'closed'`).
 * Computed here on every derivation and never stored.
 */
function deriveComposer(
  podId: PodId,
  runtime: PodRuntimeState,
  pod: Pod | undefined,
): ComposerState {
  const status: PodStatus = pod?.status ?? 'closed';
  const disabledReason: ComposerState['disabledReason'] =
    status === 'beached'
      ? 'beached'
      : status === 'closed'
        ? 'closed'
        : isPodOpen(status) && runtime.pendingPermissions.length > 0
          ? 'awaiting-permission'
          : null;
  const startVerb: ComposerState['startVerb'] =
    disabledReason !== 'closed'
      ? null
      : typeof pod?.ccSessionId === 'string'
        ? 'resume'
        : 'start';

  return {
    podId,
    text: runtime.composerText,
    sending: runtime.composerSending,
    error: runtime.composerError,
    disabled: disabledReason !== null,
    disabledReason,
    startVerb,
  };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useWorkspace(): WorkspaceStore {
  const value = useContext(WorkspaceContext);
  if (value === null) {
    throw new Error(
      'useWorkspace must be rendered inside <WorkspaceProvider>. See ' +
        'src/renderer/src/state/workspace-provider.tsx.',
    );
  }
  return value;
}

/** The Pod bar's whole data dependency. */
export function usePods(): PodListView {
  return useWorkspace().pods;
}

/** Undefined when no Pod is active. */
export function usePodSession(): PodSessionView | undefined {
  return useWorkspace().session;
}

/** Lane rail rows for the active Pod, in the guaranteed order. */
export function useLaneRail(): Loadable<LaneRowVm[]> {
  const session = usePodSession();
  return useMemo<Loadable<LaneRowVm[]>>(
    () => session?.lanes ?? { phase: 'idle', value: [], error: null },
    [session],
  );
}

/**
 * One lane's transcript. A lane with no events yet gets an empty `'idle'`
 * view rather than `undefined`, so the pane never branches on existence.
 */
export function useTranscript(laneId: LaneId | null): TranscriptView {
  const session = usePodSession();
  const existing = laneId === null ? undefined : session?.transcripts[laneId];
  return useMemo<TranscriptView>(
    () =>
      existing ?? {
        laneId: laneId ?? '',
        events: [],
        phase: 'idle',
        error: null,
        highWaterSeq: 0,
      },
    [existing, laneId],
  );
}

/** The active Pod's composer. Undefined when no Pod is active. */
export function useComposer(): ComposerState | undefined {
  return usePodSession()?.composer;
}

/** The unanswered cards FOR ONE LANE, oldest first. `[]` for any other lane. */
export function usePermissionCards(laneId: LaneId | null): PermissionCardVm[] {
  const session = usePodSession();
  const pending = session?.pendingPermissions;
  return useMemo<PermissionCardVm[]>(() => {
    if (laneId === null || pending === undefined) return EMPTY_CARDS;
    const cards = pending.filter((card) => card.laneId === laneId);
    return cards.length === 0 ? EMPTY_CARDS : cards;
  }, [pending, laneId]);
}

/**
 * The active Pod's latest slash-command list, as delivered: same order, same
 * entries. A Pod's list comes from its pushes and from the one pull the store
 * issues for it at startup; a push that lands while that pull is in flight
 * wins. Empty when no Pod is active or nothing has been delivered for the
 * active Pod. The same array object across renders until a delivery for the
 * active Pod lands or the active Pod changes. The hook itself issues no IPC
 * call — the pull belongs to the store's `start()` — and, like every hook
 * here, must be rendered inside `<WorkspaceProvider>`.
 */
export function useSlashCommands(): readonly SlashCommandInfo[] {
  useWorkspace();
  return useContext(SlashCommandsContext);
}

/**
 * The latest `push:autoModeSupport` value, `null` before the first push. The
 * hook issues no IPC call, and like every hook here must be rendered inside
 * `<WorkspaceProvider>`, throwing the same error outside it.
 */
export function useAutoModeSupport(): AutoModeSupport {
  useWorkspace();
  return useContext(AutoModeSupportContext);
}

/** Referentially stable for the provider's lifetime. */
export function useWorkspaceActions(): WorkspaceActions {
  return useWorkspace().actions;
}
