// @vitest-environment jsdom

/**
 * THE `/clear` CUT'S SCAN CACHE, counted.
 *
 * `latestClearSeqOf` reads each lane's latest `/clear` from a cache keyed by
 * that lane's stored `events` array, by identity, and runs
 * `conversationBoundaryOf` over a lane only when its array is new. The store
 * replaces a lane's array whenever that lane changes and never mutates one in
 * place, so a commit that touches no transcript scans nothing and a push onto
 * one lane rescans that lane alone. `deriveTranscripts` likewise reuses a
 * lane's filtered array while the stored array and the cut are unchanged.
 *
 * The count is taken through a spy on `conversationBoundaryOf` that keeps the
 * real implementation. Only a probe of `usePodSession()` is mounted: the
 * transcript rows call `conversationBoundaryOf` themselves, so mounting them
 * would put their calls in the count.
 */

import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from '@testing-library/react';

import { CONVERSATION_CLEARED_SUBTYPE } from '@shared/conversation-boundary';
import type { Lane, LaneId, NormalizedEvent, Pod } from '@shared/contracts/events';
import type { IpcResult, ReadEventsResponse } from '@shared/contracts/ipc';

import type { PodSessionView, WorkspaceActions } from '../contracts/renderer-state';
import {
  makeStubLane,
  makeStubPod,
  registerWorkspaceProvider,
  renderWithWorkspace,
  resetWorkspaceProvider,
  stubOrcastrateApi,
  type StubOrcastrateApi,
} from '../test-utils';
import { conversationBoundaryOf } from '../transcript/transcript-filter';

import { usePodSession, useWorkspaceActions, WorkspaceProvider } from './workspace-provider';

vi.mock('../transcript/transcript-filter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../transcript/transcript-filter')>();
  return { ...actual, conversationBoundaryOf: vi.fn(actual.conversationBoundaryOf) };
});

/** Every call the provider makes to `conversationBoundaryOf`, real result kept. */
const boundarySpy = vi.mocked(conversationBoundaryOf);

const POD = 'pod-1';
const MATRIARCH = 'lane-matriarch';
const CALF_A = 'lane-a';
const CALF_B = 'lane-b';
const LANES: readonly LaneId[] = [MATRIARCH, CALF_A, CALF_B];

beforeAll(() => registerWorkspaceProvider(WorkspaceProvider));
afterAll(() => resetWorkspaceProvider());

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** An ordinary conversation event. */
function text(seq: number, laneId: LaneId = MATRIARCH): NormalizedEvent {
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

/** A `/clear` boundary on the Matriarch lane, both carriers stamped. */
function clearAt(seq: number): NormalizedEvent {
  return {
    id: seq,
    podId: POD,
    laneId: MATRIARCH,
    seq,
    type: 'system',
    payload: {
      type: 'system',
      subtype: CONVERSATION_CLEARED_SUBTYPE,
      data: { subtypeMarker: CONVERSATION_CLEARED_SUBTYPE },
    },
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

/** The Matriarch running, both Calves ended: the elapsed clock ticks. */
const LANE_ROWS: Lane[] = [
  makeStubLane({ id: MATRIARCH, status: 'running', endedAt: null }),
  makeStubLane({
    id: CALF_A,
    kind: 'calf',
    parentLaneId: MATRIARCH,
    depth: 1,
    status: 'done',
    endedAt: '2026-01-01T00:01:00.000Z',
  }),
  makeStubLane({
    id: CALF_B,
    kind: 'calf',
    parentLaneId: MATRIARCH,
    depth: 1,
    status: 'done',
    endedAt: '2026-01-01T00:01:00.000Z',
  }),
];

/** The latest `usePodSession()` and actions the probe rendered with. */
let session: PodSessionView | undefined;
let actions: WorkspaceActions | undefined;

/** Reads the session and nothing else: no transcript row is ever mounted. */
function SessionProbe(): ReactNode {
  session = usePodSession();
  actions = useWorkspaceActions();
  return null;
}

function currentSession(): PodSessionView {
  if (session === undefined) throw new Error('the probe has rendered no Pod session');
  return session;
}

function currentActions(): WorkspaceActions {
  if (actions === undefined) throw new Error('the probe has rendered no workspace actions');
  return actions;
}

/** One lane's derived `seq` list, or `undefined` when it holds no transcript. */
function laneSeqs(laneId: LaneId): number[] | undefined {
  return currentSession().transcripts[laneId]?.events.map((event) => event.seq);
}

/** The Matriarch row's elapsed time, as the lane rail derives it. */
function matriarchElapsedMs(): number {
  const row = currentSession().lanes.value.find((candidate) => candidate.lane.id === MATRIARCH);
  if (row === undefined) throw new Error(`the lane rail holds no row for ${MATRIARCH}`);
  return row.elapsedMs;
}

/** A provider whose active Pod lists `LANE_ROWS` and backfills `events` in one page. */
async function mountWithBackfill(events: NormalizedEvent[]): Promise<StubOrcastrateApi> {
  const api = stubOrcastrateApi({
    pods: {
      list: async (): Promise<IpcResult<Pod[]>> => ({
        ok: true,
        value: [makeStubPod({ id: POD, status: 'running' })],
      }),
    },
    lanes: {
      list: async (): Promise<IpcResult<Lane[]>> => ({ ok: true, value: LANE_ROWS }),
    },
    events: {
      read: async (): Promise<IpcResult<ReadEventsResponse>> => ({
        ok: true,
        value: { events, hasMore: false },
      }),
    },
  });
  await act(async () => {
    renderWithWorkspace(<SessionProbe />, { api });
  });
  await act(async () => {
    await flush();
  });
  return api;
}

beforeEach(() => {
  session = undefined;
  actions = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

// No `/clear`: every lane loaded, across all three.
const NO_CLEAR: NormalizedEvent[] = [text(1), text(2, CALF_A), text(3), text(4, CALF_B), text(5)];

describe('the /clear scan cache', () => {
  it('scans nothing on a commit that changes no transcript', async () => {
    await mountWithBackfill(NO_CLEAR);
    expect(laneSeqs(MATRIARCH)).toEqual([1, 3, 5]);
    expect(laneSeqs(CALF_A)).toEqual([2]);
    expect(laneSeqs(CALF_B)).toEqual([4]);

    boundarySpy.mockClear();
    act(() => {
      currentActions().setComposerText(POD, 'draft');
    });

    // The commit was derived: the composer reads the new text.
    expect(currentSession().composer.text).toBe('draft');
    expect(boundarySpy).toHaveBeenCalledTimes(0);
  });

  it('scans nothing on an elapsed-clock tick while a lane is running', async () => {
    // Only the interval and the clock are faked, so `flush` still resolves.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    await mountWithBackfill(NO_CLEAR);
    expect(laneSeqs(MATRIARCH)).toEqual([1, 3, 5]);
    const before = matriarchElapsedMs();

    boundarySpy.mockClear();
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    // The tick was derived: the running Matriarch's elapsed time moved.
    expect(matriarchElapsedMs()).toBeGreaterThan(before);
    expect(boundarySpy).toHaveBeenCalledTimes(0);
  });

  it('rescans only the lane a live push lands on, once per event of its new array', async () => {
    const api = await mountWithBackfill(NO_CLEAR);
    expect(laneSeqs(CALF_A)).toEqual([2]);

    boundarySpy.mockClear();
    act(() => {
      api.emit.podEvent({ podId: POD, events: [text(6, CALF_A), text(7, CALF_A)] });
    });

    expect(laneSeqs(CALF_A)).toEqual([2, 6, 7]);
    const calfALength = currentSession().transcripts[CALF_A]?.events.length;
    expect(calfALength).toBe(3);
    // Calf A's new array alone: neither the Matriarch nor Calf B is rescanned.
    expect(boundarySpy).toHaveBeenCalledTimes(3);
  });

  it('still moves the cut when a /clear is pushed live onto the Matriarch once the cache is warm', async () => {
    const api = await mountWithBackfill(NO_CLEAR);

    // Warm: a commit that changes no transcript scans nothing.
    boundarySpy.mockClear();
    act(() => {
      currentActions().setComposerText(POD, 'warm');
    });
    expect(boundarySpy).toHaveBeenCalledTimes(0);

    act(() => {
      api.emit.podEvent({ podId: POD, events: [clearAt(6)] });
    });

    // Every lane's earlier events leave: the boundary is the Matriarch's first.
    expect(laneSeqs(MATRIARCH)).toEqual([6]);
    expect(laneSeqs(CALF_A)).toEqual([]);
    expect(laneSeqs(CALF_B)).toEqual([]);
  });
});

describe('the filtered-array cache', () => {
  it('keeps every lane’s cut events array, by identity, across a commit that changes no transcript', async () => {
    await mountWithBackfill([text(1), text(2, CALF_A), clearAt(3), text(4), text(5, CALF_B)]);
    expect(laneSeqs(MATRIARCH)).toEqual([3, 4]);
    expect(laneSeqs(CALF_A)).toEqual([]);
    expect(laneSeqs(CALF_B)).toEqual([5]);

    const before = currentSession();
    act(() => {
      currentActions().setComposerText(POD, 'draft');
    });
    const after = currentSession();

    // The commit was derived: a new session carrying the new text.
    expect(after).not.toBe(before);
    expect(after.composer.text).toBe('draft');
    for (const laneId of LANES) {
      const was = before.transcripts[laneId];
      const now = after.transcripts[laneId];
      if (was === undefined || now === undefined) {
        throw new Error(`no transcript derived for ${laneId}`);
      }
      expect(now.events, `${laneId}'s events array`).toBe(was.events);
    }
  });

  it('filters a lane afresh when the cut moves and its stored array does not', async () => {
    const api = await mountWithBackfill([text(1), clearAt(2), text(3, CALF_B), text(4)]);
    expect(laneSeqs(CALF_B)).toEqual([3]);

    // A later `/clear` on the Matriarch: Calf B's stored array is untouched.
    act(() => {
      api.emit.podEvent({ podId: POD, events: [clearAt(5)] });
    });

    expect(laneSeqs(MATRIARCH)).toEqual([5]);
    expect(laneSeqs(CALF_B)).toEqual([]);
  });
});
