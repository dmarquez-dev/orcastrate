/**
 * `EventStore.latestClearSeq`: the greatest `seq` of a Pod's `/clear`
 * boundaries, or `null`.
 *
 * A `/clear` boundary is a `system` event carrying `CONVERSATION_CLEARED_SUBTYPE`
 * with the renderer's `conversationBoundaryOf` precedence: `payload.subtype`
 * answers when it holds either boundary marker, and only otherwise does
 * `payload.data.subtypeMarker`. A `/compact` boundary never contributes.
 *
 * Against a real migrated in-memory `SqliteEventStore`. Both markers are
 * imported, never spelled, so the single-definition guard stays green.
 */

import { afterEach, describe, expect, it } from 'vitest';

import type { LaneId, NewEvent, PodId } from '../../../src/shared/contracts/events';
import {
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
} from '../../../src/shared/conversation-boundary';
import { cleanupStores, eventInput, laneInput, podInput, seededStore } from './helpers';

afterEach(cleanupStores);

/** A `system` event whose `payload.subtype` and `data.subtypeMarker` are chosen independently. */
function systemEvent(podId: PodId, laneId: LaneId, subtype: string, subtypeMarker?: string): NewEvent {
  const data: Record<string, unknown> = { uuid: 'u-1', session_id: 's-1' };
  if (subtypeMarker !== undefined) data['subtypeMarker'] = subtypeMarker;
  return eventInput(podId, laneId, { type: 'system', payload: { type: 'system', subtype, data } });
}

/** The router's /clear boundary: both carriers hold the cleared marker. */
function clearBoundary(podId: PodId, laneId: LaneId): NewEvent {
  return systemEvent(podId, laneId, CONVERSATION_CLEARED_SUBTYPE, CONVERSATION_CLEARED_SUBTYPE);
}

/** The router's /compact boundary: both carriers hold the compacted marker. */
function compactBoundary(podId: PodId, laneId: LaneId): NewEvent {
  return systemEvent(podId, laneId, CONVERSATION_COMPACTED_SUBTYPE, CONVERSATION_COMPACTED_SUBTYPE);
}

function text(podId: PodId, laneId: LaneId): NewEvent {
  return eventInput(podId, laneId);
}

describe('latestClearSeq', () => {
  it('returns null for a Pod that has events but no /clear boundary', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    store.append(systemEvent(podId, laneId, 'init', undefined));
    store.append(text(podId, laneId));

    expect(store.latestSeq(podId)).toBe(3);
    expect(store.latestClearSeq(podId)).toBeNull();
  });

  it('returns the seq of a single /clear boundary carried in payload.subtype', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    const boundary = store.append(systemEvent(podId, laneId, CONVERSATION_CLEARED_SUBTYPE, undefined));
    store.append(text(podId, laneId));

    expect(boundary.seq).toBe(2);
    expect(store.latestClearSeq(podId)).toBe(2);
  });

  it('returns the seq when the marker is carried only in payload.data.subtypeMarker', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    store.append(text(podId, laneId));
    const boundary = store.append(systemEvent(podId, laneId, 'not_a_marker', CONVERSATION_CLEARED_SUBTYPE));

    expect(boundary.seq).toBe(3);
    expect(store.latestClearSeq(podId)).toBe(3);
  });

  it('lets payload.subtype answer: a compacted subtype with a cleared data marker is not a /clear', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    store.append(systemEvent(podId, laneId, CONVERSATION_COMPACTED_SUBTYPE, CONVERSATION_CLEARED_SUBTYPE));

    expect(store.latestClearSeq(podId)).toBeNull();
  });

  it('returns the greater seq when the Pod has two /clear boundaries', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    const first = store.append(clearBoundary(podId, laneId));
    store.append(text(podId, laneId));
    const second = store.append(clearBoundary(podId, laneId));
    store.append(text(podId, laneId));

    expect(first.seq).toBe(2);
    expect(second.seq).toBe(4);
    expect(store.latestClearSeq(podId)).toBe(4);
  });

  it('ignores a /compact boundary with a higher seq than the latest /clear', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    const clear = store.append(clearBoundary(podId, laneId));
    store.append(text(podId, laneId));
    const compact = store.append(compactBoundary(podId, laneId));

    expect(compact.seq).toBeGreaterThan(clear.seq);
    expect(store.latestClearSeq(podId)).toBe(clear.seq);
  });

  it('returns null for a Pod whose only boundary is a /compact', () => {
    const { store, podId, laneId } = seededStore();
    store.append(text(podId, laneId));
    store.append(compactBoundary(podId, laneId));
    store.append(text(podId, laneId));

    expect(store.latestClearSeq(podId)).toBeNull();
  });

  it('never counts a /clear boundary stored under a different Pod', () => {
    const { store, podId, laneId } = seededStore();
    const other = store.createPod(podInput({ tabOrder: 1 }));
    const otherLane = store.createLane(laneInput(other.id));

    store.append(text(podId, laneId));
    store.append(text(podId, laneId));
    store.append(clearBoundary(other.id, otherLane.id));
    store.append(text(other.id, otherLane.id));
    store.append(clearBoundary(other.id, otherLane.id));

    expect(store.latestClearSeq(other.id)).toBe(3);
    expect(store.latestClearSeq(podId)).toBeNull();
  });

  it('returns null for an unknown podId without throwing', () => {
    const { store, podId, laneId } = seededStore();
    store.append(clearBoundary(podId, laneId));

    expect(() => store.latestClearSeq('no-such-pod')).not.toThrow();
    expect(store.latestClearSeq('no-such-pod')).toBeNull();
  });
});
