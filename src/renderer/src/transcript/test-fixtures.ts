import type {
  EventPayload,
  Lane,
  LaneId,
  NormalizedEvent,
  Seq,
} from '@shared/contracts/events';
import {
  CONVERSATION_CLEARED_SUBTYPE,
  type ConversationBoundaryPayload,
  type ConversationBoundarySubtype,
} from '@shared/conversation-boundary';
import {
  INFORMATIONAL_BANNER_SUBTYPE,
  type InformationalBannerPayload,
  type InformationalLevel,
} from '@shared/informational-banner';
import {
  STARTUP_RECONCILIATION_REASON,
  STARTUP_RECONCILIATION_SUBTYPE,
} from '@shared/startup-reconciliation-notice';

import type { TranscriptView } from '../contracts/renderer-state';

/**
 * MATCH THE PRODUCER, NOT THE CONVENIENT DEFAULT. `lane-router.ts`
 * `materialize()` stamps a `lane_opened` with the NEW lane's own id, and
 * `pod-manager.ts` deliberately does not redirect it onto the Matriarch. A
 * fixture that defaulted every event — a Calf's `lane_opened` included — to
 * `'lane-matriarch'` contradicted that, and hid the fact that the dispatch
 * card's events-derived lane index is always empty in production.
 *
 * So `lane_opened` derives its laneId from the lane it opens. Everything else
 * keeps the Matriarch default; `overrides.laneId` still wins.
 */
export function makeEvent(
  seq: Seq,
  payload: EventPayload,
  overrides: Partial<NormalizedEvent> = {},
): NormalizedEvent {
  return {
    id: seq,
    podId: 'pod-1',
    laneId: payload.type === 'lane_opened' ? payload.lane.id : 'lane-matriarch',
    seq,
    type: payload.type,
    payload,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * A dispatch event. `name` is a PARAMETER on purpose: the tool is `Agent` on
 * CLI 2.1.235 and `Task` on older ones, and the point of the dispatch tests is
 * that the renderer does not look at this value at all.
 */
export function makeDispatchEvent(
  seq: Seq,
  name: string,
  dispatchedLaneId: LaneId,
  overrides: Partial<NormalizedEvent> = {},
): NormalizedEvent {
  return makeEvent(
    seq,
    {
      type: 'tool_use',
      toolUseId: `toolu_${seq}`,
      name,
      input: { subagent_type: 'reviewer', description: 'Review the diff' },
      dispatchedLaneId,
    },
    overrides,
  );
}

/**
 * THE 2026-08-20 FIRST RUN, IN PROPORTION. This is the stream the noise filter
 * is sized against, and the reason a three-event fixture proves nothing about
 * it: that Pod stored 109 events, 53 of them `system`, against 11
 * `assistant_text`. A first-run Pod fills its Matriarch lane with hook plumbing
 * before the model says anything.
 *
 * The measured subtype histogram is `hook_started` 10, `hook_progress` 8,
 * `task_progress` 8, `hook_response` 6, `thinking_tokens` 5, `init` 4,
 * `result` 4, `rate_limit_event` 2 — which accounts for 47 of the 53. The
 * remaining 6 are emitted as an UNNAMED subtype on purpose: the filter is
 * keyed on the event TYPE and never on the subtype, so an unfamiliar subtype
 * must be hidden exactly like a familiar one.
 *
 * Seqs interleave rather than arriving in type blocks, so a filter that
 * appended restored events at the end would be visible against it.
 */
export const FIRST_RUN_SYSTEM_SUBTYPES: readonly [string, number][] = [
  ['hook_started', 10],
  ['hook_progress', 8],
  ['task_progress', 8],
  ['hook_response', 6],
  ['thinking_tokens', 5],
  ['init', 4],
  ['result', 4],
  ['rate_limit_event', 2],
  ['some_subtype_this_build_has_never_seen', 6],
];

export function makeFirstRunEvents(): NormalizedEvent[] {
  const systemPayloads: EventPayload[] = [];
  for (const [subtype, count] of FIRST_RUN_SYSTEM_SUBTYPES) {
    for (let i = 0; i < count; i += 1) {
      systemPayloads.push({ type: 'system', subtype, data: { i } });
    }
  }

  const others: EventPayload[] = [
    { type: 'thinking', text: 'pondering' },
    { type: 'lane_opened', lane: makeCalf('lane-calf-1') },
    { type: 'lane_closed', laneId: 'lane-calf-1', status: 'done' },
    { type: 'error', message: 'the process died', exitCode: 137 },
    { type: 'malformed', rawLine: '{not json', parseError: 'Unexpected token' },
  ];
  for (let i = 0; i < 11; i += 1) {
    others.push({ type: 'assistant_text', text: `assistant turn ${i + 1}` });
  }

  // Interleave: roughly five system rows for every one of everything else,
  // which is about the ratio the run actually produced.
  const payloads: EventPayload[] = [];
  let s = 0;
  let o = 0;
  while (s < systemPayloads.length || o < others.length) {
    for (let k = 0; k < 5 && s < systemPayloads.length; k += 1) payloads.push(systemPayloads[s++]!);
    if (o < others.length) payloads.push(others[o++]!);
  }

  return payloads.map((payload, i) => makeEvent(i + 1, payload));
}

/**
 * The startup-reconciliation notice, in the EXACT shape
 * `pod-manager.ts` `#appendReconciliationEvents` writes it: `type: 'system'`,
 * `subtype: STARTUP_RECONCILIATION_SUBTYPE`, and a `data` carrying the same
 * string again as `subtypeMarker` (`startup-reconciliation.ts`,
 * `StartupReconciliationData`).
 *
 * A fixture that stamped only one of the two carriers would let the filter's
 * exemption pass while the real notice stayed hidden, so both are here.
 *
 * BOTH VALUES COME FROM THE PRODUCER'S OWN DEFINITION, re-exported onward for
 * the suites that already import them from here. This file used to declare its
 * own copy of the reason sentence and its own two marker literals, which is
 * what made the fixture agree with the filter no matter what the boot sweep
 * actually writes — a fixture that cannot disagree with the code under test
 * proves nothing about it.
 */
export { STARTUP_RECONCILIATION_REASON };

export function makeReconciliationEvent(
  seq: Seq,
  overrides: Partial<NormalizedEvent> = {},
): NormalizedEvent {
  return makeEvent(
    seq,
    {
      type: 'system',
      subtype: STARTUP_RECONCILIATION_SUBTYPE,
      data: {
        subtypeMarker: STARTUP_RECONCILIATION_SUBTYPE,
        reason: STARTUP_RECONCILIATION_REASON,
        statusBefore: 'running',
        statusAfter: 'closed',
        orphanedLaneIds: ['lane-matriarch', 'lane-calf-1'],
        at: '2026-01-02T00:00:00.000Z',
      },
    },
    overrides,
  );
}

/**
 * A conversation boundary, in the EXACT shape the lane router stores one: a
 * Matriarch `system` event whose `subtype` is the marker and whose `data` is
 * the CLI message's own fields PLUS `subtypeMarker`, the same marker again.
 *
 *   cleared   (/clear)   — `data` keeps the SDK's top-level `conversation_reset`
 *                          fields: `type`, `new_conversation_id`, `uuid`,
 *                          `session_id`.
 *   compacted (/compact) — `data` keeps the SDK `system` message's fields:
 *                          `type`, `subtype` (`compact_boundary`),
 *                          `compact_metadata`, `uuid`, `session_id`.
 *
 * TYPED AS THE SHARED PAYLOAD, so a change to what the router promises to
 * store breaks this fixture at compile time rather than leaving it agreeing
 * with the renderer about a shape the router no longer writes. Both carriers
 * read the marker's single definition; neither is spelled out here.
 */
export function makeConversationBoundaryEvent(
  seq: Seq,
  marker: ConversationBoundarySubtype,
  overrides: Partial<NormalizedEvent> = {},
): NormalizedEvent {
  const payload: ConversationBoundaryPayload =
    marker === CONVERSATION_CLEARED_SUBTYPE
      ? {
          type: 'system',
          subtype: marker,
          data: {
            type: 'conversation_reset',
            new_conversation_id: `new-conversation-${seq}`,
            uuid: `reset-uuid-${seq}`,
            session_id: 'session-1',
            subtypeMarker: marker,
          },
        }
      : {
          type: 'system',
          subtype: marker,
          data: {
            type: 'system',
            subtype: 'compact_boundary',
            compact_metadata: { trigger: 'manual', pre_tokens: 48213 },
            uuid: `compact-uuid-${seq}`,
            session_id: 'session-1',
            subtypeMarker: marker,
          },
        };
  return makeEvent(seq, payload, overrides);
}

/**
 * An informational banner, in the EXACT shape the lane router stores a
 * displayable one: a Matriarch `system` event whose `subtype` is the banner
 * marker and whose `data` is the CLI message's own fields — `type`, `subtype`
 * (the CLI's `informational`), `level`, `content`, `uuid`, `session_id` — PLUS
 * `subtypeMarker`, the same marker again.
 *
 * TYPED AS THE SHARED PAYLOAD, so a change to what the router promises to
 * store breaks this fixture at compile time rather than leaving it agreeing
 * with the renderer about a shape the router no longer writes. Both carriers
 * read the marker's single definition; neither is spelled out here.
 *
 * `options.preventContinuation`, when given, is stored as the CLI's own
 * `prevent_continuation` field in `data`, as the router keeps it when the CLI
 * sent it. Left out, `data` carries no such key, exactly as before the option
 * existed.
 */
export function makeInformationalBannerEvent(
  seq: Seq,
  level: InformationalLevel,
  content: string,
  overrides: Partial<NormalizedEvent> = {},
  options: { readonly preventContinuation?: boolean } = {},
): NormalizedEvent {
  const { preventContinuation } = options;
  const payload: InformationalBannerPayload = {
    type: 'system',
    subtype: INFORMATIONAL_BANNER_SUBTYPE,
    data: {
      type: 'system',
      subtype: 'informational',
      level,
      content,
      uuid: `informational-uuid-${seq}`,
      session_id: 'session-1',
      ...(preventContinuation === undefined ? {} : { prevent_continuation: preventContinuation }),
      subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE,
    },
  };
  return makeEvent(seq, payload, overrides);
}

export function makeView(events: NormalizedEvent[], overrides: Partial<TranscriptView> = {}): TranscriptView {
  const last = events.at(-1);
  return {
    laneId: 'lane-matriarch',
    events,
    phase: 'ready',
    error: null,
    highWaterSeq: last === undefined ? 0 : last.seq,
    ...overrides,
  };
}

export function makeLane(overrides: Partial<Lane> = {}): Lane {
  return {
    id: 'lane-matriarch',
    podId: 'pod-1',
    kind: 'matriarch',
    toolUseId: null,
    agentId: null,
    parentLaneId: null,
    depth: 0,
    subagentType: null,
    description: null,
    status: 'running',
    startedAt: '2026-01-01T00:00:00.000Z',
    endedAt: null,
    resumedAt: null,
    ...overrides,
  };
}

export function makeCalf(id: LaneId, overrides: Partial<Lane> = {}): Lane {
  return makeLane({
    id,
    kind: 'calf',
    toolUseId: `toolu_${id}`,
    agentId: `agent_${id}`,
    parentLaneId: 'lane-matriarch',
    depth: 1,
    subagentType: 'reviewer',
    description: `work for ${id}`,
    ...overrides,
  });
}

/**
 * Give a jsdom element real scroll geometry.
 *
 * jsdom performs no layout: `scrollHeight` and `clientHeight` are hard-coded to
 * 0 and the `scrollTop` setter is a no-op. Scroll BEHAVIOUR is therefore
 * untestable until the three are backed by something, so they are defined on
 * the instance — `scrollTop` as a real read/write cell so the component's
 * writes are observable.
 */
export function stubScrollGeometry(
  el: HTMLElement,
  geometry: { scrollHeight: number; clientHeight: number; scrollTop?: number },
): void {
  let scrollTop = geometry.scrollTop ?? 0;
  Object.defineProperty(el, 'scrollHeight', { value: geometry.scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: geometry.clientHeight, configurable: true });
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (next: number) => {
      scrollTop = next;
    },
  });
}

/**
 * Scroll geometry whose `scrollHeight` is DERIVED FROM THE CONTENT, read at
 * the moment it is asked for: every rendered event row (`transcript-event:<seq>`)
 * is `rowHeight` tall, and nothing else has height.
 *
 * `stubScrollGeometry` pins `scrollHeight` to a constant, which is fine for an
 * append but useless for a prepend: the question there is whether `scrollTop`
 * grew by the height the render inserted, and a constant the test resets
 * between renders would let the test supply the very number the component is
 * supposed to work out. Here the rows the component actually rendered are the
 * only source of the height.
 */
export function stubRowDerivedScrollGeometry(
  el: HTMLElement,
  geometry: { rowHeight: number; clientHeight: number; scrollTop?: number },
): void {
  let scrollTop = geometry.scrollTop ?? 0;
  Object.defineProperty(el, 'scrollHeight', {
    configurable: true,
    get: () => el.querySelectorAll('[data-testid^="transcript-event:"]').length * geometry.rowHeight,
  });
  Object.defineProperty(el, 'clientHeight', { value: geometry.clientHeight, configurable: true });
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (next: number) => {
      scrollTop = next;
    },
  });
}
