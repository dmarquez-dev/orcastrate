/**
 * The state layer's behavioural contract, exercised through the store itself
 * rather than through React — the store owns every rule that is not a
 * derivation, and driving it directly keeps these assertions about behaviour
 * instead of about rendering. `workspace-provider.test.tsx` covers the React
 * half.
 *
 * Node environment (the repo default): `./stub-api` is imported DIRECTLY, not
 * through the `test-utils` barrel, because the barrel pulls in React Testing
 * Library and its `afterEach(cleanup)`.
 */

import { describe, expect, it } from 'vitest';

import type { Lane, NormalizedEvent, Pod } from '@shared/contracts/events';
import type {
  IpcError,
  IpcResult,
  ReadEventsRequest,
  ReadEventsResponse,
  SlashCommandInfo,
} from '@shared/contracts/ipc';
import { EVENT_CHANNELS, INVOKE_CHANNELS } from '@shared/contracts/ipc';
import type { RoutingMode } from '@shared/contracts/lane-router';

import type { ActionResult } from '../contracts/renderer-state';
import {
  ipcError,
  makeStubLane,
  makeStubPod,
  makeStubPods,
  stubOrcastrateApi,
  type InvokeChannelKey,
  type StubOrcastrateApi,
} from '../test-utils/stub-api';

import { PanelStateStore } from './panel-store';
import {
  DEFAULT_BACKFILL_PAGE_SIZE,
  newRuntime,
  NO_SLASH_COMMANDS,
  WorkspaceStateStore,
  type PodRuntimeState,
} from './store';

const POD = 'pod-1';
const SPARE_POD = 'pod-spare';

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function makeStore(api: StubOrcastrateApi, pageSize?: number): WorkspaceStateStore {
  return new WorkspaceStateStore(
    api,
    pageSize === undefined
      ? { now: () => '2026-01-01T00:00:00.000Z' }
      : { now: () => '2026-01-01T00:00:00.000Z', pageSize },
  );
}

function ev(seq: number, laneId = 'lane-matriarch'): NormalizedEvent {
  return {
    id: seq,
    podId: POD,
    laneId,
    seq,
    type: 'assistant_text',
    payload: { type: 'assistant_text', text: `#${seq}` },
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function range(from: number, to: number, laneId?: string): NormalizedEvent[] {
  const out: NormalizedEvent[] = [];
  for (let seq = from; seq <= to; seq += 1) out.push(ev(seq, laneId));
  return out;
}

const MATRIARCH = makeStubLane({ id: 'lane-matriarch', podId: POD });
const CALF_A = makeStubLane({
  id: 'lane-a',
  podId: POD,
  kind: 'calf',
  subagentType: 'explorer',
  description: 'look around',
  agentId: 'agent-7',
  startedAt: '2026-01-01T01:00:00.000Z',
});
const CALF_B = makeStubLane({
  id: 'lane-b',
  podId: POD,
  kind: 'calf',
  subagentType: 'writer',
  description: 'write it up',
  startedAt: '2026-01-01T02:00:00.000Z',
});

function withLanes(store: WorkspaceStateStore, api: StubOrcastrateApi, lanes: Lane[]): void {
  api.emit.laneChanged({ podId: POD, lanes });
  void store;
}

function runtimeOf(store: WorkspaceStateStore) {
  const runtime = store.getState().runtimes[POD];
  if (runtime === undefined) throw new Error('expected a runtime for pod-1');
  return runtime;
}

/**
 * Writes a runtime record BEHIND the store's own write path, so a state no
 * action can produce can be handed to `repairSelection`. Going through
 * `patchRuntime` would trip `assertPanePolicy` first, which is the point of
 * that assertion and the reason this bypass exists.
 */
function forceRuntime(
  store: WorkspaceStateStore,
  fn: (runtime: PodRuntimeState) => PodRuntimeState,
): void {
  const state = store.getState();
  const runtime = state.runtimes[POD];
  if (runtime === undefined) throw new Error('expected a runtime for pod-1');
  state.runtimes[POD] = fn(runtime);
}

// ---------------------------------------------------------------------------
// Criterion 3 — no action ever rejects or throws
// ---------------------------------------------------------------------------

/**
 * Every invoke channel, paired with the action that reaches it. `laneList` and
 * `appRoutingMode` are also read by the lifecycle — on activation and at
 * startup, asserted separately below — and are run here through their retry
 * actions, `retryLanes` and `retryRoutingMode`.
 * `podSetPermissionMode` has no renderer action at all and is named in the
 * coverage sweep instead.
 */
interface ChannelCase {
  channel: InvokeChannelKey;
  setUp?: (store: WorkspaceStateStore) => void;
  run: (store: WorkspaceStateStore) => Promise<ActionResult<unknown>>;
  reject: (api: StubOrcastrateApi) => void;
}

const boom = (): Promise<never> => Promise.reject(new Error('preload exploded'));

const ACTION_CASES: ChannelCase[] = [
  {
    channel: 'podList',
    run: (store) => store.actions.refreshPods(),
    reject: (api) => {
      api.pods.list = boom;
    },
  },
  {
    channel: 'podCreate',
    run: (store) =>
      store.actions.createPod({ title: 'T', cwd: '/stub/workspace', permissionMode: 'default' }),
    reject: (api) => {
      api.pods.create = boom;
    },
  },
  {
    channel: 'podUpdate',
    run: (store) => store.actions.updatePod({ podId: POD, title: 'renamed' }),
    reject: (api) => {
      api.pods.update = boom;
    },
  },
  {
    channel: 'podDelete',
    run: (store) => store.actions.deletePod({ podId: POD, deleteSession: false }),
    reject: (api) => {
      api.pods.delete = boom;
    },
  },
  {
    channel: 'podOpen',
    run: (store) => store.actions.openPod(POD),
    reject: (api) => {
      api.pods.open = boom;
    },
  },
  {
    channel: 'podClose',
    run: (store) => store.actions.closePod(POD),
    reject: (api) => {
      api.pods.close = boom;
    },
  },
  {
    channel: 'podSend',
    setUp: (store) => store.actions.setComposerText(POD, 'hello'),
    run: (store) => store.actions.sendComposer(POD),
    reject: (api) => {
      api.pods.send = boom;
    },
  },
  {
    channel: 'podInterrupt',
    run: (store) => store.actions.interruptPod(POD),
    reject: (api) => {
      api.pods.interrupt = boom;
    },
  },
  {
    channel: 'podStopCalf',
    run: (store) => store.actions.stopCalf(POD, 'lane-a'),
    reject: (api) => {
      api.pods.stopCalf = boom;
    },
  },
  {
    channel: 'podSendToCalf',
    run: (store) => store.actions.sendToCalf(POD, 'lane-a', 'rerun it'),
    reject: (api) => {
      api.pods.sendToCalf = boom;
    },
  },
  {
    channel: 'podReconnect',
    run: (store) => store.actions.reconnectPod(POD),
    reject: (api) => {
      api.pods.reconnect = boom;
    },
  },
  {
    channel: 'laneList',
    run: (store) => store.actions.retryLanes(POD),
    reject: (api) => {
      api.lanes.list = boom;
    },
  },
  {
    channel: 'eventsRead',
    run: (store) => store.actions.loadMoreEvents(POD),
    reject: (api) => {
      api.events.read = boom;
    },
  },
  {
    channel: 'appRoutingMode',
    run: (store) => store.actions.retryRoutingMode(),
    reject: (api) => {
      api.app.routingMode = boom;
    },
  },
  {
    channel: 'permissionRespond',
    run: (store) =>
      store.actions.respondToPermission({ podId: POD, requestId: 'r1', decision: 'allow' }),
    reject: (api) => {
      api.permissions.respond = boom;
    },
  },
  {
    channel: 'dialogPickDirectory',
    run: (store) => store.actions.pickDirectory(),
    reject: (api) => {
      api.dialog.pickDirectory = boom;
    },
  },
];

/**
 * The six panel channels reach the bridge through `PanelStateStore`, not
 * through `WorkspaceStateStore`, so they need their own table — and the sweep
 * below unions the two, which is what keeps it a COMPLETENESS check rather
 * than a list somebody has to remember to extend.
 *
 * `setUp` runs against a HEALTHY stub and is awaited before the channel is
 * failed, because `beachcomberPreview` needs a scan and `beachcomberTrash`
 * needs a preview before either can reach the bridge at all.
 */
interface PanelChannelCase {
  channel: InvokeChannelKey;
  setUp?: (store: PanelStateStore) => Promise<unknown>;
  run: (store: PanelStateStore) => Promise<ActionResult<unknown>>;
  reject: (api: StubOrcastrateApi) => void;
}

const SELECTABLE_ID = 'entry-projects-orphan';

const PANEL_ACTION_CASES: PanelChannelCase[] = [
  {
    channel: 'beachcomberScan',
    run: (store) => store.beachcomberActions.rescan(),
    reject: (api) => {
      api.beachcomber.scan = boom;
    },
  },
  {
    channel: 'beachcomberPreview',
    setUp: async (store) => {
      await store.beachcomberActions.rescan();
      store.beachcomberActions.toggle(SELECTABLE_ID);
    },
    run: (store) => store.beachcomberActions.requestPreview(),
    reject: (api) => {
      api.beachcomber.preview = boom;
    },
  },
  {
    channel: 'beachcomberTrash',
    setUp: async (store) => {
      await store.beachcomberActions.rescan();
      store.beachcomberActions.toggle(SELECTABLE_ID);
      await store.beachcomberActions.requestPreview();
    },
    run: (store) => store.beachcomberActions.trashPreviewed(),
    reject: (api) => {
      api.beachcomber.trash = boom;
    },
  },
  {
    channel: 'helmScopes',
    run: (store) => store.refreshScopes(),
    reject: (api) => {
      api.helm.listScopes = boom;
    },
  },
  {
    channel: 'helmLoad',
    run: (store) => store.helmActions.selectScope('user'),
    reject: (api) => {
      api.helm.load = boom;
    },
  },
  {
    channel: 'helmSave',
    setUp: (store) => store.helmActions.selectScope('user'),
    run: (store) => store.helmActions.save(),
    reject: (api) => {
      api.helm.save = boom;
    },
  },
];

describe('error discipline (criterion 3)', () => {
  it('covers every invoke channel between the action table and the lifecycle reads', () => {
    const covered = new Set<InvokeChannelKey>(ACTION_CASES.map((c) => c.channel));
    for (const testCase of PANEL_ACTION_CASES) covered.add(testCase.channel);
    // No renderer action reaches this channel. The store's permission-mode
    // action had no caller (no affordance changes an existing Pod's mode; the
    // dialog's mode picker is create-time only) and was removed, while the
    // channel, preload method and main handler stay. Naming it here keeps the
    // equality below exact instead of letting the channel fall out silently.
    covered.add('podSetPermissionMode');
    // No action reaches this one either: it is the startup lifecycle read,
    // issued once per Pod by `start()`, and it fails silently by design, so it
    // has no result to pass an `IpcError` through. Its own describe block
    // below covers it.
    covered.add('podCommands');
    expect([...covered].sort()).toEqual(
      (Object.keys(INVOKE_CHANNELS) as InvokeChannelKey[]).sort(),
    );
  });

  for (const testCase of PANEL_ACTION_CASES) {
    it(`${testCase.channel}: passes the IpcError through unmodified`, async () => {
      const api = stubOrcastrateApi();
      const store = new PanelStateStore(api);
      await testCase.setUp?.(store);

      const error = ipcError('IO', `${testCase.channel} failed`);
      api.failInvoke(testCase.channel, error);
      const result = await testCase.run(store);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toBe(error);
    });

    it(`${testCase.channel}: a rejecting preload becomes INTERNAL, not an unhandled rejection`, async () => {
      const api = stubOrcastrateApi();
      const store = new PanelStateStore(api);
      await testCase.setUp?.(store);

      testCase.reject(api);
      const result = await testCase.run(store);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('INTERNAL');
      expect(result.error.message).toBe('preload exploded');
    });
  }

  for (const testCase of ACTION_CASES) {
    it(`${testCase.channel}: passes the IpcError through unmodified`, async () => {
      const api = stubOrcastrateApi();
      const error = ipcError('IO', `${testCase.channel} failed`);
      api.failInvoke(testCase.channel, error);
      const store = makeStore(api);
      testCase.setUp?.(store);

      const result = await testCase.run(store);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      // The SAME object, not a copy: the message main wrote is the message the
      // user reads.
      expect(result.error).toBe(error);
    });

    it(`${testCase.channel}: a rejecting preload becomes INTERNAL, not an unhandled rejection`, async () => {
      const api = stubOrcastrateApi();
      testCase.reject(api);
      const store = makeStore(api);
      testCase.setUp?.(store);

      const result = await testCase.run(store);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('INTERNAL');
      expect(result.error.message).toBe('preload exploded');
    });
  }

  it('laneList failure lands in the lane Loadable, not in a rejection', async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('IO', 'lane list failed');
    api.failInvoke('laneList', error);
    const store = makeStore(api);

    store.actions.setActivePod(POD);
    await flush();

    expect(runtimeOf(store).lanesPhase).toBe('error');
    expect(runtimeOf(store).lanesError).toBe(error);
  });

  it('appRoutingMode failure leaves routingMode null and does not throw', async () => {
    const api = stubOrcastrateApi();
    api.failInvoke('appRoutingMode', ipcError('INTERNAL', 'no mode'));
    const store = makeStore(api);

    store.start();
    await flush();

    expect(store.getState().routingMode).toBeNull();
    store.stop();
  });

  it('appRoutingMode failure records the SAME IpcError as routingModeError', async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('INTERNAL', 'no mode');
    api.failInvoke('appRoutingMode', error);
    const store = makeStore(api);

    expect(store.getState().routingModeError).toBeNull();
    store.start();
    await flush();

    expect(store.getState().routingModeError).toBe(error);
    expect(store.getState().routingMode).toBeNull();
    store.stop();
  });

  it('appRoutingMode success leaves routingModeError null', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    store.start();
    await flush();

    expect(store.getState().routingMode).toBe('lanes');
    expect(store.getState().routingModeError).toBeNull();
    store.stop();
  });

  it('answers every action with INTERNAL when there is no bridge at all', async () => {
    const store = new WorkspaceStateStore(null);
    expect(store.getState().podsPhase).toBe('error');
    expect(store.getState().podsError?.code).toBe('INTERNAL');

    const result = await store.actions.refreshPods();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INTERNAL');
  });

  it('treats a non-envelope answer as INTERNAL rather than trusting it', async () => {
    const api = stubOrcastrateApi();
    api.pods.close = (() => Promise.resolve(undefined)) as unknown as typeof api.pods.close;
    const store = makeStore(api);

    const result = await store.actions.closePod(POD);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INTERNAL');
  });
});

// ---------------------------------------------------------------------------
// Criterion 4 — local precondition failures never reach IPC
// ---------------------------------------------------------------------------

describe('local precondition failures (criterion 4)', () => {
  for (const text of ['', '   ', '\n\t ']) {
    it(`sendComposer(${JSON.stringify(text)}) is INVALID_ARGUMENT with zero IPC calls`, async () => {
      const api = stubOrcastrateApi();
      const store = makeStore(api);
      store.actions.setComposerText(POD, text);

      const result = await store.actions.sendComposer(POD);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('INVALID_ARGUMENT');
      expect(api.calls.podSend).toHaveLength(0);
      expect(runtimeOf(store).composerError?.code).toBe('INVALID_ARGUMENT');
    });
  }

  for (const reason of [undefined, '', '   ']) {
    it(`deny with reason ${JSON.stringify(reason)} is INVALID_ARGUMENT with zero IPC calls`, async () => {
      const api = stubOrcastrateApi();
      const store = makeStore(api);

      const result = await store.actions.respondToPermission({
        podId: POD,
        requestId: 'r1',
        decision: 'deny',
        ...(reason === undefined ? {} : { reason }),
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe('INVALID_ARGUMENT');
      expect(api.calls.permissionRespond).toHaveLength(0);
    });
  }

  it('a deny WITH a reason does reach IPC', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    const result = await store.actions.respondToPermission({
      podId: POD,
      requestId: 'r1',
      decision: 'deny',
      reason: 'not that directory',
    });

    expect(result.ok).toBe(true);
    expect(api.calls.permissionRespond).toHaveLength(1);
  });

  it('clears the composer only on a successful send', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.actions.setComposerText(POD, 'ship it');

    expect((await store.actions.sendComposer(POD)).ok).toBe(true);
    expect(runtimeOf(store).composerText).toBe('');

    api.failInvoke('podSend', ipcError('NOT_RUNNING', 'pod is closed'));
    store.actions.setComposerText(POD, 'try again');
    expect((await store.actions.sendComposer(POD)).ok).toBe(false);
    expect(runtimeOf(store).composerText).toBe('try again');
    expect(runtimeOf(store).composerSending).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Criterion 5 — subscriptions
// ---------------------------------------------------------------------------

describe('subscription lifecycle (criterion 5)', () => {
  it('subscribes once to every push channel but helmChanged across a repeated start, leaves helmChanged unsubscribed, and unsubscribes each on stop so a later podEvent changes nothing', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    // Read off the contract rather than typed out, so a channel added there is
    // checked here; helmChanged is the panel store's, so this store must leave it at zero.
    const channels = (Object.keys(EVENT_CHANNELS) as (keyof typeof EVENT_CHANNELS)[]).filter(
      (key) => key !== 'helmChanged',
    );

    store.start();
    store.start(); // idempotent: StrictMode must not double-subscribe

    for (const channel of channels) {
      expect(api.listenerCount(channel), channel).toBe(1);
    }
    expect(api.listenerCount('helmChanged'), 'helmChanged').toBe(0);

    store.stop();

    for (const channel of channels) {
      expect(api.listenerCount(channel), channel).toBe(0);
    }

    const before = store.getState();
    api.emit.podEvent({ podId: POD, events: range(1, 3) });
    expect(store.getState()).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// Criterion 6 — transcript merge, end to end through the store
// ---------------------------------------------------------------------------

describe('transcript merge through the store (criterion 6)', () => {
  it('interleaves a live push with the backfill page that later covers it', async () => {
    // Newest page first, as the backfill asks for them.
    const pages: ReadEventsResponse[] = [
      { events: range(51, 100), hasMore: true },
      { events: range(1, 50), hasMore: false },
    ];
    let read = 0;
    const api = stubOrcastrateApi({
      events: {
        read: async (): Promise<IpcResult<ReadEventsResponse>> => {
          const page = pages[read] ?? { events: [], hasMore: false };
          read += 1;
          return { ok: true, value: page };
        },
      },
    });
    const store = makeStore(api);
    store.start();

    // The live push lands FIRST, mid-backfill.
    api.emit.podEvent({ podId: POD, events: range(40, 45) });
    expect(runtimeOf(store).transcripts['lane-matriarch']?.events.map((e) => e.seq)).toEqual([
      40, 41, 42, 43, 44, 45,
    ]);

    await store.actions.loadMoreEvents(POD);
    await store.actions.loadMoreEvents(POD);

    const events = runtimeOf(store).transcripts['lane-matriarch']?.events ?? [];
    expect(events.map((e) => e.seq)).toEqual(range(1, 100).map((e) => e.seq));
    for (let seq = 1; seq <= 100; seq += 1) {
      expect(events.filter((e) => e.seq === seq)).toHaveLength(1);
    }
    store.stop();
  });

  it('routes each event to its own lane', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();

    api.emit.podEvent({
      podId: POD,
      events: [ev(1, 'lane-matriarch'), ev(2, 'lane-a'), ev(3, 'lane-matriarch')],
    });

    const transcripts = runtimeOf(store).transcripts;
    expect(transcripts['lane-matriarch']?.events.map((e) => e.seq)).toEqual([1, 3]);
    expect(transcripts['lane-a']?.events.map((e) => e.seq)).toEqual([2]);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Criterion 7 — backfill paging
// ---------------------------------------------------------------------------

/**
 * A stub `events.read` that records every request and answers `pages` in
 * order, then empty pages. The request is recorded as the very object the
 * store sent, so `toStrictEqual` sees a key present with the value
 * `undefined` as the defect it is.
 */
function pagedApi(pages: readonly ReadEventsResponse[]): {
  api: StubOrcastrateApi;
  requests: ReadEventsRequest[];
} {
  const requests: ReadEventsRequest[] = [];
  const api = stubOrcastrateApi({
    events: {
      read: async (req): Promise<IpcResult<ReadEventsResponse>> => {
        const page = pages[requests.length] ?? { events: [], hasMore: false };
        requests.push(req);
        return { ok: true, value: page };
      },
    },
  });
  return { api, requests };
}

describe('backfill paging (criterion 7)', () => {
  it('starts with no cursor: a fresh runtime has backfill.cursorSeq null', () => {
    expect(newRuntime('idle', null).backfill.cursorSeq).toBeNull();
  });

  it('activation reads the newest page: the first request is exactly podId, the page size, fromLatestClear and fromNewest', async () => {
    const { api, requests } = pagedApi([]);
    const store = makeStore(api);

    store.actions.setActivePod(POD);
    await flush();

    expect(requests).toHaveLength(1);
    // STRICT: a cursor key carried with the value `undefined` fails here, so
    // the activation read names neither bound.
    expect(requests[0]).toStrictEqual({
      podId: POD,
      limit: DEFAULT_BACKFILL_PAGE_SIZE,
      fromLatestClear: true,
      fromNewest: true,
    });
    expect(runtimeOf(store).backfill.pageSize).toBe(DEFAULT_BACKFILL_PAGE_SIZE);
  });

  it('pages backward by beforeSeq from the newest page, takes a short page as not the end, and stops only on hasMore === false', async () => {
    const { api, requests } = pagedApi([
      { events: range(11, 20), hasMore: true },
      { events: range(4, 10), hasMore: true }, // SHORT page, still not the end
      { events: range(1, 3), hasMore: false },
    ]);
    const store = makeStore(api, 10);

    await store.actions.loadMoreEvents(POD);
    await store.actions.loadMoreEvents(POD);
    await store.actions.loadMoreEvents(POD);
    // Exhausted: this one must not issue a fourth read.
    const afterExhaustion = await store.actions.loadMoreEvents(POD);

    const newest = { podId: POD, limit: 10, fromLatestClear: true, fromNewest: true };
    expect(requests[0]).toStrictEqual(newest);
    expect(requests[1]).toStrictEqual({ ...newest, beforeSeq: 11 });
    expect(requests[2]).toStrictEqual({ ...newest, beforeSeq: 4 });
    expect(requests).toHaveLength(3);
    expect(afterExhaustion.ok).toBe(true);
    expect(runtimeOf(store).backfill.hasMore).toBe(false);
    expect(runtimeOf(store).backfill.cursorSeq).toBe(1);
    expect(runtimeOf(store).transcripts['lane-matriarch']?.events.map((e) => e.seq)).toEqual(
      range(1, 20).map((e) => e.seq),
    );
  });

  it('merges a live push that lands while the newest page is in flight, each seq once, and the push does not move the cursor', async () => {
    const gate = deferred<void>();
    let reads = 0;
    const api = stubOrcastrateApi({
      events: {
        read: async (): Promise<IpcResult<ReadEventsResponse>> => {
          reads += 1;
          await gate.promise;
          return { ok: true, value: { events: range(11, 20), hasMore: true } };
        },
      },
    });
    const store = makeStore(api, 10);
    store.start();

    const pending = store.actions.loadMoreEvents(POD);
    await flush();
    // The read is open: issued, and not yet answered.
    expect(reads).toBe(1);
    expect(runtimeOf(store).backfill.phase).toBe('loading');

    api.emit.podEvent({ podId: POD, events: [ev(20), ev(21)] });
    gate.resolve();
    expect((await pending).ok).toBe(true);

    // 20 arrived twice (push and page) and lands once; 21 arrived only by
    // push and survives the page.
    expect(runtimeOf(store).transcripts['lane-matriarch']?.events.map((e) => e.seq)).toEqual(
      range(11, 21).map((e) => e.seq),
    );
    // The lowest seq the PAGE returned, not anything the push carried.
    expect(runtimeOf(store).backfill.cursorSeq).toBe(11);
    store.stop();
  });

  it('a call after a failed later page re-issues the identical request, beforeSeq included', async () => {
    const requests: ReadEventsRequest[] = [];
    let failing = false;
    const api = stubOrcastrateApi({
      events: {
        read: async (req): Promise<IpcResult<ReadEventsResponse>> => {
          requests.push(req);
          if (failing) return { ok: false, error: ipcError('IO', 'database locked') };
          return requests.length === 1
            ? { ok: true, value: { events: range(11, 20), hasMore: true } }
            : { ok: true, value: { events: range(1, 10), hasMore: false } };
        },
      },
    });
    const store = makeStore(api, 10);

    expect((await store.actions.loadMoreEvents(POD)).ok).toBe(true);
    failing = true;
    expect((await store.actions.loadMoreEvents(POD)).ok).toBe(false);
    expect(runtimeOf(store).backfill.phase).toBe('error');
    failing = false;
    expect((await store.actions.loadMoreEvents(POD)).ok).toBe(true);

    expect(requests).toHaveLength(3);
    const [, failed, retried] = requests;
    expect(failed).toStrictEqual({
      podId: POD,
      limit: 10,
      fromLatestClear: true,
      fromNewest: true,
      beforeSeq: 11,
    });
    expect(retried).toStrictEqual(failed);
  });

  it('asks for the configured pageSize verbatim, even above 5000, and a shorter page is not the end', async () => {
    const limits: (number | undefined)[] = [];
    let read = 0;
    const api = stubOrcastrateApi({
      events: {
        read: async (req): Promise<IpcResult<ReadEventsResponse>> => {
          limits.push(req.limit);
          read += 1;
          // Main clamped to 5000, so the page is far shorter than requested.
          // Newest first: seq 2, then seq 1.
          return { ok: true, value: { events: range(3 - read, 3 - read), hasMore: read < 2 } };
        },
      },
    });
    const store = makeStore(api, 9000);

    const first = await store.actions.loadMoreEvents(POD);
    expect(first.ok).toBe(true);
    expect(runtimeOf(store).backfill.hasMore).toBe(true); // short page did NOT end paging
    await store.actions.loadMoreEvents(POD);

    expect(limits).toEqual([9000, 9000]);
    expect(runtimeOf(store).backfill.pageSize).toBe(9000);
  });

  it('coalesces concurrent calls into one in-flight request', async () => {
    let reads = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const api = stubOrcastrateApi({
      events: {
        read: async (): Promise<IpcResult<ReadEventsResponse>> => {
          reads += 1;
          await gate;
          return { ok: true, value: { events: range(1, 3), hasMore: false } };
        },
      },
    });
    const store = makeStore(api);

    const a = store.actions.loadMoreEvents(POD);
    const b = store.actions.loadMoreEvents(POD);
    const c = store.actions.loadMoreEvents(POD);
    release();
    const [ra, rb, rc] = await Promise.all([a, b, c]);

    expect(reads).toBe(1);
    expect(ra.ok && rb.ok && rc.ok).toBe(true);
    expect(runtimeOf(store).transcripts['lane-matriarch']?.events).toHaveLength(3);
  });

  it('surfaces a failed page in the backfill Loadable and allows a retry', async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('IO', 'database locked');
    api.failInvoke('eventsRead', error);
    const store = makeStore(api);

    const failed = await store.actions.loadMoreEvents(POD);
    expect(failed.ok).toBe(false);
    expect(runtimeOf(store).backfill.phase).toBe('error');
    expect(runtimeOf(store).backfill.error).toBe(error);

    api.clearInvokeFailure('eventsRead');
    expect((await store.actions.loadMoreEvents(POD)).ok).toBe(true);
    expect(runtimeOf(store).backfill.phase).toBe('ready');
  });

  it('a loadMoreEvents call after a failed page re-reads the same page with the same arguments', async () => {
    const api = stubOrcastrateApi();
    api.failInvoke('eventsRead', ipcError('IO', 'database locked'));
    const store = makeStore(api);

    await store.actions.loadMoreEvents(POD);
    api.clearInvokeFailure('eventsRead');
    await store.actions.loadMoreEvents(POD);

    expect(api.calls.eventsRead).toHaveLength(2);
    expect(api.calls.eventsRead[1]).toEqual(api.calls.eventsRead[0]);
  });
});

// ---------------------------------------------------------------------------
// Retrying a failed lane load or routing-mode read
// ---------------------------------------------------------------------------

/** A promise whose settlement the test controls. */
interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('retryLanes', () => {
  it('after a failed lane load, a successful retry makes the lanes ready with the answer and no error', async () => {
    const api = stubOrcastrateApi();
    // Keeps the stub's call recording and `failInvoke`, but answers a real
    // lane, so `lanes` after the retry cannot equal the empty initial list by
    // accident.
    const recorded = api.lanes.list;
    api.lanes.list = async (podId) => {
      const result = await recorded(podId);
      return result.ok ? { ok: true, value: [MATRIARCH] } : result;
    };
    api.failInvoke('laneList', ipcError('IO', 'lane list failed'));
    const store = makeStore(api);

    store.actions.setActivePod(POD);
    await flush();
    expect(runtimeOf(store).lanesPhase).toBe('error');

    api.clearInvokeFailure('laneList');
    const result = await store.actions.retryLanes(POD);

    expect(result).toEqual({ ok: true, value: undefined });
    expect(runtimeOf(store).lanesPhase).toBe('ready');
    expect(runtimeOf(store).lanesError).toBeNull();
    expect(runtimeOf(store).lanes).toEqual([MATRIARCH]);
    expect(api.calls.laneList).toHaveLength(2);
  });

  it('a retry that fails again records and resolves the second IpcError object itself', async () => {
    const api = stubOrcastrateApi();
    const first = ipcError('IO', 'lane list failed');
    api.failInvoke('laneList', first);
    const store = makeStore(api);
    store.actions.setActivePod(POD);
    await flush();
    expect(runtimeOf(store).lanesError).toBe(first);

    const second = ipcError('IO', 'lane list failed again');
    api.failInvoke('laneList', second);
    const result = await store.actions.retryLanes(POD);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(second);
    expect(runtimeOf(store).lanesError).toBe(second);
    expect(runtimeOf(store).lanesPhase).toBe('error');
  });

  it('while a retry is in flight the lanes are loading with no error', async () => {
    const first = ipcError('IO', 'lane list failed');
    const held = deferred<IpcResult<Lane[]>>();
    let call = 0;
    const api = stubOrcastrateApi({
      lanes: {
        list: () => {
          call += 1;
          return call === 1
            ? Promise.resolve<IpcResult<Lane[]>>({ ok: false, error: first })
            : held.promise;
        },
      },
    });
    const store = makeStore(api);
    store.actions.setActivePod(POD);
    await flush();
    expect(runtimeOf(store).lanesError).toBe(first);

    const retry = store.actions.retryLanes(POD);

    expect(runtimeOf(store).lanesPhase).toBe('loading');
    expect(runtimeOf(store).lanesError).toBeNull();

    held.resolve({ ok: true, value: [MATRIARCH] });
    await retry;
  });

  it('two retries during the activation lane load issue no second lanes.list and resolve its outcome', async () => {
    const pending: Deferred<IpcResult<Lane[]>>[] = [];
    const api = stubOrcastrateApi({
      lanes: {
        list: () => {
          const held = deferred<IpcResult<Lane[]>>();
          pending.push(held);
          return held.promise;
        },
      },
    });
    const store = makeStore(api);

    store.actions.setActivePod(POD);
    const a = store.actions.retryLanes(POD);
    const b = store.actions.retryLanes(POD);
    for (const held of pending) held.resolve({ ok: true, value: [MATRIARCH] });
    const [ra, rb] = await Promise.all([a, b]);

    expect(pending).toHaveLength(1);
    expect(ra).toEqual({ ok: true, value: undefined });
    expect(rb).toEqual({ ok: true, value: undefined });
    expect(runtimeOf(store).lanes).toEqual([MATRIARCH]);
  });
});

describe('retryRoutingMode', () => {
  it('after a failed startup read, a successful retry sets the mode and clears routingModeError', async () => {
    const api = stubOrcastrateApi();
    api.failInvoke('appRoutingMode', ipcError('INTERNAL', 'no mode'));
    const store = makeStore(api);
    store.start();
    await flush();
    expect(store.getState().routingModeError).not.toBeNull();
    expect(store.getState().routingMode).toBeNull();

    api.clearInvokeFailure('appRoutingMode');
    const result = await store.actions.retryRoutingMode();

    expect(result).toEqual({ ok: true, value: undefined });
    expect(store.getState().routingMode).toBe('lanes');
    expect(store.getState().routingModeError).toBeNull();
    expect(api.calls.appRoutingMode).toHaveLength(2);
    store.stop();
  });

  it('a retry that fails again records and resolves the second IpcError object itself', async () => {
    const api = stubOrcastrateApi();
    const first = ipcError('INTERNAL', 'no mode');
    api.failInvoke('appRoutingMode', first);
    const store = makeStore(api);
    store.start();
    await flush();
    expect(store.getState().routingModeError).toBe(first);

    const second = ipcError('INTERNAL', 'still no mode');
    api.failInvoke('appRoutingMode', second);
    const result = await store.actions.retryRoutingMode();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(second);
    expect(store.getState().routingModeError).toBe(second);
    expect(store.getState().routingMode).toBeNull();
    store.stop();
  });

  it('while a retry is in flight routingModeError is null', async () => {
    const first = ipcError('INTERNAL', 'no mode');
    const held = deferred<IpcResult<RoutingMode>>();
    let call = 0;
    const api = stubOrcastrateApi({
      app: {
        routingMode: () => {
          call += 1;
          return call === 1
            ? Promise.resolve<IpcResult<RoutingMode>>({ ok: false, error: first })
            : held.promise;
        },
      },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    expect(store.getState().routingModeError).toBe(first);

    const retry = store.actions.retryRoutingMode();

    expect(store.getState().routingModeError).toBeNull();

    held.resolve({ ok: true, value: 'lanes' });
    await retry;
    store.stop();
  });

  it('after a successful startup read, a retry issues no call and changes nothing', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    await flush();
    expect(store.getState().routingMode).toBe('lanes');

    const result = await store.actions.retryRoutingMode();

    expect(result).toEqual({ ok: true, value: undefined });
    expect(api.calls.appRoutingMode).toHaveLength(1);
    expect(store.getState().routingMode).toBe('lanes');
    expect(store.getState().routingModeError).toBeNull();
    store.stop();
  });

  it('a retry during the startup read issues no second call and resolves the same failure the store records', async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('INTERNAL', 'no mode');
    api.failInvoke('appRoutingMode', error);
    const store = makeStore(api);

    store.start();
    const result = await store.actions.retryRoutingMode();
    await flush();

    expect(api.calls.appRoutingMode).toHaveLength(1);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(error);
    expect(store.getState().routingModeError).toBe(error);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Criterion 8 — laneChanged is a snapshot
// ---------------------------------------------------------------------------

describe('laneChanged snapshot semantics (criterion 8)', () => {
  it('replaces the lane list wholesale, removing a lane the push omits', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();

    withLanes(store, api, [MATRIARCH, CALF_A, CALF_B]);
    expect(runtimeOf(store).lanes.map((l) => l.id)).toEqual(['lane-matriarch', 'lane-a', 'lane-b']);

    withLanes(store, api, [MATRIARCH, CALF_B]);
    expect(runtimeOf(store).lanes.map((l) => l.id)).toEqual(['lane-matriarch', 'lane-b']);
    store.stop();
  });

  it('puts the Matriarch in the primary pane and drops a follower the snapshot removed', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();

    withLanes(store, api, [CALF_A, MATRIARCH, CALF_B]);
    expect(runtimeOf(store).primaryLaneId).toBe('lane-matriarch');

    store.actions.showLane(POD, 'lane-a');
    expect(runtimeOf(store).followerLaneIds).toEqual(['lane-a']);
    expect(runtimeOf(store).focusedFollowerIndex).toBe(0);

    // A snapshot that drops the follower lane must not leave it dangling.
    withLanes(store, api, [MATRIARCH, CALF_B]);
    expect(runtimeOf(store).followerLaneIds).toEqual([]);
    expect(runtimeOf(store).focusedFollowerIndex).toBeNull();
    expect(runtimeOf(store).primaryLaneId).toBe('lane-matriarch');
    store.stop();
  });

  it('returns primaryLaneId to the Matriarch after a snapshot that drops every lane', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();

    withLanes(store, api, [MATRIARCH, CALF_A]);
    store.actions.showLane(POD, 'lane-a');
    expect(runtimeOf(store).primaryLaneId).toBe('lane-matriarch');
    expect(runtimeOf(store).followerLaneIds).toEqual(['lane-a']);

    // EVERY lane gone. `primaryLaneId` is null ONLY while the list is empty.
    withLanes(store, api, []);
    expect(runtimeOf(store).primaryLaneId).toBeNull();
    expect(runtimeOf(store).followerLaneIds).toEqual([]);
    expect(runtimeOf(store).focusedFollowerIndex).toBeNull();

    // And it comes back to the Matriarch the moment the lanes do — nothing
    // latched the null, and nothing had to re-select.
    withLanes(store, api, [CALF_B, MATRIARCH]);
    expect(runtimeOf(store).primaryLaneId).toBe('lane-matriarch');
    store.stop();
  });

  it('restores all three uniqueness rules from a state that broke every one of them', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A, CALF_B]);

    // Forge the three violations the invariant names — a follower that is also
    // the primary, a duplicate, and a lane no snapshot ever carried — directly
    // on the runtime record, because no ACTION can produce them and a repair
    // that is only ever handed clean input proves nothing.
    forceRuntime(store, (runtime) => ({
      ...runtime,
      followerLaneIds: ['lane-matriarch', 'lane-a', 'lane-a', 'lane-ghost'],
      focusedFollowerIndex: 3,
    }));
    expect(runtimeOf(store).followerLaneIds).toHaveLength(4);

    // Replaying the SAME lane list is enough: repair runs on every snapshot.
    withLanes(store, api, [MATRIARCH, CALF_A, CALF_B]);

    const runtime = runtimeOf(store);
    expect(runtime.primaryLaneId).toBe('lane-matriarch');
    expect(runtime.followerLaneIds).toEqual(['lane-a']);
    expect(runtime.followerLaneIds).not.toContain(runtime.primaryLaneId);
    expect(new Set(runtime.followerLaneIds).size).toBe(runtime.followerLaneIds.length);
    expect(runtime.focusedFollowerIndex).toBe(0);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Criterion 9 — permission cards
// ---------------------------------------------------------------------------

describe('permission cards (criterion 9)', () => {
  function withCard(): { api: StubOrcastrateApi; store: WorkspaceStateStore } {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    api.emit.permissionRequested({
      podId: POD,
      laneId: 'lane-a',
      requestId: 'req-1',
      toolName: 'Bash',
      input: { command: 'ls' },
    });
    return { api, store };
  }

  it('adds a card carrying the lane that asked', () => {
    const { store } = withCard();
    const cards = runtimeOf(store).pendingPermissions;
    expect(cards).toHaveLength(1);
    expect(cards[0]?.laneId).toBe('lane-a');
    expect(cards[0]?.toolName).toBe('Bash');
    expect(cards[0]?.submitting).toBe(false);
    expect(cards[0]?.error).toBeNull();
  });

  it('is NOT removed optimistically on click, and a failed respond leaves it visible', async () => {
    const { api, store } = withCard();
    const error = ipcError('NOT_RUNNING', 'the turn already ended');
    api.failInvoke('permissionRespond', error);

    const result = await store.actions.respondToPermission({
      podId: POD,
      requestId: 'req-1',
      decision: 'allow',
    });

    expect(result.ok).toBe(false);
    const cards = runtimeOf(store).pendingPermissions;
    expect(cards).toHaveLength(1);
    expect(cards[0]?.error).toBe(error);
    expect(cards[0]?.submitting).toBe(false);
  });

  it('keeps a SUCCESSFUL respond on screen until the push arrives', async () => {
    const { api, store } = withCard();

    expect(
      (await store.actions.respondToPermission({ podId: POD, requestId: 'req-1', decision: 'allow' }))
        .ok,
    ).toBe(true);
    expect(runtimeOf(store).pendingPermissions).toHaveLength(1);

    api.emit.permissionResolved({ podId: POD, requestId: 'req-1', outcome: 'allow' });
    expect(runtimeOf(store).pendingPermissions).toHaveLength(0);
  });

  it("clears the card silently on outcome 'aborted'", () => {
    const { api, store } = withCard();

    api.emit.permissionResolved({ podId: POD, requestId: 'req-1', outcome: 'aborted' });

    expect(runtimeOf(store).pendingPermissions).toHaveLength(0);
    expect(runtimeOf(store).composerError).toBeNull();
  });

  it('is a no-op for an unknown or already-removed requestId', () => {
    const { api, store } = withCard();

    api.emit.permissionResolved({ podId: POD, requestId: 'nobody', outcome: 'deny' });
    expect(runtimeOf(store).pendingPermissions).toHaveLength(1);

    api.emit.permissionResolved({ podId: POD, requestId: 'req-1', outcome: 'deny' });
    api.emit.permissionResolved({ podId: POD, requestId: 'req-1', outcome: 'deny' });
    expect(runtimeOf(store).pendingPermissions).toHaveLength(0);
  });

  it('ignores a replayed request push rather than showing the card twice', () => {
    const { api, store } = withCard();
    api.emit.permissionRequested({
      podId: POD,
      laneId: 'lane-a',
      requestId: 'req-1',
      toolName: 'Bash',
      input: { command: 'ls' },
    });
    expect(runtimeOf(store).pendingPermissions).toHaveLength(1);
  });

  it('suppresses a double-click into a single decision', async () => {
    const { api, store } = withCard();
    const req = { podId: POD, requestId: 'req-1', decision: 'allow' as const };

    await Promise.all([
      store.actions.respondToPermission(req),
      store.actions.respondToPermission(req),
    ]);

    expect(api.calls.permissionRespond).toHaveLength(1);
  });

  it('tracks a pending request for a BACKGROUNDED Pod', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    store.actions.setActivePod('pod-other');

    api.emit.permissionRequested({
      podId: POD,
      laneId: 'lane-a',
      requestId: 'req-1',
      toolName: 'Bash',
      input: null,
    });

    expect(store.getState().activePodId).toBe('pod-other');
    expect(runtimeOf(store).pendingPermissions).toHaveLength(1);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Criterion 10 — THE PANE MODEL (`contracts/renderer-panes.ts` sections 1-2)
//
// Every assertion below reads the FULL TRIPLE. A test that checked only
// `followerLaneIds` would pass against an implementation that left
// `focusedFollowerIndex` stale, and a test that checked only the index would
// pass against one that pushed a duplicate.
// ---------------------------------------------------------------------------

describe('the pane model (criterion 10)', () => {
  function seeded(): { api: StubOrcastrateApi; store: WorkspaceStateStore } {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A, CALF_B]);
    return { api, store };
  }

  /** `(primaryLaneId, followerLaneIds, focusedFollowerIndex)`, as one value. */
  function triple(store: WorkspaceStateStore): {
    primaryLaneId: string | null;
    followerLaneIds: string[];
    focusedFollowerIndex: number | null;
  } {
    const runtime = runtimeOf(store);
    return {
      primaryLaneId: runtime.primaryLaneId,
      followerLaneIds: [...runtime.followerLaneIds],
      focusedFollowerIndex: runtime.focusedFollowerIndex,
    };
  }

  // --- showLane's four branches, each asserting the whole triple -----------

  it('branch 1: an unknown lane leaves all three fields untouched', () => {
    const { store } = seeded();
    const before = triple(store);

    store.actions.showLane(POD, 'lane-that-never-existed');

    expect(triple(store)).toEqual(before);
    // Not vacuous: the "before" it matched is a real, populated state.
    expect(before.primaryLaneId).toBe('lane-matriarch');
  });

  it('branch 2: showing the PRIMARY lane clears its unread and opens no follower', () => {
    const { api, store } = seeded();
    store.actions.setActivePod(POD);
    // Unread only accrues for a lane that is NOT on screen, so the Matriarch's
    // count has to be built while a different lane holds the primary — which
    // cannot happen. Force it instead, so the clear has something to clear.
    forceRuntime(store, (runtime) => ({
      ...runtime,
      laneUnread: { ...runtime.laneUnread, 'lane-matriarch': 3 },
    }));
    void api;

    store.actions.showLane(POD, 'lane-matriarch');

    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: [],
      focusedFollowerIndex: null,
    });
    expect(runtimeOf(store).laneUnread['lane-matriarch']).toBe(0);
  });

  it('branch 3: a lane ALREADY a follower is focused, not duplicated', () => {
    const { store } = seeded();
    store.actions.showLane(POD, 'lane-a');
    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: ['lane-a'],
      focusedFollowerIndex: 0,
    });

    // Force the focus off the pane holding `lane-a`, so "the index moved to
    // this lane" is an observable change rather than a value that was already
    // correct — the way a push-based implementation would still look right.
    forceRuntime(store, (runtime) => ({ ...runtime, focusedFollowerIndex: null }));

    store.actions.showLane(POD, 'lane-a');

    const after = triple(store);
    expect(after.followerLaneIds).toEqual(['lane-a']);
    // THE ASSERTION A PUSH-BASED IMPLEMENTATION FAILS: length unchanged.
    expect(after.followerLaneIds).toHaveLength(1);
    expect(after.focusedFollowerIndex).toBe(0);
    expect(after.primaryLaneId).toBe('lane-matriarch');
  });

  it('branch 4: any other lane REPLACES the focused follower in place', () => {
    const { store } = seeded();

    // From empty: one pane is opened and the index becomes 0.
    store.actions.showLane(POD, 'lane-a');
    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: ['lane-a'],
      focusedFollowerIndex: 0,
    });

    // With a follower present: REPLACED, not appended.
    store.actions.showLane(POD, 'lane-b');
    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: ['lane-b'],
      focusedFollowerIndex: 0,
    });
  });

  // --- swap-on-pin is gone -------------------------------------------------

  it('SWAP-ON-PIN IS GONE: showing a lane that is already a follower leaves the Matriarch primary', () => {
    const { store } = seeded();
    // The old model's exact sequence: "pin" lane B, then "select" lane B. It
    // used to exchange the panes and put lane-b in the primary.
    store.actions.showLane(POD, 'lane-b');
    store.actions.showLane(POD, 'lane-b');

    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: ['lane-b'],
      focusedFollowerIndex: 0,
    });
  });

  // --- hideLane ------------------------------------------------------------

  it('hideLane closes the named pane and nulls the index when none is left', () => {
    const { store } = seeded();
    store.actions.showLane(POD, 'lane-a');

    store.actions.hideLane(POD, 'lane-a');

    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: [],
      focusedFollowerIndex: null,
    });
  });

  it('hideLane is a no-op for a lane that is not a follower, and for a second call', () => {
    const { store } = seeded();
    store.actions.showLane(POD, 'lane-a');

    // A different lane must not close somebody else's pane.
    store.actions.hideLane(POD, 'lane-b');
    expect(triple(store).followerLaneIds).toEqual(['lane-a']);
    // Nor may the Matriarch's row close the primary.
    store.actions.hideLane(POD, 'lane-matriarch');
    expect(triple(store).primaryLaneId).toBe('lane-matriarch');

    store.actions.hideLane(POD, 'lane-a');
    store.actions.hideLane(POD, 'lane-a');
    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: [],
      focusedFollowerIndex: null,
    });
  });

  // --- jumpToLane ----------------------------------------------------------

  it('jumpToLane delegates to showLane: it steers the FOLLOWER, never the primary', () => {
    const { store } = seeded();
    store.actions.jumpToLane(POD, 'lane-that-never-existed');
    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: [],
      focusedFollowerIndex: null,
    });

    store.actions.jumpToLane(POD, 'lane-b');
    expect(triple(store)).toEqual({
      primaryLaneId: 'lane-matriarch',
      followerLaneIds: ['lane-b'],
      focusedFollowerIndex: 0,
    });
  });

  // --- today's policy, over the WHOLE action surface -----------------------

  /**
   * ENUMERATED FROM THE OBJECT, not from a hand-written list, so an action
   * added later is covered without anyone remembering to add it here — and
   * asserted NON-EMPTY, because a test that enumerates nothing and finds
   * nothing wrong reads exactly like one that enumerated everything.
   */
  it('NO ACTION MOVES primaryLaneId OFF THE MATRIARCH — every method, enumerated', async () => {
    // A TWO-LANE POD, answered by `lanes.list` as well as by the push, so the
    // asynchronous re-read `setActivePod` starts after `deletePod` wiped the
    // runtime restores the same two lanes rather than an empty rail.
    const twoLanes = [MATRIARCH, CALF_A];
    const api = stubOrcastrateApi({
      pods: {
        list: async () => ({
          ok: true,
          value: [makeStubPod({ id: POD }), makeStubPod({ id: SPARE_POD })],
        }),
      },
      lanes: { list: async () => ({ ok: true, value: twoLanes }) },
    });
    const store = makeStore(api);
    store.start();
    withLanes(store, api, twoLanes);
    store.actions.setActivePod(POD);
    await flush();
    expect(runtimeOf(store).lanes).toHaveLength(2);

    // `deletePod` is given a spare Pod, not POD: a deleted Pod's runtime
    // cannot be re-created by a later push, so deleting POD would leave every
    // method after it with no lanes to assert against.
    const args: Record<string, unknown[]> = {
      refreshPods: [],
      createPod: [{ title: 'T', cwd: '/stub/workspace', permissionMode: 'default' }],
      updatePod: [{ podId: POD, title: 'renamed' }],
      reorderPods: [[POD]],
      deletePod: [{ podId: SPARE_POD, deleteSession: false }],
      openPod: [POD],
      closePod: [POD],
      reconnectPod: [POD],
      setActivePod: [POD],
      setComposerText: [POD, 'hello'],
      sendComposer: [POD],
      interruptPod: [POD],
      stopCalf: [POD, 'lane-a'],
      sendToCalf: [POD, 'lane-a', 'rerun it'],
      showLane: [POD, 'lane-a'],
      hideLane: [POD, 'lane-a'],
      jumpToLane: [POD, 'lane-a'],
      retryLanes: [POD],
      loadMoreEvents: [POD],
      retryRoutingMode: [],
      respondToPermission: [{ podId: POD, requestId: 'r1', decision: 'allow' }],
      pickDirectory: [],
    };

    const names = Object.keys(store.actions) as (keyof typeof store.actions)[];
    // NOT VACUOUS, twice over: the enumeration is non-empty, and every member
    // of it has arguments below — a method added without a case here fails
    // rather than being silently skipped.
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => args[name] === undefined)).toEqual([]);

    let called = 0;
    for (const name of names) {
      const method = store.actions[name] as (...a: unknown[]) => unknown;
      await method.apply(store.actions, args[name] ?? []);
      called += 1;
      // Should a method remove the runtime, replay the snapshot so every method
      // after it in the enumeration is still exercised against two lanes.
      if (store.getState().runtimes[POD] === undefined) {
        withLanes(store, api, twoLanes);
        store.actions.setActivePod(POD);
        await flush();
      }
      const runtime = store.getState().runtimes[POD];
      // Not vacuous: every iteration really is asserting against two lanes.
      expect(runtime?.lanes.length ?? 0).toBe(2);
      if (runtime === undefined) continue;
      expect(runtime.primaryLaneId).toBe('lane-matriarch');
      expect(runtime.followerLaneIds.length).toBeLessThanOrEqual(1);
    }
    expect(called).toBe(names.length);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// `showLane` step 0 — 'inline' routing mode opens no follower
// (`contracts/lane-pin-removal.ts` section 2)
// ---------------------------------------------------------------------------

/**
 * THE RULE THE DELETED PIN-GATING VIEW-MODEL FIELD SILENTLY CARRIED. In
 * 'inline' routing mode every event arrives on the Matriarch's laneId, so a
 * follower pane opened on a Calf would show BYTE-IDENTICAL contents to the
 * primary. That field used to suppress the rail's pin button; the button is
 * gone, so the rule lives in the action, where `jumpToLane` inherits it by
 * delegating.
 *
 * EVERY TEST HERE IS A PAIR. The 'inline' half and the 'lanes' half differ in
 * the routing mode and in nothing else, and both halves assert. A `showLane`
 * that silently no-opped everywhere would satisfy the inline half alone.
 */
describe("showLane in 'inline' routing mode (step 0)", () => {
  async function seededWith(
    mode: 'inline' | 'lanes',
  ): Promise<{ api: StubOrcastrateApi; store: WorkspaceStateStore }> {
    const api = stubOrcastrateApi({
      app: { routingMode: async () => ({ ok: true, value: mode }) },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    // Not an assumption: the mode the whole suite turns on is read back.
    expect(store.getState().routingMode).toBe(mode);
    store.actions.setActivePod('pod-other');
    api.emit.laneChanged({ podId: POD, lanes: [MATRIARCH, CALF_A, CALF_B] });
    // A real unread count on the Calf, accrued the ordinary way: the Pod is
    // backgrounded and the lane is in no pane, so the push counts.
    api.emit.podEvent({ podId: POD, events: [ev(1, 'lane-a'), ev(2, 'lane-a'), ev(3, 'lane-a')] });
    expect(runtimeOf(store).laneUnread['lane-a']).toBe(3);
    return { api, store };
  }

  it("opens NO follower on a Calf, and still clears that lane's unread count", async () => {
    const { store } = await seededWith('inline');

    store.actions.showLane(POD, 'lane-a');

    const runtime = runtimeOf(store);
    expect(runtime.followerLaneIds).toEqual([]);
    expect(runtime.focusedFollowerIndex).toBeNull();
    expect(runtime.primaryLaneId).toBe('lane-matriarch');
    // THE HALF THAT STOPS A TOTAL NO-OP FROM PASSING: 3 -> 0, in the same
    // assertion as the three fields that did not move.
    expect(runtime.laneUnread['lane-a']).toBe(0);
    store.stop();
  });

  it("DOES open the follower on the same call in 'lanes' mode — the mode is the only difference", async () => {
    const { store } = await seededWith('lanes');

    store.actions.showLane(POD, 'lane-a');

    const runtime = runtimeOf(store);
    expect(runtime.followerLaneIds).toEqual(['lane-a']);
    expect(runtime.focusedFollowerIndex).toBe(0);
    expect(runtime.primaryLaneId).toBe('lane-matriarch');
    expect(runtime.laneUnread['lane-a']).toBe(0);
    store.stop();
  });

  it('repeated inline selections across different Calves never accumulate a follower', async () => {
    const { store } = await seededWith('inline');

    store.actions.showLane(POD, 'lane-a');
    store.actions.showLane(POD, 'lane-b');
    store.actions.showLane(POD, 'lane-a');
    store.actions.showLane(POD, 'lane-matriarch');

    const runtime = runtimeOf(store);
    expect(runtime.followerLaneIds).toEqual([]);
    expect(runtime.focusedFollowerIndex).toBeNull();
    expect(runtime.primaryLaneId).toBe('lane-matriarch');
    store.stop();
  });

  it('jumpToLane INHERITS the rule, because it delegates', async () => {
    const inline = await seededWith('inline');
    inline.store.actions.jumpToLane(POD, 'lane-a');
    expect(runtimeOf(inline.store).followerLaneIds).toEqual([]);
    expect(runtimeOf(inline.store).focusedFollowerIndex).toBeNull();
    // The unread clear reaches the dispatch-card path too.
    expect(runtimeOf(inline.store).laneUnread['lane-a']).toBe(0);
    inline.store.stop();

    const lanes = await seededWith('lanes');
    lanes.store.actions.jumpToLane(POD, 'lane-a');
    expect(runtimeOf(lanes.store).followerLaneIds).toEqual(['lane-a']);
    expect(runtimeOf(lanes.store).focusedFollowerIndex).toBe(0);
    lanes.store.stop();
  });

  it('hideLane is still a tolerant no-op in inline mode, where there is nothing to hide', async () => {
    const { store } = await seededWith('inline');
    store.actions.showLane(POD, 'lane-a');
    store.actions.hideLane(POD, 'lane-a');
    const runtime = runtimeOf(store);
    expect(runtime.followerLaneIds).toEqual([]);
    expect(runtime.focusedFollowerIndex).toBeNull();
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Calf control — `stopCalf` and `sendToCalf`
// ---------------------------------------------------------------------------

describe('Calf control actions', () => {
  it('stopCalf makes exactly one pods.stopCalf call with the Pod and lane ids, and resolves ok on success', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A]);

    const result = await store.actions.stopCalf(POD, 'lane-a');

    expect(api.calls.podStopCalf).toEqual([[POD, 'lane-a']]);
    expect(result).toEqual({ ok: true, value: undefined });
    store.stop();
  });

  it("stopCalf returns the bridge's { ok: false, error } unchanged when the stub fails it", async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('NOT_RUNNING', 'That Calf is not running.');
    api.failInvoke('podStopCalf', error);
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A]);

    const result = await store.actions.stopCalf(POD, 'lane-a');

    expect(api.calls.podStopCalf).toEqual([[POD, 'lane-a']]);
    expect(result).toEqual({ ok: false, error });
    if (result.ok) throw new Error('expected stopCalf to fail');
    // The same object, not a copy: main's message is the message shown.
    expect(result.error).toBe(error);
    store.stop();
  });

  it('sendToCalf makes exactly one pods.sendToCalf call with the text verbatim, untrimmed', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A]);

    const result = await store.actions.sendToCalf(POD, 'lane-a', '  rerun it  ');

    expect(api.calls.podSendToCalf).toEqual([[POD, 'lane-a', '  rerun it  ']]);
    expect(result).toEqual({ ok: true, value: undefined });
    store.stop();
  });

  it("sendToCalf returns the bridge's { ok: false, error } unchanged when the stub fails it", async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('INVALID_ARGUMENT', 'Type a message before sending.');
    api.failInvoke('podSendToCalf', error);
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A]);

    const result = await store.actions.sendToCalf(POD, 'lane-a', 'rerun it');

    expect(api.calls.podSendToCalf).toEqual([[POD, 'lane-a', 'rerun it']]);
    if (result.ok) throw new Error('expected sendToCalf to fail');
    expect(result.error).toBe(error);
    store.stop();
  });

  it("sendToCalf leaves the Pod's composer text, error and sending flag unchanged, and sends nothing through pods.send", async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    withLanes(store, api, [MATRIARCH, CALF_A]);
    store.actions.setComposerText(POD, 'a draft for the Matriarch');
    // Not vacuous: the composer really holds text before the steer.
    expect(runtimeOf(store).composerText).toBe('a draft for the Matriarch');

    await store.actions.sendToCalf(POD, 'lane-a', 'rerun it');

    const runtime = runtimeOf(store);
    expect(api.calls.podSendToCalf).toHaveLength(1);
    expect(runtime.composerText).toBe('a draft for the Matriarch');
    expect(runtime.composerError).toBeNull();
    expect(runtime.composerSending).toBe(false);
    expect(api.calls.podSend).toEqual([]);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Criterion 12 — routing mode and unread counts
// ---------------------------------------------------------------------------

describe('routing mode and unread counts (criterion 12)', () => {
  it('reads routingMode once and exposes it unchanged', async () => {
    const api = stubOrcastrateApi({ app: { routingMode: async () => ({ ok: true, value: 'inline' }) } });
    const store = makeStore(api);

    store.start();
    await flush();

    expect(store.getState().routingMode).toBe('inline');
    store.stop();
  });

  it('reads app.routingMode exactly once', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    store.start();
    store.start();
    await flush();

    expect(api.calls.appRoutingMode).toHaveLength(1);
    expect(store.getState().routingMode).toBe('lanes');
    store.stop();
  });

  it('counts events for a backgrounded Pod and never for the active one', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    store.actions.setActivePod('pod-other');

    api.emit.podEvent({ podId: POD, events: range(1, 4) });
    expect(runtimeOf(store).unreadEventCount).toBe(4);

    store.actions.setActivePod(POD);
    expect(runtimeOf(store).unreadEventCount).toBe(0);

    api.emit.podEvent({ podId: POD, events: range(5, 6) });
    expect(runtimeOf(store).unreadEventCount).toBe(0);
    store.stop();
  });

  it('counts lane events only for lanes that are not on screen in either pane', () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);
    store.start();
    store.actions.setActivePod(POD);
    withLanes(store, api, [MATRIARCH, CALF_A]);

    api.emit.podEvent({ podId: POD, events: [ev(1, 'lane-a'), ev(2, 'lane-matriarch')] });

    expect(runtimeOf(store).laneUnread['lane-a']).toBe(1);
    expect(runtimeOf(store).laneUnread['lane-matriarch'] ?? 0).toBe(0);

    // Opening lane-a in the FOLLOWER pane clears it — being on screen is what
    // "read" means now, and the primary pane never moved off the Matriarch.
    store.actions.showLane(POD, 'lane-a');
    expect(runtimeOf(store).laneUnread['lane-a']).toBe(0);
    expect(runtimeOf(store).primaryLaneId).toBe('lane-matriarch');
    store.stop();
  });

  it('does not count backfilled history as unread', async () => {
    const api = stubOrcastrateApi({
      events: {
        read: async (): Promise<IpcResult<ReadEventsResponse>> => ({
          ok: true,
          value: { events: range(1, 5), hasMore: false },
        }),
      },
    });
    const store = makeStore(api);
    store.start();
    store.actions.setActivePod('pod-other');

    await store.actions.loadMoreEvents(POD);

    expect(runtimeOf(store).unreadEventCount).toBe(0);
    expect(runtimeOf(store).transcripts['lane-matriarch']?.events).toHaveLength(5);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Pods: ordering commit, open/close tracking, cwd opacity
// ---------------------------------------------------------------------------

describe('pod actions', () => {
  it('reorderPods assigns dense tabOrder 0..n-1', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    const result = await store.actions.reorderPods(['c', 'a', 'b']);

    expect(result.ok).toBe(true);
    expect(api.calls.podUpdate.map((args) => args[0])).toEqual([
      { podId: 'c', tabOrder: 0 },
      { podId: 'a', tabOrder: 1 },
      { podId: 'b', tabOrder: 2 },
    ]);
  });

  it('reorderPods refetches on failure so the bar cannot keep a rejected order', async () => {
    const api = stubOrcastrateApi();
    const error = ipcError('CONFLICT', 'stale order');
    api.failInvoke('podUpdate', error);
    const store = makeStore(api);

    const result = await store.actions.reorderPods(['a', 'b']);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(error);
    expect(api.calls.podList).toHaveLength(1);
  });

  // -------------------------------------------------------------------------
  // Openness is NOT STORED. Invariant I1 of `contracts/renderer-lifecycle.ts`
  // section 6, asserted against the store, where the field used to live.
  //
  // WHICH BEHAVIOUR MOVED: the deleted `tracks opened across open, close and a
  // beaching` test asserted that `runtime.opened` latched true on open, false
  // on close, false on a beaching and true on reconnect. Every one of those
  // four facts is still asserted — but on the POD ROW's `status`, which is now
  // the only field that carries them, and the derivation from that field to
  // `PodTabVm.opened` is pinned in `workspace-provider.test.tsx` (I2-I5, I7).
  // Nothing is dropped; the same four transitions are read off their real
  // owner. The tri-state `OpenedKnowledge` was never implemented.
  // -------------------------------------------------------------------------

  it('never stores openness: the runtime record carries no `opened` property', () => {
    const runtime = newRuntime('idle', null);

    // The property NAME, not its value — so the deletion cannot silently
    // regress into a re-added convenience field with a plausible default.
    expect(Object.keys(runtime)).not.toContain('opened');
    expect('opened' in runtime).toBe(false);
    expect(Object.keys(runtime).some((key) => key.toLowerCase().includes('open'))).toBe(false);
  });

  it('carries openness on the Pod row across open, close and a beaching', async () => {
    // `makeStubPods()` is two Pods on OPPOSITE sides of the derivation, so no
    // single constant can satisfy this walk.
    const seeded = makeStubPods();
    const api = stubOrcastrateApi({
      pods: { list: async (): Promise<IpcResult<Pod[]>> => ({ ok: true, value: seeded }) },
    });
    const store = makeStore(api);
    store.start();
    await flush();

    const statusOf = (id: string = POD): string | undefined =>
      store.getState().pods.find((pod) => pod.id === id)?.status;
    expect(statusOf()).toBe('closed');
    // The other side of the same reply, unaffected by everything below.
    expect(statusOf('pod-2')).toBe('running');

    // OPEN — the reply's status is the whole answer, and no runtime patch
    // accompanies it.
    await store.actions.openPod(POD);
    expect(statusOf()).toBe('running');
    expect('opened' in runtimeOf(store)).toBe(false);

    // CLOSE — `pod:close` returns void; main reports the new status by push,
    // which is the one line in `onPodStatus` that keeps the row in step.
    await store.actions.closePod(POD);
    api.emit.podStatus({ podId: POD, status: 'closed' });
    expect(statusOf()).toBe('closed');

    // BEACHING — the push alone, with no runtime reset behind it.
    await store.actions.openPod(POD);
    expect(statusOf()).toBe('running');
    api.emit.podStatus({ podId: POD, status: 'beached', exitCode: 1 });
    expect(statusOf()).toBe('beached');
    expect('opened' in runtimeOf(store)).toBe(false);

    // RECONNECT — the reply's status again, and nothing else.
    await store.actions.reconnectPod(POD);
    expect(statusOf()).toBe('running');
    store.stop();
  });

  it('passes cwd through as an opaque string, exactly as pickDirectory gave it', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    const picked = await store.actions.pickDirectory();
    expect(picked.ok).toBe(true);
    if (!picked.ok) return;
    const cwd = picked.value.path ?? '';

    await store.actions.createPod({ title: 'New', cwd, permissionMode: 'acceptEdits' });

    const createArgs = api.calls.podCreate[0]?.[0] as { cwd: string } | undefined;
    expect(createArgs?.cwd).toBe('/stub/workspace');
  });

  it('treats a cancelled directory pick as success, not failure', async () => {
    const api = stubOrcastrateApi({
      dialog: { pickDirectory: async () => ({ ok: true, value: { path: null } }) },
    });
    const store = makeStore(api);

    const result = await store.actions.pickDirectory();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.path).toBeNull();
  });

  it('activates the leftmost Pod on the first list and never steals the choice later', async () => {
    const pods: Pod[] = [
      makeStubPod({ id: 'second', tabOrder: 1 }),
      makeStubPod({ id: 'first', tabOrder: 0 }),
    ];
    const api = stubOrcastrateApi({ pods: { list: async () => ({ ok: true, value: pods }) } });
    const store = makeStore(api);

    store.start();
    await flush();
    expect(store.getState().activePodId).toBe('first');

    store.actions.setActivePod('second');
    await store.actions.refreshPods();
    expect(store.getState().activePodId).toBe('second');
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Pod lifecycle amendments (`contracts/pod-deletion.ts` section 4)
// ---------------------------------------------------------------------------

describe('createPod creates the ROW and stops there', () => {
  it('records exactly one invocation, pods.create, and zero pods.open', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    const result = await store.actions.createPod({
      title: 'New',
      cwd: '/stub/workspace',
      permissionMode: 'default',
    });

    expect(result.ok).toBe(true);
    expect(api.calls.podCreate).toHaveLength(1);
    // THE WHOLE POINT: no open. Against the pre-change store this line failed
    // with `[['pod-1']]`, because `createPod` invoked both.
    expect(api.calls.podOpen).toEqual([]);
    // And `pods.create` is the ONLY Pod channel touched — the two reads that
    // follow (`lanes.list`, `events.read`) belong to activating the new Pod,
    // which `setActivePod` has always done and which touches no Pod channel.
    const podChannels = (Object.keys(api.calls) as InvokeChannelKey[]).filter(
      (key) => key.startsWith('pod') && api.calls[key].length > 0,
    );
    expect(podChannels).toEqual(['podCreate']);
  });

  it('leaves the row in place with the status main returned', async () => {
    const api = stubOrcastrateApi();
    const store = makeStore(api);

    await store.actions.createPod({
      title: 'New',
      cwd: '/stub/workspace',
      permissionMode: 'default',
    });

    // `makeStubPod` defaults to 'closed'; the row carries what main said and
    // nothing optimistic.
    expect(store.getState().pods.map((pod) => pod.status)).toEqual(['closed']);
    expect(store.getState().activePodId).toBe(POD);
  });
});

describe('deletePod takes a request and reports a result', () => {
  function podStore(): { api: StubOrcastrateApi; store: WorkspaceStateStore } {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [makeStubPod({ id: POD })] }) },
    });
    const store = makeStore(api);
    store.start();
    return { api, store };
  }

  it('sends the whole DeletePodRequest, deleteSession included', async () => {
    const { api, store } = podStore();
    await flush();

    await store.actions.deletePod({ podId: POD, deleteSession: true });

    expect(api.calls.podDelete).toEqual([[{ podId: POD, deleteSession: true }]]);
  });

  it('resolves the PodDeletionResult rather than void', async () => {
    const { store } = podStore();
    await flush();

    const result = await store.actions.deletePod({ podId: POD, deleteSession: true });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      podId: POD,
      podDeleted: true,
      session: 'trashed',
      sessionError: null,
    });
  });

  it("clears the row, the runtime and activePodId even when session is 'failed'", async () => {
    const api = stubOrcastrateApi({
      pods: {
        list: async () => ({ ok: true, value: [makeStubPod({ id: POD })] }),
        delete: async (req) => ({
          ok: true,
          value: {
            podId: req.podId,
            podDeleted: true as const,
            session: 'failed' as const,
            sessionError: 'EPERM: operation not permitted',
          },
        }),
      },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    expect(store.getState().activePodId).toBe(POD);
    expect(store.getState().pods.map((pod) => pod.id)).toEqual([POD]);

    const result = await store.actions.deletePod({ podId: POD, deleteSession: true });

    // The session file survived and the Pod did not. A row left on screen
    // because a FILE could not be binned would tell the user the opposite of
    // what happened.
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.session).toBe('failed');
    expect(store.getState().pods).toEqual([]);
    expect(store.getState().runtimes[POD]).toBeUndefined();
    expect(store.getState().activePodId).toBeNull();
    store.stop();
  });

  it('leaves everything in place when the delete itself failed', async () => {
    const { api, store } = podStore();
    await flush();
    api.failInvoke('podDelete', ipcError('NOT_FOUND', 'no such Pod'));

    const result = await store.actions.deletePod({ podId: POD, deleteSession: false });

    expect(result.ok).toBe(false);
    expect(store.getState().pods.map((pod) => pod.id)).toEqual([POD]);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// The startup slash-command pull
// ---------------------------------------------------------------------------

function slashCommand(name: string): SlashCommandInfo {
  return { name, description: `${name} command`, argumentHint: '', aliases: [] };
}

type CommandsAnswer = IpcResult<SlashCommandInfo[]>;

/**
 * A stub listing `makeStubPods()` whose `pods.commands` answers are held by
 * the test, one `Deferred` per Pod, created when that Pod's pull is sent. The
 * stub's own `pods.commands` is still called first, so `calls.podCommands`
 * keeps recording every pull.
 */
function heldCommandsApi(): {
  api: StubOrcastrateApi;
  held: Map<string, Deferred<CommandsAnswer>>;
} {
  const api = stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: makeStubPods() }) },
  });
  const held = new Map<string, Deferred<CommandsAnswer>>();
  const recorded = api.pods.commands;
  api.pods.commands = (podId) => {
    void recorded(podId);
    const answer = deferred<CommandsAnswer>();
    held.set(podId, answer);
    return answer.promise;
  };
  return { api, held };
}

/** Holds `pods.list` too, so a push can be emitted before any pull is sent. */
function heldListApi(): {
  api: StubOrcastrateApi;
  held: Map<string, Deferred<CommandsAnswer>>;
  list: Deferred<IpcResult<Pod[]>>;
} {
  const { api, held } = heldCommandsApi();
  const list = deferred<IpcResult<Pod[]>>();
  api.pods.list = () => list.promise;
  return { api, held, list };
}

function heldFor(
  held: Map<string, Deferred<CommandsAnswer>>,
  podId: string,
): Deferred<CommandsAnswer> {
  const answer = held.get(podId);
  if (answer === undefined) throw new Error(`no pods.commands pull was sent for ${podId}`);
  return answer;
}

function slashCommandsOf(store: WorkspaceStateStore, podId: string): readonly SlashCommandInfo[] {
  const runtime = store.getState().runtimes[podId];
  if (runtime === undefined) throw new Error(`expected a runtime for ${podId}`);
  return runtime.slashCommands;
}

describe('the startup slash-command pull', () => {
  it('pulls once for each Pod the first successful pods.list returns, with the bare id', async () => {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: makeStubPods() }) },
    });
    const store = makeStore(api);

    store.start();
    await flush();

    expect(api.calls.podCommands).toEqual([['pod-1'], ['pod-2']]);
    store.stop();
  });

  it('pulls nothing when pods.list fails during start', async () => {
    const api = stubOrcastrateApi();
    api.failInvoke('podList', ipcError('IO', 'pod list failed'));
    const store = makeStore(api);

    store.start();
    await flush();

    expect(store.getState().podsPhase).toBe('error');
    expect(api.calls.podCommands).toEqual([]);
    store.stop();
  });

  it('issues every Pod pull before any of them answers', async () => {
    const { api, held } = heldCommandsApi();
    const store = makeStore(api);

    store.start();
    await flush();

    // Neither answer has been released, so a pull that waited on the one
    // before it would leave only one call here.
    expect(api.calls.podCommands).toEqual([['pod-1'], ['pod-2']]);

    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    heldFor(held, 'pod-2').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('issues no pull on a Pod switch', async () => {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: makeStubPods() }) },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    expect(api.calls.podCommands).toHaveLength(2);

    store.actions.setActivePod('pod-2');
    store.actions.setActivePod('pod-1');
    await flush();

    expect(api.calls.podCommands).toHaveLength(2);
    store.stop();
  });

  it('issues no pull on a later refreshPods', async () => {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: makeStubPods() }) },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    expect(api.calls.podCommands).toHaveLength(2);

    await store.actions.refreshPods();
    await flush();

    expect(api.calls.podCommands).toHaveLength(2);
    store.stop();
  });

  it("makes a non-empty answer the Pod's list, as the very array delivered", async () => {
    const pulled = [slashCommand('review'), slashCommand('compact')];
    const api = stubOrcastrateApi({
      pods: {
        list: async () => ({ ok: true, value: makeStubPods() }),
        commands: async (podId) => ({ ok: true, value: podId === 'pod-2' ? pulled : [] }),
      },
    });
    const store = makeStore(api);

    store.start();
    await flush();

    expect(store.getState().runtimes['pod-2']?.slashCommands).toBe(pulled);
    store.stop();
  });

  it('commits no state for an empty answer to a Pod whose list is already empty', async () => {
    const { api, held } = heldCommandsApi();
    const store = makeStore(api);
    store.start();
    await flush();
    expect(slashCommandsOf(store, 'pod-1')).toBe(NO_SLASH_COMMANDS);

    const before = store.getState();
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();

    expect(store.getState()).toBe(before);
    heldFor(held, 'pod-2').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('replaces a list pushed before the pull was sent with NO_SLASH_COMMANDS on an empty answer', async () => {
    const { api, held, list } = heldListApi();
    const store = makeStore(api);
    store.start();

    const pushed = [slashCommand('review')];
    api.emit.podCommands({ podId: 'pod-2', commands: pushed });
    expect(slashCommandsOf(store, 'pod-2')).toBe(pushed);

    list.resolve({ ok: true, value: makeStubPods() });
    await flush();
    heldFor(held, 'pod-2').resolve({ ok: true, value: [] });
    await flush();

    expect(slashCommandsOf(store, 'pod-2')).toBe(NO_SLASH_COMMANDS);
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('keeps a push that lands while the pull is in flight, and drops the answer', async () => {
    const { api, held } = heldCommandsApi();
    const store = makeStore(api);
    store.start();
    await flush();
    expect(api.calls.podCommands).toContainEqual(['pod-2']);

    const pushed = [slashCommand('review')];
    api.emit.podCommands({ podId: 'pod-2', commands: pushed });
    heldFor(held, 'pod-2').resolve({ ok: true, value: [slashCommand('stale')] });
    await flush();

    expect(slashCommandsOf(store, 'pod-2')).toBe(pushed);
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('applies the answer when the only push for that Pod landed before the pull was sent', async () => {
    const { api, held, list } = heldListApi();
    const store = makeStore(api);
    store.start();

    api.emit.podCommands({ podId: 'pod-2', commands: [slashCommand('early')] });
    list.resolve({ ok: true, value: makeStubPods() });
    await flush();

    const pulled = [slashCommand('review'), slashCommand('compact')];
    heldFor(held, 'pod-2').resolve({ ok: true, value: pulled });
    await flush();

    expect(slashCommandsOf(store, 'pod-2')).toBe(pulled);
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it("does not drop one Pod's answer for a push to another Pod", async () => {
    const { api, held } = heldCommandsApi();
    const store = makeStore(api);
    store.start();
    await flush();

    api.emit.podCommands({ podId: 'pod-1', commands: [slashCommand('other')] });
    const pulled = [slashCommand('review')];
    heldFor(held, 'pod-2').resolve({ ok: true, value: pulled });
    await flush();

    expect(slashCommandsOf(store, 'pod-2')).toBe(pulled);
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('commits no state when a pull fails through failInvoke', async () => {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: makeStubPods() }) },
    });
    api.failInvoke('podCommands', ipcError('IO', 'commands pull failed'));
    const store = makeStore(api);
    // Released only once the state to compare against has been captured.
    const gate = deferred<void>();
    const failing = api.pods.commands;
    api.pods.commands = async (podId) => {
      const result = await failing(podId);
      await gate.promise;
      return result;
    };
    store.start();
    await flush();
    expect(api.calls.podCommands).toHaveLength(2);

    const before = store.getState();
    gate.resolve();
    await flush();

    expect(store.getState()).toBe(before);
    store.stop();
  });

  it('commits no state when a held pull answers { ok: false }', async () => {
    const { api, held } = heldCommandsApi();
    const store = makeStore(api);
    store.start();
    await flush();

    const before = store.getState();
    const error = ipcError('NOT_FOUND', 'no such Pod');
    heldFor(held, 'pod-1').resolve({ ok: false, error });
    heldFor(held, 'pod-2').resolve({ ok: false, error });
    await flush();

    expect(store.getState()).toBe(before);
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Runtime writes for a deleted Pod
// ---------------------------------------------------------------------------

describe('runtime writes for a deleted Pod', () => {
  async function startedWithPods(): Promise<{
    api: StubOrcastrateApi;
    held: Map<string, Deferred<CommandsAnswer>>;
    store: WorkspaceStateStore;
  }> {
    const { api, held } = heldCommandsApi();
    const store = makeStore(api);
    store.start();
    await flush();
    return { api, held, store };
  }

  const GONE = 'pod-2';

  it('drops a pull answer that resolves after the Pod was deleted', async () => {
    const { held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });

    heldFor(held, GONE).resolve({ ok: true, value: [slashCommand('late')] });
    await flush();

    expect(store.getState().runtimes[GONE]).toBeUndefined();
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('drops a podCommands push for a deleted Pod and notifies no listener', async () => {
    const { api, held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });
    let notified = 0;
    store.subscribe(() => {
      notified += 1;
    });
    const before = store.getState();

    api.emit.podCommands({ podId: GONE, commands: [slashCommand('late')] });

    expect(store.getState().runtimes[GONE]).toBeUndefined();
    expect(store.getState()).toBe(before);
    expect(notified).toBe(0);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('drops a laneChanged push for a deleted Pod', async () => {
    const { api, held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });

    api.emit.laneChanged({ podId: GONE, lanes: [makeStubLane({ id: 'lane-x', podId: GONE })] });

    expect(store.getState().runtimes[GONE]).toBeUndefined();
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('drops permissionRequested and permissionResolved pushes for a deleted Pod', async () => {
    const { api, held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });

    api.emit.permissionRequested({
      podId: GONE,
      laneId: 'lane-x',
      requestId: 'req-late',
      toolName: 'Bash',
      input: { command: 'ls' },
    });
    expect(store.getState().runtimes[GONE]).toBeUndefined();

    api.emit.permissionResolved({ podId: GONE, requestId: 'req-late', outcome: 'aborted' });
    expect(store.getState().runtimes[GONE]).toBeUndefined();
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('still creates the record for a Pod that never had one and was never deleted', async () => {
    const { api, held, store } = await startedWithPods();
    const pushed = [slashCommand('fresh')];

    api.emit.podCommands({ podId: 'pod-9', commands: pushed });

    expect(store.getState().runtimes['pod-9']?.slashCommands).toBe(pushed);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('keeps taking pushes for other Pods after one Pod is deleted', async () => {
    const { api, held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });
    const pushed = [slashCommand('other')];

    api.emit.podCommands({ podId: 'pod-1', commands: pushed });

    expect(slashCommandsOf(store, 'pod-1')).toBe(pushed);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('still takes pushes for a Pod whose delete failed', async () => {
    const { api, held, store } = await startedWithPods();
    api.failInvoke('podDelete', ipcError('NOT_FOUND', 'no such Pod'));

    const result = await store.actions.deletePod({ podId: GONE, deleteSession: false });
    expect(result.ok).toBe(false);
    const pushed = [slashCommand('still-here')];
    api.emit.podCommands({ podId: GONE, commands: pushed });

    expect(slashCommandsOf(store, GONE)).toBe(pushed);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  /** The `lanes.list` and `events.read` calls the stub recorded for one Pod. */
  function readsFor(api: StubOrcastrateApi, podId: string): { lanes: number; events: number } {
    return {
      lanes: api.calls.laneList.filter((args) => args[0] === podId).length,
      events: api.calls.eventsRead.filter((args) => {
        const req = args[0] as { podId?: string } | undefined;
        return req?.podId === podId;
      }).length,
    };
  }

  it('setActivePod for a deleted Pod leaves the active Pod where it was', async () => {
    const { held, store } = await startedWithPods();
    const active = store.getState().activePodId;
    expect(active).not.toBeNull();
    expect(active).not.toBe(GONE);
    await store.actions.deletePod({ podId: GONE, deleteSession: false });

    store.actions.setActivePod(GONE);

    expect(store.getState().activePodId).toBe(active);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('setActivePod for a deleted Pod issues no lanes.list and no events.read', async () => {
    const { api, held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });
    const before = readsFor(api, GONE);

    store.actions.setActivePod(GONE);
    await flush();

    expect(readsFor(api, GONE)).toEqual(before);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('still activates a Pod whose delete failed', async () => {
    const { api, held, store } = await startedWithPods();
    api.failInvoke('podDelete', ipcError('NOT_FOUND', 'no such Pod'));
    const result = await store.actions.deletePod({ podId: GONE, deleteSession: false });
    expect(result.ok).toBe(false);

    store.actions.setActivePod(GONE);

    expect(store.getState().activePodId).toBe(GONE);
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });

  it('setActivePod(null) still clears the active Pod after a delete', async () => {
    const { held, store } = await startedWithPods();
    await store.actions.deletePod({ podId: GONE, deleteSession: false });
    expect(store.getState().activePodId).not.toBeNull();

    store.actions.setActivePod(null);

    expect(store.getState().activePodId).toBeNull();
    heldFor(held, GONE).resolve({ ok: true, value: [] });
    heldFor(held, 'pod-1').resolve({ ok: true, value: [] });
    await flush();
    store.stop();
  });
});

// ---------------------------------------------------------------------------
// Pod-row writes for a deleted Pod
// ---------------------------------------------------------------------------

describe('Pod-row writes for a deleted Pod', () => {
  const ROW_1 = makeStubPod({ id: 'pod-1', title: 'One', tabOrder: 0 });
  const ROW_2 = makeStubPod({ id: 'pod-2', title: 'Two', tabOrder: 1 });
  const ROW_3 = makeStubPod({ id: 'pod-3', title: 'Three', tabOrder: 2 });

  /**
   * A store started on `ROW_1..3`, whose first `pods.list` answers at once and
   * whose second is held by the test. Startup makes `pod-1` the active Pod.
   */
  async function startedWithHeldRefresh(): Promise<{
    store: WorkspaceStateStore;
    list: Deferred<IpcResult<Pod[]>>;
  }> {
    const list = deferred<IpcResult<Pod[]>>();
    let listCalls = 0;
    const api = stubOrcastrateApi({
      pods: {
        list: () => {
          listCalls += 1;
          return listCalls === 1
            ? Promise.resolve({ ok: true, value: [ROW_1, ROW_2, ROW_3] })
            : list.promise;
        },
      },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    expect(store.getState().activePodId).toBe('pod-1');
    return { store, list };
  }

  it('drops a deleted Pod from a pods.list answer requested before the delete, in state and in the resolved value', async () => {
    const { store, list } = await startedWithHeldRefresh();

    // Requested before the delete; its answer is held until after it.
    const refreshing = store.actions.refreshPods();
    const deleted = await store.actions.deletePod({ podId: 'pod-2', deleteSession: false });
    expect(deleted.ok).toBe(true);

    list.resolve({ ok: true, value: [ROW_1, ROW_2, ROW_3] });
    const refreshed = await refreshing;

    expect(store.getState().pods).toEqual([ROW_1, ROW_3]);
    expect(refreshed).toEqual({ ok: true, value: [ROW_1, ROW_3] });
    store.stop();
  });

  it('opens the first listed Pod that was not deleted when the deleted active Pod is listed first in tab order', async () => {
    const { store, list } = await startedWithHeldRefresh();

    const refreshing = store.actions.refreshPods();
    // Deleting the active Pod leaves nothing selected.
    const deleted = await store.actions.deletePod({ podId: 'pod-1', deleteSession: false });
    expect(deleted.ok).toBe(true);
    expect(store.getState().activePodId).toBeNull();

    // Array order differs from tab order: `pod-1` is first by `tabOrder`, and
    // `pod-2` is the first listed Pod that was not deleted.
    list.resolve({ ok: true, value: [ROW_3, ROW_1, ROW_2] });
    await refreshing;

    expect(store.getState().activePodId).toBe('pod-2');
    store.stop();
  });

  /** A store started on `makeStubPods()` whose `pods.reconnect` answer is held. */
  async function startedWithHeldReconnect(): Promise<{
    api: StubOrcastrateApi;
    store: WorkspaceStateStore;
    reconnect: Deferred<IpcResult<Pod>>;
  }> {
    const reconnect = deferred<IpcResult<Pod>>();
    const api = stubOrcastrateApi({
      pods: {
        list: async () => ({ ok: true, value: makeStubPods() }),
        reconnect: () => reconnect.promise,
      },
    });
    const store = makeStore(api);
    store.start();
    await flush();
    return { api, store, reconnect };
  }

  it('keeps a Pod deleted while its pods.reconnect was pending out of the list once the reconnect resolves', async () => {
    const { store, reconnect } = await startedWithHeldReconnect();

    const pending = store.actions.reconnectPod('pod-2');
    await flush();
    const deleted = await store.actions.deletePod({ podId: 'pod-2', deleteSession: false });
    expect(deleted.ok).toBe(true);

    const resolved = makeStubPod({ id: 'pod-2', status: 'running' });
    reconnect.resolve({ ok: true, value: resolved });
    const result = await pending;

    expect(store.getState().pods.some((pod) => pod.id === 'pod-2')).toBe(false);
    // The answer itself resolves unchanged.
    expect(result).toEqual({ ok: true, value: resolved });
    store.stop();
  });

  it('applies a held pods.reconnect answer for a Pod whose delete failed (near miss)', async () => {
    const { api, store, reconnect } = await startedWithHeldReconnect();
    api.failInvoke('podDelete', ipcError('NOT_FOUND', 'no such Pod'));

    const pending = store.actions.reconnectPod('pod-2');
    await flush();
    const deleted = await store.actions.deletePod({ podId: 'pod-2', deleteSession: false });
    expect(deleted.ok).toBe(false);

    const resolved = makeStubPod({ id: 'pod-2', title: 'Reconnected', status: 'running' });
    reconnect.resolve({ ok: true, value: resolved });
    await pending;

    expect(store.getState().pods).toContain(resolved);
    store.stop();
  });

  it('keeps a Pod deleted while its pods.update was pending out of the list once the update resolves', async () => {
    const update = deferred<IpcResult<Pod>>();
    const api = stubOrcastrateApi({
      pods: {
        list: async () => ({ ok: true, value: makeStubPods() }),
        update: () => update.promise,
      },
    });
    const store = makeStore(api);
    store.start();
    await flush();

    const pending = store.actions.updatePod({ podId: 'pod-2', title: 'Renamed' });
    await flush();
    const deleted = await store.actions.deletePod({ podId: 'pod-2', deleteSession: false });
    expect(deleted.ok).toBe(true);

    update.resolve({ ok: true, value: makeStubPod({ id: 'pod-2', title: 'Renamed' }) });
    await pending;

    expect(store.getState().pods.some((pod) => pod.id === 'pod-2')).toBe(false);
    store.stop();
  });
});
