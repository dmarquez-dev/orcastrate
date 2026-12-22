/**
 * BACKWARD BACKFILL, driven over main's real read.
 *
 * Activation opens a Pod on its NEWEST page of events, and each later
 * `loadMoreEvents` asks for the page just below the lowest seq the renderer
 * holds. Two hands decide whether that walk is gap-free and stops at the right
 * place: the renderer picks the bound it sends (`beforeSeq`, the lowest seq any
 * page returned), and main decides what the bound means (exclusive, cut from
 * the newest end, floored at the Pod's latest `/clear` boundary, with `hasMore`
 * reporting rows below the page). An off-by-one on either side skips a row or
 * repeats one.
 *
 * WHY THIS FILE TALKS TO THE REAL `PodManager`. A stub `events.read` written
 * beside the assertion answers what its author believes the bound means, so it
 * agrees with the renderer by construction and cannot stage the disagreement
 * this suite exists to catch. Here the answer comes from a real
 * `PodManager.readEvents` over a migrated in-memory store, reached through the
 * same `requireReadEventsRequest` main's `events.read` handler applies, so a
 * request key the validator drops never reaches the read either.
 *
 * Nothing here renders: the store is driven directly, and the transcript is
 * read off its state. No runner is created, because no Pod is opened; reads
 * need none.
 */

import { afterEach, describe, expect, it } from 'vitest';

import type { EventStore } from '@shared/contracts/event-store';
import type { LaneId, NewEvent, PodId } from '@shared/contracts/events';
import type { IpcError, IpcResult, ReadEventsRequest } from '@shared/contracts/ipc';

import { requireReadEventsRequest } from '../../../../src/main/ipc/validate';
import { createPushes, PodManager, ROUTING_MODE } from '../../../../src/main/pod-manager';
import { openEventStore } from '../../../../src/main/store';
// RELATIVE, NOT `@shared/...`: `hygiene.test.ts` allows a bare `@shared/`
// specifier in this directory only under `@shared/contracts/`, and the marker
// is a runtime value outside it.
import { CONVERSATION_CLEARED_SUBTYPE } from '../../../shared/conversation-boundary';
import { WorkspaceStateStore } from '../state/store';
import { stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils/stub-api';

const AT = '2026-12-22T00:00:00.000Z';
const MATRIARCH_LANE: LaneId = 'lane-matriarch';

interface World {
  store: EventStore;
  manager: PodManager;
  api: StubOrcastrateApi;
  /** Every `events.read` request the renderer sent, in order. */
  reads: ReadEventsRequest[];
  podId: PodId;
}

const worlds: World[] = [];

afterEach(async () => {
  for (const world of worlds) {
    await world.manager.disposeAll();
    world.store.close();
  }
  worlds.length = 0;
});

function toIpcError(err: unknown): IpcError {
  const code = (err as { code?: IpcError['code'] }).code;
  const message = err instanceof Error ? err.message : String(err);
  return { code: code ?? 'INTERNAL', message };
}

async function invoke<T>(run: () => T): Promise<IpcResult<T>> {
  try {
    return { ok: true, value: run() };
  } catch (err) {
    return { ok: false, error: toIpcError(err) };
  }
}

function text(podId: PodId, body: string): NewEvent {
  return {
    podId,
    laneId: MATRIARCH_LANE,
    type: 'assistant_text',
    payload: { type: 'assistant_text', text: body },
    createdAt: AT,
  };
}

/** The router's `/clear` boundary: both carriers hold the cleared marker. */
function clearBoundary(podId: PodId): NewEvent {
  return {
    podId,
    laneId: MATRIARCH_LANE,
    type: 'system',
    payload: {
      type: 'system',
      subtype: CONVERSATION_CLEARED_SUBTYPE,
      data: { subtypeMarker: CONVERSATION_CLEARED_SUBTYPE },
    },
    createdAt: AT,
  };
}

/**
 * One Pod whose Matriarch lane holds seqs 1-10, the `/clear` boundary at seq
 * 4: three rows before it, six after.
 */
function makeWorld(): World {
  const store = openEventStore(':memory:');
  store.migrate();

  const manager = new PodManager({
    store,
    createRunner: () => {
      throw new Error('this suite opens no Pod, so no runner is ever created');
    },
    push: createPushes(() => {}),
    routingMode: ROUTING_MODE,
    newId: ((): (() => string) => {
      let n = 0;
      return () => `generated-${(n += 1)}`;
    })(),
    now: () => AT,
    isDirectory: () => true,
    logger: { warn: () => {}, error: () => {} },
  });

  const pod = manager.createPod({
    title: 'Newest first',
    cwd: '/stub/workspace',
    permissionMode: 'default',
  });
  store.createLane({
    id: MATRIARCH_LANE,
    podId: pod.id,
    kind: 'matriarch',
    toolUseId: null,
    agentId: null,
    parentLaneId: null,
    depth: 0,
    subagentType: null,
    description: null,
  });
  const seqs: number[] = [];
  for (const body of ['a', 'b', 'c']) seqs.push(store.append(text(pod.id, body)).seq);
  const boundarySeq = store.append(clearBoundary(pod.id)).seq;
  seqs.push(boundarySeq);
  for (const body of ['d', 'e', 'f', 'g', 'h', 'i']) seqs.push(store.append(text(pod.id, body)).seq);
  // The fixture is what the assertions below assume, read back off the store.
  expect(seqs).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(boundarySeq).toBe(4);

  const reads: ReadEventsRequest[] = [];
  const api = stubOrcastrateApi({
    lanes: {
      list: async (podId) => invoke(() => manager.listLanes(podId)),
    },
    events: {
      // The composition main's `events.read` handler registers.
      read: async (req) => {
        reads.push(req);
        return invoke(() => manager.readEvents(requireReadEventsRequest(req)));
      },
    },
  });

  const world: World = { store, manager, api, reads, podId: pod.id };
  worlds.push(world);
  return world;
}

/**
 * Waits, one event-loop turn at a time, until the Pod's backfill has settled
 * in `'ready'`. At least one turn always passes first, so the in-flight read's
 * own bookkeeping has finished before the next call is made. Bounded, so a
 * backfill that never settles fails here rather than hanging.
 */
async function backfillReady(store: WorkspaceStateStore, podId: PodId): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (store.getState().runtimes[podId]?.backfill.phase === 'ready') return;
  }
  throw new Error(`the backfill for ${podId} never reached 'ready'`);
}

function matriarchSeqs(store: WorkspaceStateStore, podId: PodId): number[] {
  return (store.getState().runtimes[podId]?.transcripts[MATRIARCH_LANE]?.events ?? []).map(
    (event) => event.seq,
  );
}

function backfillOf(store: WorkspaceStateStore, podId: PodId) {
  const runtime = store.getState().runtimes[podId];
  if (runtime === undefined) throw new Error(`expected a runtime for ${podId}`);
  return runtime.backfill;
}

describe('backward backfill over the real events.read', () => {
  it('opens on the newest page, pages down to the /clear boundary with no gap and no repeat, and then reads no more', async () => {
    const { api, reads, podId } = makeWorld();
    const store = new WorkspaceStateStore(api, { now: () => AT, pageSize: 3 });

    store.actions.setActivePod(podId);
    await backfillReady(store, podId);

    // Activation shows the newest page, not the oldest rows after the boundary.
    expect(matriarchSeqs(store, podId)).toEqual([8, 9, 10]);
    expect(backfillOf(store, podId).hasMore).toBe(true);

    await store.actions.loadMoreEvents(podId);
    await store.actions.loadMoreEvents(podId);

    // The boundary included, nothing below it, each seq once.
    expect(matriarchSeqs(store, podId)).toEqual([4, 5, 6, 7, 8, 9, 10]);

    expect(backfillOf(store, podId).hasMore).toBe(false);
    const readsAtExhaustion = reads.length;
    expect((await store.actions.loadMoreEvents(podId)).ok).toBe(true);
    expect(reads).toHaveLength(readsAtExhaustion);
  });
});
