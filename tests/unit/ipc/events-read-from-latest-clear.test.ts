/**
 * `events.read` with `fromLatestClear`, driven through the registered handler
 * over a real migrated `:memory:` store.
 *
 * The rule under test: `fromLatestClear: true` with `afterSeq` absent or `0`
 * reads as though `afterSeq` were `latestClearSeq(podId) - 1`, so the page
 * opens on the Pod's latest `/clear` boundary event itself. With no boundary,
 * with `afterSeq > 0`, or with the flag `false`, the read is exactly the
 * unflagged one. A present non-boolean answers `INVALID_ARGUMENT`.
 *
 * The boundary event is built with the marker imported from
 * `src/shared/conversation-boundary.ts`, never spelled here.
 */

import { afterEach, describe, expect, it } from 'vitest';

import type { LaneId, NewEvent, NormalizedEvent, PodId } from '../../../src/shared/contracts/events';
import type { ReadEventsResponse } from '../../../src/shared/contracts/ipc';
import { INVOKE_CHANNELS } from '../../../src/shared/contracts/ipc';
import { CONVERSATION_CLEARED_SUBTYPE } from '../../../src/shared/conversation-boundary';

import { makeHarness, type Harness } from './helpers';

const harnesses: Harness[] = [];

function harness(): Harness {
  const made = makeHarness();
  harnesses.push(made);
  return made;
}

afterEach(async () => {
  while (harnesses.length > 0) await harnesses.pop()?.dispose();
});

/** A Pod row (never opened: no runner is needed to read) plus a Matriarch lane. */
async function podWithLane(h: Harness): Promise<{ podId: PodId; laneId: LaneId }> {
  const created = await h.invoke<{ id: PodId }>(INVOKE_CHANNELS.podCreate, {
    title: 'Clear boundary',
    cwd: process.cwd(),
    permissionMode: 'default',
  });
  if (!created.ok) throw new Error(`pod:create failed: ${created.error.code}`);
  const podId = created.value.id;
  const laneId = `${podId}-matriarch`;
  h.store.createLane({
    id: laneId,
    podId,
    kind: 'matriarch',
    toolUseId: null,
    agentId: null,
    parentLaneId: null,
    depth: 0,
    subagentType: null,
    description: null,
  });
  return { podId, laneId };
}

function text(podId: PodId, laneId: LaneId, body: string): NewEvent {
  return {
    podId,
    laneId,
    type: 'assistant_text',
    payload: { type: 'assistant_text', text: body },
    createdAt: '2026-08-18T18:00:00.000Z',
  };
}

/** The router's /clear boundary: both carriers hold the cleared marker. */
function clearBoundary(podId: PodId, laneId: LaneId): NewEvent {
  return {
    podId,
    laneId,
    type: 'system',
    payload: {
      type: 'system',
      subtype: CONVERSATION_CLEARED_SUBTYPE,
      data: { uuid: 'u-1', session_id: 's-1', subtypeMarker: CONVERSATION_CLEARED_SUBTYPE },
    },
    createdAt: '2026-08-18T18:00:00.000Z',
  };
}

/**
 * Three events below the boundary, the boundary at seq 4, four above it.
 * Returns the boundary's seq as the store assigned it.
 */
function seedAcrossClear(h: Harness, podId: PodId, laneId: LaneId): number {
  for (const body of ['a', 'b', 'c']) h.store.append(text(podId, laneId, body));
  const boundary = h.store.append(clearBoundary(podId, laneId));
  for (const body of ['d', 'e', 'f', 'g']) h.store.append(text(podId, laneId, body));
  return boundary.seq;
}

async function read(h: Harness, req: Record<string, unknown>): Promise<ReadEventsResponse> {
  const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, req);
  if (!result.ok) throw new Error(`events.read failed: ${result.error.code}`);
  return result.value;
}

function seqs(events: NormalizedEvent[]): number[] {
  return events.map((event) => event.seq);
}

describe('events.read fromLatestClear', () => {
  it('opens the page on the latest /clear boundary and returns nothing below it', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    const k = seedAcrossClear(h, podId, laneId);
    expect(k).toBe(4);

    const page = await read(h, { podId, afterSeq: 0, fromLatestClear: true });

    expect(page.events[0]?.seq).toBe(k);
    expect(page.events[0]?.payload).toMatchObject({ subtype: CONVERSATION_CLEARED_SUBTYPE });
    expect(page.events.filter((event) => event.seq < k)).toEqual([]);
    expect(seqs(page.events)).toEqual([4, 5, 6, 7, 8]);
    expect(page.hasMore).toBe(false);
  });

  it('opens on the LATEST boundary when the Pod has two', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    seedAcrossClear(h, podId, laneId);
    const later = h.store.append(clearBoundary(podId, laneId));
    h.store.append(text(podId, laneId, 'h'));

    const page = await read(h, { podId, fromLatestClear: true });

    expect(seqs(page.events)).toEqual([later.seq, later.seq + 1]);
  });

  it('with no /clear boundary, answers exactly what the unflagged read answers', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    for (const body of ['a', 'b', 'c']) h.store.append(text(podId, laneId, body));

    const flagged = await read(h, { podId, afterSeq: 0, fromLatestClear: true });
    const unflagged = await read(h, { podId, afterSeq: 0 });

    expect(flagged).toEqual(unflagged);
    expect(seqs(flagged.events)).toEqual([1, 2, 3]);
  });

  it('with afterSeq > 0, ignores the flag', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    seedAcrossClear(h, podId, laneId);

    const flagged = await read(h, { podId, afterSeq: 1, fromLatestClear: true });
    const unflagged = await read(h, { podId, afterSeq: 1 });

    expect(flagged).toEqual(unflagged);
    // Seqs 2 and 3 sit below the boundary: the flag did not move the start.
    expect(seqs(flagged.events)).toEqual([2, 3, 4, 5, 6, 7, 8]);
  });

  it('hides without deleting: the unflagged read still returns the events below the boundary', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    const k = seedAcrossClear(h, podId, laneId);

    await read(h, { podId, fromLatestClear: true });
    const unflagged = await read(h, { podId });

    expect(seqs(unflagged.events.filter((event) => event.seq < k))).toEqual([1, 2, 3]);
    expect(seqs(unflagged.events)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('keeps hasMore meaning "more rows past the last returned seq" under the flag', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    const k = seedAcrossClear(h, podId, laneId);

    const first = await read(h, { podId, fromLatestClear: true, limit: 2 });
    expect(seqs(first.events)).toEqual([k, k + 1]);
    expect(first.hasMore).toBe(true);

    const second = await read(h, { podId, afterSeq: k + 1, fromLatestClear: true, limit: 2 });
    expect(seqs(second.events)).toEqual([k + 2, k + 3]);
    expect(second.hasMore).toBe(true);

    const last = await read(h, { podId, afterSeq: k + 3, fromLatestClear: true, limit: 2 });
    expect(seqs(last.events)).toEqual([k + 4]);
    expect(last.hasMore).toBe(false);
  });

  it.each([['the string yes', 'yes'], ['the number 1', 1]])(
    'refuses %s as INVALID_ARGUMENT',
    async (_label, value) => {
      const h = harness();
      const { podId, laneId } = await podWithLane(h);
      seedAcrossClear(h, podId, laneId);

      const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, {
        podId,
        fromLatestClear: value,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('INVALID_ARGUMENT');
    },
  );

  it('treats false as absent', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    seedAcrossClear(h, podId, laneId);

    const flaggedFalse = await read(h, { podId, fromLatestClear: false });
    const unflagged = await read(h, { podId });

    expect(flaggedFalse).toEqual(unflagged);
    expect(seqs(flaggedFalse.events)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('answers NOT_FOUND for an unknown podId with the flag set', async () => {
    const h = harness();

    const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, {
      podId: 'no-such-pod',
      fromLatestClear: true,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_FOUND');
  });
});
