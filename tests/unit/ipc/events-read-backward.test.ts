/**
 * `events.read` with `fromNewest` and `beforeSeq`, driven through the
 * registered handler over a real migrated `:memory:` store.
 *
 * The rules under test: `beforeSeq` is the exclusive upper bound of the range
 * (only rows with seq < `beforeSeq`); `fromNewest: true` cuts the page from the
 * range's highest-seq end instead of its lowest; the page is ascending by
 * `seq` either way. `hasMore` is false for an empty page; for a page cut from
 * the newest end it says whether the range holds a row below the first
 * returned seq, and for a page cut from the oldest end a row above the last
 * returned seq, each under the same lane filter and the same bounds. A
 * `beforeSeq` that is not a positive integer, or a `fromNewest` that is not a
 * boolean, answers `INVALID_ARGUMENT`.
 *
 * The `/clear` boundary event is built with the marker imported from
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
    title: 'Backward reads',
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

/** A Calf lane under the Pod's Matriarch lane. */
function calfLane(h: Harness, podId: PodId, parentLaneId: LaneId): LaneId {
  const laneId = `${podId}-calf`;
  h.store.createLane({
    id: laneId,
    podId,
    kind: 'calf',
    toolUseId: 'toolu_backward',
    agentId: null,
    parentLaneId,
    depth: 1,
    subagentType: null,
    description: null,
  });
  return laneId;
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

/** A Pod whose one lane holds seqs 1-10. */
async function podOfTen(h: Harness): Promise<PodId> {
  const { podId, laneId } = await podWithLane(h);
  for (let i = 1; i <= 10; i += 1) h.store.append(text(podId, laneId, `e${i}`));
  return podId;
}

async function read(h: Harness, req: Record<string, unknown>): Promise<ReadEventsResponse> {
  const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, req);
  if (!result.ok) throw new Error(`events.read failed: ${result.error.code}`);
  return result.value;
}

function seqs(events: NormalizedEvent[]): number[] {
  return events.map((event) => event.seq);
}

describe('events.read fromNewest and beforeSeq', () => {
  it('fromNewest answers the newest page, ascending, with hasMore true when older rows remain', async () => {
    const h = harness();
    const podId = await podOfTen(h);

    const page = await read(h, { podId, fromNewest: true, limit: 4 });

    expect(seqs(page.events)).toEqual([7, 8, 9, 10]);
    expect(page.hasMore).toBe(true);
  });

  it('fromNewest with beforeSeq answers the page just below beforeSeq, with hasMore true when older rows remain', async () => {
    const h = harness();
    const podId = await podOfTen(h);

    const page = await read(h, { podId, fromNewest: true, beforeSeq: 7, limit: 4 });

    expect(seqs(page.events)).toEqual([3, 4, 5, 6]);
    expect(page.hasMore).toBe(true);
  });

  it('fromNewest with beforeSeq answers a short oldest page with hasMore false', async () => {
    const h = harness();
    const podId = await podOfTen(h);

    const page = await read(h, { podId, fromNewest: true, beforeSeq: 3, limit: 4 });

    expect(seqs(page.events)).toEqual([1, 2]);
    expect(page.hasMore).toBe(false);
  });

  it('paging backward under fromLatestClear collects every seq from the boundary to the newest once and none below it', async () => {
    const h = harness();
    const { podId, laneId } = await podWithLane(h);
    for (const body of ['a', 'b', 'c']) h.store.append(text(podId, laneId, body));
    const k = h.store.append(clearBoundary(podId, laneId)).seq;
    for (const body of ['d', 'e', 'f', 'g']) h.store.append(text(podId, laneId, body));
    const newest = h.store.latestSeq(podId);
    expect(k).toBe(4);
    expect(newest).toBe(8);

    const collected: number[] = [];
    let beforeSeq: number | undefined;
    let exhausted = false;
    // Bounded, so a read that never answers hasMore false fails rather than hangs.
    for (let pages = 0; pages < 20 && !exhausted; pages += 1) {
      const page = await read(h, {
        podId,
        fromNewest: true,
        fromLatestClear: true,
        limit: 2,
        ...(beforeSeq !== undefined ? { beforeSeq } : {}),
      });
      collected.push(...seqs(page.events));
      if (page.events[0] !== undefined) beforeSeq = page.events[0].seq;
      exhausted = !page.hasMore;
    }

    expect(exhausted).toBe(true);
    expect([...collected].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8]);
    expect(collected.filter((seq) => seq < k)).toEqual([]);
  });

  it('the backward hasMore probe runs under the same lane filter', async () => {
    const h = harness();
    const { podId, laneId: laneB } = await podWithLane(h);
    const laneA = calfLane(h, podId, laneB);
    for (let i = 1; i <= 4; i += 1) h.store.append(text(podId, laneB, `b${i}`));
    for (let i = 5; i <= 6; i += 1) h.store.append(text(podId, laneA, `a${i}`));

    const page = await read(h, { podId, laneId: laneA, fromNewest: true, limit: 2 });

    expect(seqs(page.events)).toEqual([5, 6]);
    expect(page.hasMore).toBe(false);
  });

  it('a forward read bounded by beforeSeq answers hasMore false when no row below beforeSeq remains', async () => {
    const h = harness();
    const podId = await podOfTen(h);

    const page = await read(h, { podId, beforeSeq: 4, limit: 3 });

    expect(seqs(page.events)).toEqual([1, 2, 3]);
    expect(page.hasMore).toBe(false);
  });

  it('fromNewest with beforeSeq 1 answers an empty page with hasMore false', async () => {
    const h = harness();
    const podId = await podOfTen(h);

    const page = await read(h, { podId, fromNewest: true, beforeSeq: 1 });

    expect(page).toEqual({ events: [], hasMore: false });
  });

  it.each([
    ['zero', 0],
    ['a negative number', -1],
    ['a non-integer', 1.5],
    ['the string 3', '3'],
  ])('refuses beforeSeq %s as INVALID_ARGUMENT', async (_label, value) => {
    const h = harness();
    const podId = await podOfTen(h);

    const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, { podId, beforeSeq: value });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_ARGUMENT');
  });

  it.each([
    ['the string yes', 'yes'],
    ['the number 1', 1],
  ])('refuses fromNewest %s as INVALID_ARGUMENT', async (_label, value) => {
    const h = harness();
    const podId = await podOfTen(h);

    const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, { podId, fromNewest: value });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INVALID_ARGUMENT');
  });

  it('fromNewest false answers exactly what the request without it answers', async () => {
    const h = harness();
    const podId = await podOfTen(h);

    const flaggedFalse = await read(h, { podId, fromNewest: false, limit: 4 });
    const unflagged = await read(h, { podId, limit: 4 });

    expect(flaggedFalse).toEqual(unflagged);
    expect(seqs(flaggedFalse.events)).toEqual([1, 2, 3, 4]);
    expect(flaggedFalse.hasMore).toBe(true);
  });

  it('answers NOT_FOUND for an unknown podId with fromNewest set', async () => {
    const h = harness();

    const result = await h.invoke<ReadEventsResponse>(INVOKE_CHANNELS.eventsRead, {
      podId: 'no-such-pod',
      fromNewest: true,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('NOT_FOUND');
  });
});
