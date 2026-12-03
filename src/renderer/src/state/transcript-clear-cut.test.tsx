// @vitest-environment jsdom

/**
 * THE `/clear` CUT, as React sees it through `usePodSession().transcripts`.
 *
 * The rule (`TranscriptView` in `contracts/renderer-state.ts`): the active
 * Pod's transcripts start at its latest LOADED `/clear` boundary — the
 * greatest `seq`, across every lane, of an event `conversationBoundaryOf`
 * reads as `CONVERSATION_CLEARED_SUBTYPE` — and every lane keeps only its
 * events at or after that `seq`. A `/compact` boundary hides nothing. The cut
 * is derived on read, so a `/clear` that arrives by live push hides what the
 * backfill had already loaded.
 *
 * Both markers are imported from their one shared definition, never quoted.
 */

import type { ReactNode } from 'react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';

import {
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
  type ConversationBoundarySubtype,
} from '@shared/conversation-boundary';
import type { LaneId, NormalizedEvent, Pod } from '@shared/contracts/events';
import type { IpcResult, ReadEventsResponse } from '@shared/contracts/ipc';

import {
  makeStubPod,
  registerWorkspaceProvider,
  renderWithWorkspace,
  resetWorkspaceProvider,
  stubOrcastrateApi,
  type StubOrcastrateApi,
} from '../test-utils';

import { usePodSession, WorkspaceProvider } from './workspace-provider';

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

/** A boundary event in the shape the lane router stores: both carriers stamped. */
function boundary(seq: number, marker: ConversationBoundarySubtype): NormalizedEvent {
  return {
    id: seq,
    podId: POD,
    laneId: MATRIARCH,
    seq,
    type: 'system',
    payload: { type: 'system', subtype: marker, data: { subtypeMarker: marker } },
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

const clearAt = (seq: number): NormalizedEvent => boundary(seq, CONVERSATION_CLEARED_SUBTYPE);
const compactAt = (seq: number): NormalizedEvent => boundary(seq, CONVERSATION_COMPACTED_SUBTYPE);

/** Each lane as `laneId:seq,seq`, or `laneId:none` when it holds no transcript. */
function TranscriptsProbe(): ReactNode {
  const session = usePodSession();
  return (
    <div data-testid="transcripts">
      {LANES.map((laneId) => {
        const view = session?.transcripts[laneId];
        return `${laneId}:${view === undefined ? 'none' : view.events.map((e) => e.seq).join(',')}`;
      }).join('|')}
    </div>
  );
}

/** The probe's text for one lane: its `seq` list, or `none`. */
function laneSeqs(laneId: LaneId): string {
  const all = screen.getByTestId('transcripts').textContent ?? '';
  const row = all.split('|').find((part) => part.startsWith(`${laneId}:`));
  if (row === undefined) throw new Error(`the probe rendered no row for ${laneId}`);
  return row.slice(laneId.length + 1);
}

/** The Matriarch's first event as the provider derives it. */
let firstMatriarchEvent: NormalizedEvent | undefined;
function FirstEventProbe(): ReactNode {
  firstMatriarchEvent = usePodSession()?.transcripts[MATRIARCH]?.events[0];
  return <TranscriptsProbe />;
}

/** A provider whose active Pod backfills `events` in one page. */
async function mountWithBackfill(events: NormalizedEvent[]): Promise<StubOrcastrateApi> {
  const api = stubOrcastrateApi({
    pods: {
      list: async (): Promise<IpcResult<Pod[]>> => ({
        ok: true,
        value: [makeStubPod({ id: POD, status: 'idle' })],
      }),
    },
    events: {
      read: async (): Promise<IpcResult<ReadEventsResponse>> => ({
        ok: true,
        value: { events, hasMore: false },
      }),
    },
  });
  await act(async () => {
    renderWithWorkspace(<FirstEventProbe />, { api });
  });
  await act(async () => {
    await flush();
  });
  return api;
}

describe('the /clear cut', () => {
  // seq 1-3 precede the boundary at 4, in the Matriarch and in Calf A; Calf B
  // speaks only after it.
  const ACROSS_LANES: NormalizedEvent[] = [
    text(1),
    text(2, CALF_A),
    text(3),
    clearAt(4),
    text(5),
    text(6, CALF_B),
  ];

  it('drops the Matriarch events before the boundary, and the boundary is its first event', async () => {
    await mountWithBackfill(ACROSS_LANES);

    expect(laneSeqs(MATRIARCH)).toBe('4,5');
    expect(firstMatriarchEvent?.seq).toBe(4);
    expect(firstMatriarchEvent?.payload).toEqual(clearAt(4).payload);
  });

  it('empties a Calf lane whose events all precede the boundary, and keeps a Calf lane that speaks after it', async () => {
    await mountWithBackfill(ACROSS_LANES);

    // The lane is still known — an empty view, not a missing one.
    expect(laneSeqs(CALF_A)).toBe('');
    expect(laneSeqs(CALF_B)).toBe('6');
  });

  it('cuts at the LATER of two /clear boundaries', async () => {
    await mountWithBackfill([text(1), clearAt(2), text(3), clearAt(4), text(5)]);

    expect(laneSeqs(MATRIARCH)).toBe('4,5');
    expect(firstMatriarchEvent?.seq).toBe(4);
  });

  it('leaves the transcript whole when no /clear boundary is loaded', async () => {
    await mountWithBackfill([text(1), text(2, CALF_A), text(3)]);

    expect(laneSeqs(MATRIARCH)).toBe('1,3');
    expect(laneSeqs(CALF_A)).toBe('2');
    expect(laneSeqs(CALF_B)).toBe('none');
  });
});

describe('a /compact boundary hides nothing', () => {
  it('keeps every event before a /compact boundary, in every lane', async () => {
    await mountWithBackfill([text(1), text(2, CALF_A), compactAt(3), text(4)]);

    expect(laneSeqs(MATRIARCH)).toBe('1,3,4');
    expect(laneSeqs(CALF_A)).toBe('2');
  });

  it('a /compact after a /clear does not move the cut off the /clear', async () => {
    await mountWithBackfill([text(1), clearAt(2), text(3), compactAt(4), text(5)]);

    expect(laneSeqs(MATRIARCH)).toBe('2,3,4,5');
  });
});

describe('a /clear arriving live', () => {
  it('removes the events the backfill had already loaded', async () => {
    const api = await mountWithBackfill([text(1), text(2, CALF_A), text(3)]);
    expect(laneSeqs(MATRIARCH)).toBe('1,3');
    expect(laneSeqs(CALF_A)).toBe('2');

    act(() => {
      api.emit.podEvent({ podId: POD, events: [clearAt(4)] });
    });

    expect(laneSeqs(MATRIARCH)).toBe('4');
    expect(laneSeqs(CALF_A)).toBe('');

    act(() => {
      api.emit.podEvent({ podId: POD, events: [text(5), text(6, CALF_A)] });
    });
    expect(laneSeqs(MATRIARCH)).toBe('4,5');
    expect(laneSeqs(CALF_A)).toBe('6');
  });
});
