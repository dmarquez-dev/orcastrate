/**
 * `user` messages the CLI adds itself, flagged `isSynthetic` or `isReplay`.
 *
 * After /compact the CLI emits two `user` lines nobody typed: the continuation
 * summary (`isSynthetic: true`) and the replayed local-command output
 * (`isReplay: true`). `07-compact.ndjson` captures both. A `user` message is
 * FLAGGED when either field is the boolean `true`; a flagged message with at
 * least one text block yields exactly ONE `system` event in place of its text
 * (subtype `SYNTHETIC_USER_MESSAGE_SUBTYPE` when `isSynthetic` is `true`,
 * otherwise `REPLAYED_USER_MESSAGE_SUBTYPE`) and no `user_message`. Its
 * non-text blocks route as they always did. An unflagged `user` message, and
 * one whose flag is anything but the boolean `true`, still yields one
 * `user_message` per text block on the lane its `parent_tool_use_id` names.
 *
 * Fixture-driven assertions compare against the line's own content, never a
 * literal of CLI or model prose (fixture-corpus.md §4). The two CLI-added
 * lines are found by their flags, not by line number.
 */

import { describe, expect, it } from 'vitest';

import type { NewEvent } from '../../src/shared/contracts/events';
import {
  CONVERSATION_COMPACTED_SUBTYPE,
  REPLAYED_USER_MESSAGE_SUBTYPE,
  SYNTHETIC_USER_MESSAGE_SUBTYPE,
} from '../../src/main/lane';
import {
  MATRIARCH_LANE_ID,
  fixtureMessages,
  makeRouter,
  ofType,
  replay,
} from './helpers';

const COMPACT_FIXTURE = '07-compact.ndjson';

const BASELINE_FIXTURES: readonly (readonly [string, number])[] = [
  ['01-parallel-dispatch.ndjson', 2],
  ['02-nested-dispatch.ndjson', 2],
  ['03-tool-result-close.ndjson', 1],
  ['04-orphaned-calf.ndjson', 0],
  ['05-malformed.ndjson', 1],
  ['06-permission-prompt.ndjson', 1],
];

interface SystemPayloadShape {
  type: 'system';
  subtype: string;
  data: unknown;
}

function systemPayload(event: NewEvent): SystemPayloadShape {
  return event.payload as SystemPayloadShape;
}

/** The text blocks of a raw line's `message.content`, read from the line itself. */
function rawTextBlocks(line: Record<string, unknown>): string[] {
  const inner = line['message'];
  if (typeof inner !== 'object' || inner === null) return [];
  const content = (inner as Record<string, unknown>)['content'];
  if (typeof content === 'string') return content.length > 0 ? [content] : [];
  if (!Array.isArray(content)) return [];
  const texts: string[] = [];
  for (const block of content) {
    if (typeof block !== 'object' || block === null) continue;
    const record = block as Record<string, unknown>;
    if (record['type'] === 'text' && typeof record['text'] === 'string') texts.push(record['text']);
  }
  return texts;
}

function isFlagged(line: Record<string, unknown>): boolean {
  return line['isSynthetic'] === true || line['isReplay'] === true;
}

/** The 0-based index of the only 07 line whose `field` is `true`. */
function onlyLineFlagged(field: 'isSynthetic' | 'isReplay'): number {
  const indices: number[] = [];
  fixtureMessages(COMPACT_FIXTURE).forEach((line, index) => {
    if (line !== null && line[field] === true) indices.push(index);
  });
  expect(indices, `07 lines with ${field} === true`).toHaveLength(1);
  return indices[0]!;
}

function userText(
  text: string,
  extra: Record<string, unknown> = {},
  parentToolUseId: string | null = null,
): Record<string, unknown> {
  return {
    type: 'user',
    parent_tool_use_id: parentToolUseId,
    ...extra,
    message: { role: 'user', content: [{ type: 'text', text }] },
  };
}

// ---------------------------------------------------------------------------
// 07-compact: the two CLI-added lines
// ---------------------------------------------------------------------------

describe('07-compact: CLI-added user lines', () => {
  it('replaying 07 yields no user_message event', () => {
    expect(ofType(replay(COMPACT_FIXTURE).events, 'user_message')).toHaveLength(0);
  });

  it('replaying 07 yields no malformed event', () => {
    expect(ofType(replay(COMPACT_FIXTURE).events, 'malformed')).toHaveLength(0);
  });

  it('the only isSynthetic line yields one Matriarch system event with the synthetic subtype and the line as data and raw', () => {
    const index = onlyLineFlagged('isSynthetic');
    const line = fixtureMessages(COMPACT_FIXTURE)[index]!;
    const produced = replay(COMPACT_FIXTURE).perLine[index]!;

    expect(produced).toHaveLength(1);
    const event = produced[0]!;
    expect(event.type).toBe('system');
    expect(event.laneId).toBe(MATRIARCH_LANE_ID);
    expect(systemPayload(event).subtype).toBe(SYNTHETIC_USER_MESSAGE_SUBTYPE);
    expect(systemPayload(event).data).toEqual(line);
    expect(event.raw).toEqual(line);
  });

  it('the only isReplay line yields one Matriarch system event with the replayed subtype and the line as data and raw', () => {
    const index = onlyLineFlagged('isReplay');
    const line = fixtureMessages(COMPACT_FIXTURE)[index]!;
    const produced = replay(COMPACT_FIXTURE).perLine[index]!;

    expect(produced).toHaveLength(1);
    const event = produced[0]!;
    expect(event.type).toBe('system');
    expect(event.laneId).toBe(MATRIARCH_LANE_ID);
    expect(systemPayload(event).subtype).toBe(REPLAYED_USER_MESSAGE_SUBTYPE);
    expect(systemPayload(event).data).toEqual(line);
    expect(event.raw).toEqual(line);
  });
});

// ---------------------------------------------------------------------------
// 01-06: unflagged user text still routes as user_message
// ---------------------------------------------------------------------------

describe('01-06: unflagged user text blocks', () => {
  it('the raw-line population and the replayed user_message count are both 7', () => {
    let fromLines = 0;
    let replayed = 0;
    for (const [file] of BASELINE_FIXTURES) {
      for (const line of fixtureMessages(file)) {
        if (line === null || line['type'] !== 'user' || isFlagged(line)) continue;
        fromLines += rawTextBlocks(line).length;
      }
      replayed += ofType(replay(file).events, 'user_message').length;
    }
    expect(fromLines).toBe(7);
    expect(replayed).toBe(fromLines);
  });

  it.each(BASELINE_FIXTURES)(
    '%s yields %i user_message events, each on its parent_tool_use_id lane with its line text',
    (file, expectedCount) => {
      const replayed = replay(file);
      const lines = fixtureMessages(file);

      const expected: { laneId: string; text: string }[] = [];
      lines.forEach((line) => {
        if (line === null || line['type'] !== 'user' || isFlagged(line)) return;
        const parent = line['parent_tool_use_id'];
        for (const text of rawTextBlocks(line)) {
          const lane = typeof parent === 'string' ? replayed.router.getLaneByToolUseId(parent) : null;
          expected.push({ laneId: lane === null ? MATRIARCH_LANE_ID : lane.id, text });
        }
      });

      const actual = ofType(replayed.events, 'user_message').map((event) => ({
        laneId: event.laneId,
        text: (event.payload as { text: string }).text,
      }));

      expect(expected).toHaveLength(expectedCount);
      expect(actual).toEqual(expected);
    },
  );
});

// ---------------------------------------------------------------------------
// Hand-built messages
// ---------------------------------------------------------------------------

describe('hand-built user messages', () => {
  it('an unflagged Matriarch text message yields one Matriarch user_message with its text', () => {
    const router = makeRouter();
    const events = router.ingest(userText('hand-built prompt'));

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('user_message');
    expect(events[0]!.laneId).toBe(MATRIARCH_LANE_ID);
    expect(events[0]!.payload).toEqual({ type: 'user_message', text: 'hand-built prompt' });
  });

  it('isSynthetic: false with no isReplay key yields one user_message', () => {
    const router = makeRouter();
    const events = router.ingest(userText('hand-built prompt', { isSynthetic: false }));

    expect(events.map((event) => event.type)).toEqual(['user_message']);
  });

  it.each([
    ['isSynthetic', 'true'],
    ['isSynthetic', 1],
    ['isReplay', 'true'],
    ['isReplay', 1],
  ] as const)('%s: %j (not the boolean true) yields one user_message and no system event', (field, value) => {
    const router = makeRouter();
    const events = router.ingest(userText('hand-built prompt', { [field]: value }));

    expect(ofType(events, 'user_message')).toHaveLength(1);
    expect(ofType(events, 'system')).toHaveLength(0);
  });

  it('isSynthetic: true with [text, tool_result] yields the synthetic system event, then the tool_result, and no user_message', () => {
    const router = makeRouter();
    const events = router.ingest({
      type: 'user',
      parent_tool_use_id: null,
      isSynthetic: true,
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'hand-built summary' },
          { type: 'tool_result', tool_use_id: 'hand-result-1', content: 'hand-built output' },
        ],
      },
    });

    expect(events.map((event) => event.type)).toEqual(['system', 'tool_result']);
    expect(systemPayload(events[0]!).subtype).toBe(SYNTHETIC_USER_MESSAGE_SUBTYPE);
    expect((events[1]!.payload as { toolUseId: string }).toolUseId).toBe('hand-result-1');
    expect(ofType(events, 'user_message')).toHaveLength(0);
  });

  it('isReplay: true with two text blocks yields exactly one replayed system event and no user_message', () => {
    const router = makeRouter();
    const events = router.ingest({
      type: 'user',
      parent_tool_use_id: null,
      isReplay: true,
      message: {
        role: 'user',
        content: [
          { type: 'text', text: 'hand-built first' },
          { type: 'text', text: 'hand-built second' },
        ],
      },
    });

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('system');
    expect(systemPayload(events[0]!).subtype).toBe(REPLAYED_USER_MESSAGE_SUBTYPE);
    expect(ofType(events, 'user_message')).toHaveLength(0);
  });

  it('isSynthetic: true and isReplay: true together yield one system event with the synthetic subtype', () => {
    const router = makeRouter();
    const events = router.ingest(userText('hand-built summary', { isSynthetic: true, isReplay: true }));

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('system');
    expect(systemPayload(events[0]!).subtype).toBe(SYNTHETIC_USER_MESSAGE_SUBTYPE);
  });

  it('a flagged message whose parent_tool_use_id names an open Calf yields its system event on that Calf lane', () => {
    const router = makeRouter();
    router.ingest({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: 'hand-dispatch-1',
            name: 'Agent',
            input: { subagent_type: 'general-purpose', description: 'hand-built task' },
          },
        ],
      },
    });
    const calf = router.getLaneByToolUseId('hand-dispatch-1');
    expect(calf).not.toBeNull();

    const events = router.ingest(userText('hand-built summary', { isSynthetic: true }, 'hand-dispatch-1'));

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('system');
    expect(events[0]!.laneId).toBe(calf!.id);
    expect(events[0]!.laneId).not.toBe(MATRIARCH_LANE_ID);
  });

  it('isReplay: true with a top-level subtypeMarker strips it from data and keeps it in raw', () => {
    const router = makeRouter();
    const message = userText('hand-built output', {
      isReplay: true,
      subtypeMarker: CONVERSATION_COMPACTED_SUBTYPE,
    });
    const events = router.ingest(message);

    expect(events).toHaveLength(1);
    expect(events[0]!.type).toBe('system');
    expect(systemPayload(events[0]!).subtype).toBe(REPLAYED_USER_MESSAGE_SUBTYPE);
    const data = systemPayload(events[0]!).data as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(data, 'subtypeMarker')).toBe(false);
    expect((events[0]!.raw as Record<string, unknown>)['subtypeMarker']).toBe(CONVERSATION_COMPACTED_SUBTYPE);
  });
});
