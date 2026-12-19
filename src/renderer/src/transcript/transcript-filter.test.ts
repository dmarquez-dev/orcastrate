import { describe, expect, it } from 'vitest';

import type { EventPayload, EventType, NormalizedEvent } from '@shared/contracts/events';

import {
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
  type ConversationBoundarySubtype,
} from '@shared/conversation-boundary';
import {
  INFORMATIONAL_BANNER_SUBTYPE,
  INFORMATIONAL_LEVELS,
  INFORMATIONAL_LEVEL_LABELS,
} from '@shared/informational-banner';

import {
  CONVERSATION_EVENT_TYPES,
  DEFAULT_TRANSCRIPT_FILTER,
  DIAGNOSTIC_EVENT_TYPES,
  PLUMBING_EVENT_TYPES,
  STARTUP_RECONCILIATION_SUBTYPE,
  conversationBoundaryOf,
  filterTranscriptEvents,
  hiddenEventCount,
  informationalBannerOf,
  isDeliberateStopNotice,
  isStartupReconciliationNotice,
} from './transcript-filter';
import {
  makeCalf,
  makeConversationBoundaryEvent,
  makeEvent,
  makeFirstRunEvents,
  makeInformationalBannerEvent,
  makeReconciliationEvent,
} from './test-fixtures';

/**
 * Every member of the frozen union, written out. This object is a SECOND,
 * independent guard on the same partition: `Record<EventType, ...>` stops
 * type-checking the moment the union grows, and the runtime assertions below
 * then check the new member landed in exactly one of the three sets.
 */
const ALL_EVENT_TYPES: Record<EventType, true> = {
  user_message: true,
  assistant_text: true,
  thinking: true,
  tool_use: true,
  tool_result: true,
  lane_opened: true,
  lane_closed: true,
  permission_request: true,
  permission_decision: true,
  system: true,
  error: true,
  malformed: true,
};

const EVERY_EVENT_TYPE = Object.keys(ALL_EVENT_TYPES) as EventType[];

describe('the three sets partition EventType', () => {
  /**
   * REWRITTEN 2026-08-21, NOT REGRESSED. The previous membership and 6/2/4
   * arity assertions encoded the SUPERSEDED decision that a permission is a
   * conversation event; an amendment to the filter's contract moved both
   * permission types to the plumbing set and the sets are 4/2/6 now. An
   * assertion that fails because the decision changed is the previous
   * decision, and it goes.
   */
  it('lands the contract lists verbatim, in the contract order', () => {
    expect(CONVERSATION_EVENT_TYPES).toEqual([
      'user_message',
      'assistant_text',
      'tool_use',
      'tool_result',
    ]);
    expect(DIAGNOSTIC_EVENT_TYPES).toEqual(['error', 'malformed']);
    expect(PLUMBING_EVENT_TYPES).toEqual([
      'thinking',
      'system',
      'lane_opened',
      'lane_closed',
      'permission_request',
      'permission_decision',
    ]);
  });

  it('is 4 / 2 / 6, and the permissions are in PLUMBING', () => {
    expect(CONVERSATION_EVENT_TYPES).toHaveLength(4);
    expect(DIAGNOSTIC_EVENT_TYPES).toHaveLength(2);
    expect(PLUMBING_EVENT_TYPES).toHaveLength(6);
    for (const type of ['permission_request', 'permission_decision'] as const) {
      expect(PLUMBING_EVENT_TYPES).toContain(type);
      expect(CONVERSATION_EVENT_TYPES).not.toContain(type);
      expect(DIAGNOSTIC_EVENT_TYPES).not.toContain(type);
    }
  });

  it('assigns every EventType to exactly one set', () => {
    for (const type of EVERY_EVENT_TYPE) {
      const memberships = [
        CONVERSATION_EVENT_TYPES.includes(type),
        DIAGNOSTIC_EVENT_TYPES.includes(type),
        PLUMBING_EVENT_TYPES.includes(type),
      ].filter(Boolean);
      expect(memberships, `${type} belongs to ${memberships.length} sets`).toHaveLength(1);
    }
  });

  it('covers the union with no leftovers in either direction', () => {
    const union = [
      ...CONVERSATION_EVENT_TYPES,
      ...DIAGNOSTIC_EVENT_TYPES,
      ...PLUMBING_EVENT_TYPES,
    ];
    expect(union).toHaveLength(EVERY_EVENT_TYPE.length);
    expect([...union].sort()).toEqual([...EVERY_EVENT_TYPE].sort());
  });

  it('defaults to the conversation', () => {
    expect(DEFAULT_TRANSCRIPT_FILTER).toBe('conversation');
  });
});

describe('filterTranscriptEvents', () => {
  const events = makeFirstRunEvents();

  it('returns a NEW array and leaves the input identical by deep comparison', () => {
    const before = structuredClone(events) as NormalizedEvent[];

    const filtered = filterTranscriptEvents(events, 'conversation');
    expect(filtered).not.toBe(events);
    expect(events).toEqual(before);
    // The element objects themselves were not touched either.
    expect(events.map((e) => e.seq)).toEqual(before.map((e) => e.seq));

    // Mutating the OUTPUT cannot reach the input.
    filtered.length = 0;
    expect(events).toEqual(before);
  });

  it("returns a new array in 'everything' mode too, holding every event in input order", () => {
    const filtered = filterTranscriptEvents(events, 'everything');
    expect(filtered).not.toBe(events);
    expect(filtered).toEqual([...events]);
    expect(filtered.map((e) => e.seq)).toEqual(events.map((e) => e.seq));
  });

  it('returns a SUBSEQUENCE: same relative order, seq still ascending, no duplicates', () => {
    const filtered = filterTranscriptEvents(events, 'conversation');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.length).toBeLessThan(events.length);

    // Subsequence: walk the input once and match every output element in order.
    let cursor = 0;
    for (const kept of filtered) {
      const found = events.indexOf(kept, cursor);
      expect(found).toBeGreaterThanOrEqual(cursor);
      cursor = found + 1;
    }

    const seqs = filtered.map((e) => e.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it('hides exactly the plumbing types and keeps conversation and diagnostics', () => {
    const one = EVERY_EVENT_TYPE.map((type, i) =>
      makeEvent(i + 1, payloadFor(type)),
    );
    const kept = filterTranscriptEvents(one, 'conversation').map((e) => e.payload.type);

    expect([...kept].sort()).toEqual(
      [...CONVERSATION_EVENT_TYPES, ...DIAGNOSTIC_EVENT_TYPES].sort(),
    );
    for (const type of PLUMBING_EVENT_TYPES) expect(kept).not.toContain(type);
  });

  it('ignores payload contents for every subtype the CLI owns', () => {
    // The blanket rule, undisturbed by every payload-scoped exemption below:
    // these are the CLI's own vocabulary and it changes them, so none of them
    // is looked at.
    const systems = [
      makeEvent(1, { type: 'system', subtype: 'init', data: null }),
      makeEvent(2, { type: 'system', subtype: 'hook_started', data: { a: 1 } }),
      makeEvent(3, { type: 'system', subtype: 'a_subtype_invented_next_week', data: null }),
      makeEvent(4, { type: 'system', subtype: 'result', data: { ok: true } }),
    ];
    expect(filterTranscriptEvents(systems, 'conversation')).toEqual([]);
    expect(filterTranscriptEvents(systems, 'everything')).toHaveLength(4);
  });

  it("hides the CLI's own boundary subtypes when no marker is on either carrier", () => {
    // `conversation_reset` and `compact_boundary` are the CLI's vocabulary for
    // /clear and /compact. Spelled as a bare subtype with no Orcastrate marker
    // on either carrier, each is one more CLI subtype the filter does not key
    // on, and it stays behind the toggle. What makes a boundary visible is the
    // marker the lane router stamps, never the CLI's word for it.
    const reset = makeEvent(1, {
      type: 'system',
      subtype: 'conversation_reset',
      data: {
        type: 'conversation_reset',
        new_conversation_id: 'new-conversation-1',
        uuid: 'reset-uuid-1',
        session_id: 'session-1',
      },
    });
    const compact = makeEvent(2, {
      type: 'system',
      subtype: 'compact_boundary',
      data: {
        type: 'system',
        subtype: 'compact_boundary',
        compact_metadata: { trigger: 'auto', pre_tokens: 1 },
        uuid: 'compact-uuid-2',
        session_id: 'session-1',
      },
    });
    for (const event of [reset, compact]) {
      expect(isStartupReconciliationNotice(event.payload), `seq ${event.seq}`).toBe(false);
      expect(conversationBoundaryOf(event.payload), `seq ${event.seq}`).toBeNull();
    }
    expect(filterTranscriptEvents([reset, compact], 'conversation')).toEqual([]);
    expect(filterTranscriptEvents([reset, compact], 'everything')).toEqual([reset, compact]);
  });

  it('shows an auth_status error and hides auth_status progress, as the lane router stores them', () => {
    // The router stores the SDK's top-level `auth_status` two ways. One with a
    // non-empty string `error` is an `error` event, a diagnostic the user sees;
    // any other is a `system` event, subtype `auth_status`, `data` the message
    // it received, and plumbing like any CLI subtype.
    const failed = makeEvent(1, {
      type: 'error',
      message: 'auth_status: OAuth token has expired',
      exitCode: null,
    });
    const progress = makeEvent(2, {
      type: 'system',
      subtype: 'auth_status',
      data: {
        type: 'auth_status',
        isAuthenticating: true,
        output: ['Opening browser to sign in', 'Waiting for authorization'],
        uuid: 'auth-uuid-2',
        session_id: 'session-1',
      },
    });
    expect(isStartupReconciliationNotice(progress.payload)).toBe(false);
    expect(filterTranscriptEvents([failed, progress], 'conversation')).toEqual([failed]);
    expect(filterTranscriptEvents([failed, progress], 'everything')).toEqual([failed, progress]);
  });

  it('is total on an empty stream', () => {
    expect(filterTranscriptEvents([], 'conversation')).toEqual([]);
    expect(hiddenEventCount([], 'conversation')).toBe(0);
    expect(hiddenEventCount([], 'everything')).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// The FIRST payload-content exemption: startup reconciliation, by contract amendment
// ---------------------------------------------------------------------------

describe('the startup-reconciliation notice is diagnostic, not plumbing', () => {
  it('pins the marker string the producer writes', () => {
    expect(STARTUP_RECONCILIATION_SUBTYPE).toBe('startup_reconciliation');
    // And the fixture really is shaped like the producer's payload — both
    // carriers, not one. A one-sided fixture would let the exemption pass here
    // while the real notice stayed hidden in the app.
    const payload = makeReconciliationEvent(1).payload;
    expect(payload.type).toBe('system');
    if (payload.type !== 'system') throw new Error('unreachable');
    expect(payload.subtype).toBe(STARTUP_RECONCILIATION_SUBTYPE);
    expect((payload.data as { subtypeMarker: string }).subtypeMarker).toBe(
      STARTUP_RECONCILIATION_SUBTYPE,
    );
  });

  it('survives the default filter, in place, among plumbing that does not', () => {
    const events = [
      makeEvent(1, { type: 'system', subtype: 'hook_started', data: null }),
      makeReconciliationEvent(2),
      makeEvent(3, { type: 'system', subtype: 'hook_response', data: null }),
      makeEvent(4, { type: 'assistant_text', text: 'after' }),
    ];
    expect(filterTranscriptEvents(events, 'conversation').map((e) => e.seq)).toEqual([2, 4]);
    expect(filterTranscriptEvents(events, 'everything').map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('is recognised by EITHER carrier, because over-showing is the safe way to be wrong', () => {
    // The two POSITIVE carriers read the marker's single definition. They used
    // to be literals, which made this test agree with the filter even when the
    // filter had drifted away from what the boot sweep writes. The NEAR-MISS
    // literals further down stay literals, because a near miss has to be
    // spelled out to be a near miss.
    const subtypeOnly = makeEvent(1, {
      type: 'system',
      subtype: STARTUP_RECONCILIATION_SUBTYPE,
      data: null,
    });
    const dataOnly = makeEvent(2, {
      type: 'system',
      subtype: 'something_else',
      data: { subtypeMarker: STARTUP_RECONCILIATION_SUBTYPE },
    });
    expect(isStartupReconciliationNotice(subtypeOnly.payload)).toBe(true);
    expect(isStartupReconciliationNotice(dataOnly.payload)).toBe(true);
    expect(filterTranscriptEvents([subtypeOnly, dataOnly], 'conversation')).toHaveLength(2);
  });

  it('DOES NOT un-hide `system` wholesale — an unmarked system event is still hidden', () => {
    // The negative that makes the exemption an exemption rather than a
    // capitulation. Every one of these is a `system` event and every one of
    // them stays behind the toggle.
    const unmarked = [
      makeEvent(1, { type: 'system', subtype: 'init', data: null }),
      makeEvent(2, { type: 'system', subtype: 'hook_started', data: { reason: 'x' } }),
      // Near misses, on both carriers.
      makeEvent(3, { type: 'system', subtype: 'startup_reconciliation_v2', data: null }),
      makeEvent(4, { type: 'system', subtype: 'x', data: { subtypeMarker: 'resume_fallback' } }),
      makeEvent(5, { type: 'system', subtype: 'x', data: { subtypeMarker: null } }),
      makeEvent(6, { type: 'system', subtype: 'x', data: 'startup_reconciliation' }),
    ];
    for (const event of unmarked) {
      expect(isStartupReconciliationNotice(event.payload), `seq ${event.seq}`).toBe(false);
    }
    expect(filterTranscriptEvents(unmarked, 'conversation')).toEqual([]);
    expect(hiddenEventCount(unmarked, 'conversation')).toBe(6);
  });

  it('a CLI system message that carried the marker, as the router stores it, stays hidden', () => {
    // The lane router drops `subtypeMarker` from every CLI-sourced `data` and
    // refuses a CLI subtype equal to the marker, so a CLI line that tried to
    // pose as the notice lands as an ordinary `system` event: subtype its own,
    // `data` everything it sent except the marker key.
    const stored = makeEvent(1, {
      type: 'system',
      subtype: 'hook_started',
      data: { type: 'system', subtype: 'hook_started', session_id: 'cli' },
    });
    expect(isStartupReconciliationNotice(stored.payload)).toBe(false);
    expect(filterTranscriptEvents([stored], 'conversation')).toEqual([]);
    expect(filterTranscriptEvents([stored], 'everything')).toEqual([stored]);
  });

  it('exempts nothing but `system` — the marker on another plumbing type is inert', () => {
    // `thinking` carries no subtype at all, but a future payload might; the
    // predicate is anchored on the TYPE first, so it cannot leak.
    const thinking = makeEvent(1, { type: 'thinking', text: 'startup_reconciliation' });
    expect(isStartupReconciliationNotice(thinking.payload)).toBe(false);
    expect(filterTranscriptEvents([thinking], 'conversation')).toEqual([]);
  });

  it('leaves the subsequence and no-mutation guarantees intact', () => {
    const events = [
      makeEvent(1, { type: 'system', subtype: 'init', data: null }),
      makeReconciliationEvent(2),
      makeEvent(3, { type: 'assistant_text', text: 'a' }),
    ];
    const before = structuredClone(events) as NormalizedEvent[];
    const filtered = filterTranscriptEvents(events, 'conversation');

    expect(filtered).not.toBe(events);
    expect(events).toEqual(before);
    let cursor = 0;
    for (const kept of filtered) {
      const found = events.indexOf(kept, cursor);
      expect(found).toBeGreaterThanOrEqual(cursor);
      cursor = found + 1;
    }
  });
});

// ---------------------------------------------------------------------------
// The SECOND payload-content exemption: deliberate stop notices
// ---------------------------------------------------------------------------

describe('a deliberate stop is visible; the rest of lane_closed is not', () => {
  /**
   * ONE STREAM, ONE ASSERTION, so the narrowness is the test rather than a
   * corollary of three separate ones. All three are `lane_closed`; only the
   * status differs, which is the whole of what the exemption reads.
   *
   * `'done'` and `'orphaned'` staying hidden is the DELIBERATE half of this.
   * A `done` lane closing is a Calf finishing its own work — dozens a session,
   * and the routine bookkeeping the filter exists to remove. `'stopped'` comes
   * from a Pod closed with the lane still running
   * (`PodManager.#stopRunningLanes`), or from a Calf whose task was stopped, by
   * the user's Stop on its rail row or by the Matriarch's own TaskStop, which
   * the stream does not tell apart; each is a deliberate stop and stays
   * visible.
   */
  const stream = () => [
    makeEvent(1, { type: 'lane_closed', laneId: 'lane-calf-1', status: 'done' }),
    makeEvent(2, { type: 'lane_closed', laneId: 'lane-calf-2', status: 'stopped' }),
    makeEvent(3, { type: 'lane_closed', laneId: 'lane-calf-3', status: 'orphaned' }),
  ];

  it("keeps the 'stopped' one and only it, in place, and hides 'done' and 'orphaned'", () => {
    const events = stream();

    const kept = filterTranscriptEvents(events, 'conversation');
    expect(kept).toEqual([events[1]]);
    expect(kept.map((e) => e.seq)).toEqual([2]);

    expect(filterTranscriptEvents(events, 'everything').map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(hiddenEventCount(events, 'conversation')).toBe(2);
  });

  it('is anchored on the TYPE first, so no other plumbing payload can leak through', () => {
    // The predicate reads `status` only after `lane_closed` is established.
    // Nothing else in the union carries a `status` the exemption could latch
    // onto, and this pins that it cannot start.
    const notLaneClosed = [
      makeEvent(1, { type: 'system', subtype: 'stopped', data: { status: 'stopped' } }),
      makeEvent(2, { type: 'thinking', text: 'stopped' }),
      makeEvent(3, { type: 'lane_opened', lane: makeCalf('lane-calf-9') }),
    ];
    for (const event of notLaneClosed) {
      expect(isDeliberateStopNotice(event.payload), `seq ${event.seq}`).toBe(false);
    }
    expect(filterTranscriptEvents(notLaneClosed, 'conversation')).toEqual([]);
  });

  it('reads the status directly, with no near-miss tolerance', () => {
    const done = makeEvent(1, { type: 'lane_closed', laneId: 'lane-calf-1', status: 'done' });
    const stopped = makeEvent(2, { type: 'lane_closed', laneId: 'lane-calf-2', status: 'stopped' });
    expect(isDeliberateStopNotice(done.payload)).toBe(false);
    expect(isDeliberateStopNotice(stopped.payload)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The THIRD payload-content exemption: conversation boundaries
// ---------------------------------------------------------------------------

describe('a conversation boundary the lane router marked is visible, in place', () => {
  /**
   * THIS FILE IS WHERE THE MARKER VALUES ARE PINNED, as literals, on purpose.
   * Every other renderer file reads the shared constants; a test that only
   * ever compared the constants with themselves would agree with the filter
   * whatever the router wrote. The near misses below are literals for the
   * same reason the reconciliation notice's are: a near miss has to be spelled
   * out to be a near miss.
   */
  it('pins both marker strings the router writes', () => {
    expect(CONVERSATION_CLEARED_SUBTYPE).toBe('conversation_cleared');
    expect(CONVERSATION_COMPACTED_SUBTYPE).toBe('conversation_compacted');
  });

  it('reads the cleared marker on the subtype carrier', () => {
    const payload = { type: 'system', subtype: CONVERSATION_CLEARED_SUBTYPE, data: null } as const;
    expect(conversationBoundaryOf(payload)).toBe(CONVERSATION_CLEARED_SUBTYPE);
  });

  it('reads the compacted marker on the subtype carrier', () => {
    const payload = { type: 'system', subtype: CONVERSATION_COMPACTED_SUBTYPE, data: null } as const;
    expect(conversationBoundaryOf(payload)).toBe(CONVERSATION_COMPACTED_SUBTYPE);
  });

  it('reads either marker on the data carrier alone, because over-showing is the safe way to be wrong', () => {
    const markers: readonly ConversationBoundarySubtype[] = [
      CONVERSATION_CLEARED_SUBTYPE,
      CONVERSATION_COMPACTED_SUBTYPE,
    ];
    for (const marker of markers) {
      const payload = {
        type: 'system',
        subtype: 'something_else',
        data: { subtypeMarker: marker },
      } as const;
      expect(conversationBoundaryOf(payload), marker).toBe(marker);
    }
  });

  it('answers the subtype carrier when the two carriers disagree', () => {
    const payload = {
      type: 'system',
      subtype: CONVERSATION_CLEARED_SUBTYPE,
      data: { subtypeMarker: CONVERSATION_COMPACTED_SUBTYPE },
    } as const;
    expect(conversationBoundaryOf(payload)).toBe(CONVERSATION_CLEARED_SUBTYPE);
  });

  it('returns null for every near miss, on both carriers and off `system`', () => {
    const nearMisses = [
      makeEvent(1, { type: 'system', subtype: 'conversation_reset', data: null }),
      makeEvent(2, { type: 'system', subtype: 'compact_boundary', data: null }),
      makeEvent(3, { type: 'system', subtype: 'conversation_cleared_v2', data: null }),
      makeEvent(4, { type: 'system', subtype: 'x', data: { subtypeMarker: 'resume_fallback' } }),
      makeEvent(5, { type: 'system', subtype: 'x', data: { subtypeMarker: null } }),
      makeEvent(6, { type: 'system', subtype: 'x', data: 'conversation_compacted' }),
      makeEvent(7, { type: 'thinking', text: 'conversation_cleared' }),
      makeReconciliationEvent(8),
    ];
    for (const event of nearMisses) {
      expect(conversationBoundaryOf(event.payload), `seq ${event.seq}`).toBeNull();
    }
  });

  it('keeps a /clear, as the router stores it, in place among plumbing it hides', () => {
    const events = [
      makeEvent(1, { type: 'system', subtype: 'hook_started', data: null }),
      makeConversationBoundaryEvent(2, CONVERSATION_CLEARED_SUBTYPE),
      makeEvent(3, { type: 'system', subtype: 'hook_response', data: null }),
      makeEvent(4, { type: 'assistant_text', text: 'after' }),
    ];
    expect(filterTranscriptEvents(events, 'conversation').map((e) => e.seq)).toEqual([2, 4]);
    expect(filterTranscriptEvents(events, 'everything').map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('keeps a /compact, as the router stores it, in place among plumbing it hides', () => {
    const events = [
      makeEvent(1, { type: 'system', subtype: 'hook_started', data: null }),
      makeConversationBoundaryEvent(2, CONVERSATION_COMPACTED_SUBTYPE),
      makeEvent(3, { type: 'system', subtype: 'hook_response', data: null }),
      makeEvent(4, { type: 'assistant_text', text: 'after' }),
    ];
    expect(filterTranscriptEvents(events, 'conversation').map((e) => e.seq)).toEqual([2, 4]);
    expect(filterTranscriptEvents(events, 'everything').map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('the router-shaped fixtures carry the marker on BOTH carriers', () => {
    // A one-sided fixture would let the exemption pass here while the stored
    // event stayed hidden in the app.
    for (const marker of [CONVERSATION_CLEARED_SUBTYPE, CONVERSATION_COMPACTED_SUBTYPE] as const) {
      const payload = makeConversationBoundaryEvent(1, marker).payload;
      if (payload.type !== 'system') throw new Error(`fixture for ${marker} is not a system event`);
      expect(payload.subtype).toBe(marker);
      expect((payload.data as { subtypeMarker: unknown }).subtypeMarker).toBe(marker);
    }
  });
});

// ---------------------------------------------------------------------------
// The FOURTH payload-content exemption: informational banners
// ---------------------------------------------------------------------------

describe('an informational banner the lane router marked is visible, in place', () => {
  /**
   * THIS FILE IS WHERE THE BANNER MARKER VALUE IS PINNED, as a literal, on
   * purpose, and it is the only file that spells the marker out. The marker is
   * written into the durable event record, so a test that only ever compared
   * the shared constant with itself would agree with the filter whatever the
   * router wrote. Every other file reads the constant. The near misses below
   * are literals for the same reason the other exemptions' are: a near miss
   * has to be spelled out to be a near miss.
   *
   * Every near miss and every malformed case carries a visible level and
   * non-empty content wherever it can, so that the MARKER (or the one field
   * the case varies) is the only thing deciding the answer.
   */
  const system = (subtype: string, data: unknown): EventPayload => ({
    type: 'system',
    subtype,
    data,
  });

  it('pins the banner marker, the three levels and their labels', () => {
    expect(INFORMATIONAL_BANNER_SUBTYPE).toBe('informational_banner');
    expect(INFORMATIONAL_LEVELS).toEqual(['notice', 'suggestion', 'warning']);
    expect(INFORMATIONAL_LEVEL_LABELS).toEqual({
      notice: 'Notice',
      suggestion: 'Suggestion',
      warning: 'Warning',
    });
  });

  it.each([...INFORMATIONAL_LEVELS])('reads a %s banner on the subtype carrier alone', (level) => {
    const payload = system(INFORMATIONAL_BANNER_SUBTYPE, { level, content: `a ${level} banner` });
    expect(informationalBannerOf(payload)).toEqual({ level, content: `a ${level} banner`, stopped: false });
  });

  it('reads the marker on the data carrier alone, because over-showing is the safe way to be wrong', () => {
    const payload = system('something_else', {
      subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
      level: 'notice',
      content: 'carried by data alone',
    });
    expect(informationalBannerOf(payload)).toEqual({
      level: 'notice',
      content: 'carried by data alone',
      stopped: false,
    });
  });

  it('answers the subtype carrier when it holds the banner marker and the data carrier holds another marker', () => {
    const others = [
      CONVERSATION_CLEARED_SUBTYPE,
      CONVERSATION_COMPACTED_SUBTYPE,
      STARTUP_RECONCILIATION_SUBTYPE,
    ];
    for (const other of others) {
      const payload = system(INFORMATIONAL_BANNER_SUBTYPE, {
        subtypeMarker: other,
        level: 'warning',
        content: 'the subtype carrier answers',
      });
      expect(informationalBannerOf(payload), other).toEqual({
        level: 'warning',
        content: 'the subtype carrier answers',
        stopped: false,
      });
    }
  });

  it.each([CONVERSATION_CLEARED_SUBTYPE, CONVERSATION_COMPACTED_SUBTYPE, STARTUP_RECONCILIATION_SUBTYPE])(
    'answers the subtype carrier when it holds %s and the data carrier holds the banner marker',
    (other) => {
      const payload = system(other, {
        subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
        level: 'warning',
        content: 'the subtype carrier answers',
      });
      expect(informationalBannerOf(payload)).toBeNull();
    },
  );

  it('returns null for every near miss, on both carriers and off system', () => {
    // The `_v2` case is FIRST, so a prefix match fails on it before any other.
    const nearMisses: readonly [string, NormalizedEvent][] = [
      [
        'a subtype that only starts with the marker',
        makeEvent(1, system('informational_banner_v2', { level: 'warning', content: 'c' })),
      ],
      ['the marker as a bare data string', makeEvent(2, system('x', 'informational_banner'))],
      ['the marker as thinking text', makeEvent(3, { type: 'thinking', text: 'informational_banner' })],
      [
        'a CLI informational line at level warning, no marker on either carrier',
        makeEvent(
          4,
          system('informational', {
            type: 'system',
            subtype: 'informational',
            level: 'warning',
            content: 'Hook blocked the prompt.',
            uuid: 'informational-uuid-4',
            session_id: 'session-1',
          }),
        ),
      ],
      [
        'a data marker that only starts with the marker',
        makeEvent(
          5,
          system('x', { subtypeMarker: 'informational_banner_v2', level: 'warning', content: 'c' }),
        ),
      ],
      [
        'a null data marker',
        makeEvent(6, system('x', { subtypeMarker: null, level: 'warning', content: 'c' })),
      ],
      [
        'a data marker inherited rather than its own',
        makeEvent(
          7,
          system(
            'x',
            Object.assign(Object.create({ subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE }), {
              level: 'warning',
              content: 'c',
            }),
          ),
        ),
      ],
      [
        'the marker in another case',
        makeEvent(8, system('INFORMATIONAL_BANNER', { level: 'warning', content: 'c' })),
      ],
    ];
    for (const [label, event] of nearMisses) {
      expect(informationalBannerOf(event.payload), label).toBeNull();
    }
    expect(filterTranscriptEvents(nearMisses.map(([, event]) => event), 'conversation')).toEqual([]);
  });

  it.each<[string, unknown]>([
    ['level info', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'info', content: 'c' }],
    ['level error', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'error', content: 'c' }],
    ['no level', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, content: 'c' }],
    ['a non-string level', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 2, content: 'c' }],
    ['no content', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'warning' }],
    ['empty content', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'warning', content: '' }],
    ['non-string content', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'warning', content: 7 }],
    ['null data', null],
  ])('returns null for a marked event with %s', (_label, data) => {
    expect(informationalBannerOf(system(INFORMATIONAL_BANNER_SUBTYPE, data))).toBeNull();
  });

  it('keeps a marked banner in place in conversation mode among the plumbing it hides', () => {
    const events = [
      makeEvent(1, { type: 'system', subtype: 'hook_started', data: null }),
      makeInformationalBannerEvent(2, 'warning', 'UserPromptSubmit hook blocked the prompt.'),
      makeEvent(3, { type: 'system', subtype: 'hook_response', data: null }),
      makeEvent(4, { type: 'assistant_text', text: 'after' }),
    ];
    expect(filterTranscriptEvents(events, 'conversation').map((e) => e.seq)).toEqual([2, 4]);
    expect(filterTranscriptEvents(events, 'everything').map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });

  it('shows in conversation mode exactly the system events informationalBannerOf accepts', () => {
    const stream = [
      makeInformationalBannerEvent(1, 'notice', 'n'),
      makeEvent(2, system('hook_started', null)),
      makeInformationalBannerEvent(3, 'suggestion', 's'),
      makeEvent(4, system('informational', { type: 'system', subtype: 'informational', level: 'info', content: 'i' })),
      makeEvent(5, system('something_else', { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'warning', content: 'w' })),
      makeEvent(6, system('informational', { type: 'system', subtype: 'informational', level: 'warning', content: 'w' })),
      makeEvent(7, system(INFORMATIONAL_BANNER_SUBTYPE, { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'warning', content: '' })),
      makeInformationalBannerEvent(8, 'warning', 'w'),
      makeEvent(9, system('informational_banner_v2', { level: 'warning', content: 'w' })),
    ];
    for (const event of stream) {
      expect(event.payload.type, `seq ${event.seq}`).toBe('system');
      expect(isStartupReconciliationNotice(event.payload), `seq ${event.seq}`).toBe(false);
      expect(conversationBoundaryOf(event.payload), `seq ${event.seq}`).toBeNull();
    }
    const accepted = stream.filter((e) => informationalBannerOf(e.payload) !== null);
    expect(accepted.length).toBeGreaterThan(0);
    expect(accepted.length).toBeLessThan(stream.length);
    expect(filterTranscriptEvents(stream, 'conversation')).toEqual(accepted);
  });

  it('hides an unmarked info banner, as the router stores it', () => {
    // The router marks only a visible level with non-empty content. An `info`
    // banner keeps the ordinary `system` event: subtype the CLI's own, `data`
    // everything it sent, no marker on either carrier.
    const stored = makeEvent(1, {
      type: 'system',
      subtype: 'informational',
      data: {
        type: 'system',
        subtype: 'informational',
        level: 'info',
        content: 'Context left until auto-compact: 12%',
        uuid: 'informational-uuid-1',
        session_id: 'session-1',
      },
    });
    expect(informationalBannerOf(stored.payload)).toBeNull();
    expect(filterTranscriptEvents([stored], 'conversation')).toEqual([]);
    expect(filterTranscriptEvents([stored], 'everything')).toEqual([stored]);
  });

  it('the router-shaped banner fixture carries the marker on BOTH carriers', () => {
    // A one-sided fixture would let the exemption pass here while the stored
    // event stayed hidden in the app.
    for (const level of INFORMATIONAL_LEVELS) {
      const payload = makeInformationalBannerEvent(1, level, 'c').payload;
      if (payload.type !== 'system') throw new Error(`fixture for ${level} is not a system event`);
      expect(payload.subtype).toBe(INFORMATIONAL_BANNER_SUBTYPE);
      expect(payload.data).toEqual({
        type: 'system',
        subtype: 'informational',
        level,
        content: 'c',
        uuid: 'informational-uuid-1',
        session_id: 'session-1',
        subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
      });
    }
  });

  it('returns a new object on every call and never mutates the payload it reads', () => {
    const event = makeInformationalBannerEvent(1, 'notice', 'n');
    const before = structuredClone(event);
    const first = informationalBannerOf(event.payload);
    const second = informationalBannerOf(event.payload);
    expect(first).toEqual({ level: 'notice', content: 'n', stopped: false });
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(event).toEqual(before);
  });

  it('is total: returns null rather than throwing for data of any type', () => {
    const odd: readonly unknown[] = [undefined, 0, 'text', true, [], [INFORMATIONAL_BANNER_SUBTYPE], () => 1];
    for (const data of odd) {
      expect(() => informationalBannerOf(system(INFORMATIONAL_BANNER_SUBTYPE, data))).not.toThrow();
      expect(informationalBannerOf(system(INFORMATIONAL_BANNER_SUBTYPE, data))).toBeNull();
    }
  });

  /**
   * `stopped` is the CLI's `prevent_continuation`, read as an OWN data property
   * holding the boolean `true` and as nothing else. Every case below carries
   * the marker, a visible level and non-empty content, so the one field the
   * case varies is the only thing deciding `stopped`.
   */
  const markedData = (): Record<string, unknown> => ({
    subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
    level: 'warning',
    content: 'c',
  });

  it('returns stopped true when data has its own prevent_continuation set to the boolean true', () => {
    const payload = system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), prevent_continuation: true });
    expect(informationalBannerOf(payload)).toEqual({ level: 'warning', content: 'c', stopped: true });
  });

  it('returns stopped false when prevent_continuation is the boolean false', () => {
    const payload = system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), prevent_continuation: false });
    expect(informationalBannerOf(payload)).toEqual({ level: 'warning', content: 'c', stopped: false });
  });

  it('returns stopped false when prevent_continuation is absent', () => {
    const data = markedData();
    expect(Object.hasOwn(data, 'prevent_continuation')).toBe(false);
    expect(informationalBannerOf(system(INFORMATIONAL_BANNER_SUBTYPE, data))).toEqual({
      level: 'warning',
      content: 'c',
      stopped: false,
    });
  });

  it('returns stopped false when prevent_continuation is the string "true"', () => {
    const payload = system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), prevent_continuation: 'true' });
    expect(informationalBannerOf(payload)).toEqual({ level: 'warning', content: 'c', stopped: false });
  });

  it('returns stopped false when prevent_continuation is the number 1', () => {
    const payload = system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), prevent_continuation: 1 });
    expect(informationalBannerOf(payload)).toEqual({ level: 'warning', content: 'c', stopped: false });
  });

  it('returns stopped false when prevent_continuation true is inherited through the prototype', () => {
    const data: object = Object.assign(Object.create({ prevent_continuation: true }), markedData());
    // Positive control: an ordinary read does see the inherited `true`.
    expect(Reflect.get(data, 'prevent_continuation')).toBe(true);
    expect(informationalBannerOf(system(INFORMATIONAL_BANNER_SUBTYPE, data))).toEqual({
      level: 'warning',
      content: 'c',
      stopped: false,
    });
  });

  it('returns stopped false when prevent_continuation is an own getter returning true, and never runs the getter', () => {
    let getterCalls = 0;
    const data = markedData();
    Object.defineProperty(data, 'prevent_continuation', {
      enumerable: true,
      get: () => {
        getterCalls += 1;
        return true;
      },
    });
    expect(informationalBannerOf(system(INFORMATIONAL_BANNER_SUBTYPE, data))).toEqual({
      level: 'warning',
      content: 'c',
      stopped: false,
    });
    expect(getterCalls).toBe(0);
    // Positive control: an ordinary read does run the getter, and it says `true`.
    expect(Reflect.get(data, 'prevent_continuation')).toBe(true);
    expect(getterCalls).toBe(1);
  });

  it('returns null, as without it, for every non-banner case that also carries prevent_continuation true', () => {
    const cases: readonly [string, EventPayload][] = [
      ['not system', { type: 'thinking', text: 'informational_banner' }],
      [
        'no marker on either carrier',
        system('informational', {
          type: 'system',
          subtype: 'informational',
          level: 'warning',
          content: 'c',
          prevent_continuation: true,
        }),
      ],
      [
        'another Orcastrate marker on the subtype carrier',
        system(CONVERSATION_CLEARED_SUBTYPE, { ...markedData(), prevent_continuation: true }),
      ],
      [
        'level info',
        system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), level: 'info', prevent_continuation: true }),
      ],
      [
        'no level',
        system(INFORMATIONAL_BANNER_SUBTYPE, {
          subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
          content: 'c',
          prevent_continuation: true,
        }),
      ],
      [
        'empty content',
        system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), content: '', prevent_continuation: true }),
      ],
      [
        'non-string content',
        system(INFORMATIONAL_BANNER_SUBTYPE, { ...markedData(), content: 7, prevent_continuation: true }),
      ],
    ];
    for (const [label, payload] of cases) {
      expect(informationalBannerOf(payload), label).toBeNull();
    }
  });

  it('the router-shaped banner fixture built with preventContinuation stores it as prevent_continuation in data', () => {
    for (const preventContinuation of [true, false]) {
      const payload = makeInformationalBannerEvent(1, 'warning', 'c', {}, { preventContinuation }).payload;
      if (payload.type !== 'system') throw new Error(`fixture with ${preventContinuation} is not a system event`);
      expect(payload.subtype).toBe(INFORMATIONAL_BANNER_SUBTYPE);
      expect(payload.data).toEqual({
        type: 'system',
        subtype: 'informational',
        level: 'warning',
        content: 'c',
        uuid: 'informational-uuid-1',
        session_id: 'session-1',
        prevent_continuation: preventContinuation,
        subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
      });
      expect(informationalBannerOf(payload)).toEqual({
        level: 'warning',
        content: 'c',
        stopped: preventContinuation,
      });
    }
  });
});

describe('hiddenEventCount', () => {
  it('is events.length - filtered.length, and 0 in everything mode', () => {
    const events = makeFirstRunEvents();
    const hidden = hiddenEventCount(events, 'conversation');
    expect(hidden).toBe(events.length - filterTranscriptEvents(events, 'conversation').length);
    // 53 `system` + one each of `thinking`, `lane_opened` and `lane_closed`.
    expect(hidden).toBe(56);
    expect(hiddenEventCount(events, 'everything')).toBe(0);
  });
});

/** One payload per `EventType`, so the switch below is the union's own shape. */
function payloadFor(type: EventType) {
  switch (type) {
    case 'user_message':
      return { type, text: 'u' } as const;
    case 'assistant_text':
      return { type, text: 'a' } as const;
    case 'thinking':
      return { type, text: 't' } as const;
    case 'tool_use':
      return { type, toolUseId: 'toolu_1', name: 'Read', input: {} } as const;
    case 'tool_result':
      return { type, toolUseId: 'toolu_1', isError: false, content: 'ok' } as const;
    case 'lane_opened':
      return {
        type,
        lane: {
          id: 'lane-calf-1',
          podId: 'pod-1',
          kind: 'calf',
          toolUseId: 'toolu_1',
          agentId: 'agent_1',
          parentLaneId: 'lane-matriarch',
          depth: 1,
          subagentType: 'reviewer',
          description: null,
          status: 'running',
          startedAt: '2026-01-01T00:00:00.000Z',
          endedAt: null,
          resumedAt: null,
        },
      } as const;
    case 'lane_closed':
      return { type, laneId: 'lane-calf-1', status: 'done' } as const;
    case 'permission_request':
      return { type, requestId: 'r', toolName: 'Bash', input: {}, toolUseId: 'toolu_1' } as const;
    case 'permission_decision':
      return { type, requestId: 'r', decision: 'allow' } as const;
    case 'system':
      return { type, subtype: 'init', data: null } as const;
    case 'error':
      return { type, message: 'boom', exitCode: null } as const;
    case 'malformed':
      return { type, rawLine: 'x', parseError: 'y' } as const;
    default: {
      const exhaustive: never = type;
      throw new Error(`unhandled ${String(exhaustive)}`);
    }
  }
}
