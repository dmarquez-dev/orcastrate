/**
 * `08-slash-commands.ndjson` replayed: typed slash commands and a skill.
 *
 * 08 is one session of seven turns, in the prompt order
 * `probe/capture-slash.mjs` fixes: a model prompt; then `/context`, `/model`,
 * `/effort` and `/theme`; then a project skill invoked by its slash name; then
 * a second model prompt. A turn is the lines after the previous `result`
 * through its own `result`.
 *
 * What 08 records, and what this file pins:
 *
 *   - Turns 2-5 bypassed the model loop. Their `result` lines carry no
 *     `terminal_reason` key; the other three `result` lines carry one. Each
 *     bypassed turn sends its text as ONE `assistant` message whose
 *     `message.model` is `<synthetic>`, before its `result`. The router yields
 *     exactly one Matriarch `assistant_text` per bypassed turn, from that
 *     synthetic message, and the bypassed `result` yields only its Matriarch
 *     `system` `result:success` event: Matriarch text already arrived since the
 *     previous `result`, so the result string is not shown a second time.
 *   - The skill turn routes as an ordinary model turn: no `user_message`, one
 *     Matriarch `assistant_text` from its text-bearing `assistant` line, and a
 *     `result` that yields only its `system` `result:success` event.
 *   - The CLI echoed none of the typed commands nor the skill invocation as a
 *     `user` message: 08 holds no `user` line, and its replay yields no
 *     `user_message`.
 *   - 08 holds no `local_command_output` message, so it pins no
 *     `local_command_output` mapping. That mapping is pinned only by the
 *     hand-built SDK-shaped messages in
 *     `tests/router/slash-command-output.test.ts`.
 *   - Replaying 08 yields no `malformed` event.
 *
 * Every assertion is on structure (fixture-corpus.md §4). Text is read from the
 * fixture line itself, never written as a literal of model or CLI prose, and
 * turns and lines are found by their fields and by turn order, never by line
 * number.
 */

import { describe, expect, it } from 'vitest';

import type { NewEvent } from '../../src/shared/contracts/events';
import { MATRIARCH_LANE_ID, fixtureMessages, ofType, replay } from './helpers';

const SLASH_FIXTURE = '08-slash-commands.ndjson';
const COMPACT_FIXTURE = '07-compact.ndjson';

/**
 * Turn numbers (1-based) in the prompt order `probe/capture-slash.mjs` fixes:
 * turns 2-5 are `/context`, `/model`, `/effort` and `/theme`; turn 6 is the
 * skill invocation.
 */
const BYPASSED_TURNS = [2, 3, 4, 5] as const;
const SKILL_TURN = 6;

type Line = Record<string, unknown>;

interface Turn {
  /** 1-based turn number, in `result` order. */
  number: number;
  /** 0-based fixture-line indices, the turn's own `result` last. */
  indices: number[];
  /** 0-based fixture-line index of the turn's `result`. */
  resultIndex: number;
}

/** 08 split into turns: each runs from after the previous `result` through its own. */
function slashTurns(): Turn[] {
  const turns: Turn[] = [];
  let start = 0;
  fixtureMessages(SLASH_FIXTURE).forEach((line, index) => {
    if (line === null || line['type'] !== 'result') return;
    const indices: number[] = [];
    for (let i = start; i <= index; i += 1) indices.push(i);
    turns.push({ number: turns.length + 1, indices, resultIndex: index });
    start = index + 1;
  });
  return turns;
}

function turnNumbered(number: number): Turn {
  const turn = slashTurns().find((candidate) => candidate.number === number);
  if (turn === undefined) throw new Error(`08 has no turn ${number}`);
  return turn;
}

function lineAt(index: number): Line {
  const line = fixtureMessages(SLASH_FIXTURE)[index];
  if (line === null || line === undefined) throw new Error(`08 line index ${index} is not a JSON object`);
  return line;
}

function turnEvents(perLine: NewEvent[][], turn: Turn): NewEvent[] {
  return turn.indices.flatMap((index) => perLine[index]!);
}

function matriarchTexts(events: NewEvent[]): NewEvent[] {
  return ofType(events, 'assistant_text').filter((event) => event.laneId === MATRIARCH_LANE_ID);
}

/** The turn's `assistant` lines, as 0-based fixture-line indices. */
function assistantIndices(turn: Turn): number[] {
  return turn.indices.filter((index) => lineAt(index)['type'] === 'assistant');
}

/** The text blocks of a raw line's `message.content`, read from the line itself. */
function rawTextBlocks(line: Line): string[] {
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

function messageModel(line: Line): unknown {
  const inner = line['message'];
  if (typeof inner !== 'object' || inner === null) return undefined;
  return (inner as Record<string, unknown>)['model'];
}

function countOfType(file: string, type: string): number {
  return fixtureMessages(file).filter((line) => line !== null && line['type'] === type).length;
}

function isLocalCommandOutput(line: Line | null): boolean {
  return line !== null && line['subtype'] === 'local_command_output';
}

function systemSubtype(event: NewEvent): unknown {
  return (event.payload as { subtype?: unknown }).subtype;
}

function expectOnlyMatriarchResultSuccess(events: NewEvent[]): void {
  expect(events).toHaveLength(1);
  expect(events[0]!.type).toBe('system');
  expect(events[0]!.laneId).toBe(MATRIARCH_LANE_ID);
  expect(systemSubtype(events[0]!)).toBe('result:success');
}

// ---------------------------------------------------------------------------
// Which turns bypassed the model loop
// ---------------------------------------------------------------------------

describe('08-slash-commands: bypassed turns', () => {
  it('the result lines with no terminal_reason key are exactly the 2nd-5th of 7; the other three carry it', () => {
    const results = fixtureMessages(SLASH_FIXTURE).filter(
      (line): line is Line => line !== null && line['type'] === 'result',
    );
    expect(results).toHaveLength(7);

    const withoutKey: number[] = [];
    const withKey: number[] = [];
    results.forEach((line, index) => {
      const position = index + 1;
      if (Object.prototype.hasOwnProperty.call(line, 'terminal_reason')) withKey.push(position);
      else withoutKey.push(position);
    });

    expect(withoutKey).toEqual([...BYPASSED_TURNS]);
    expect(withKey).toEqual([1, 6, 7]);
  });

  it.each(BYPASSED_TURNS)('turn %i yields exactly one Matriarch assistant_text', (number) => {
    const replayed = replay(SLASH_FIXTURE);
    const texts = matriarchTexts(turnEvents(replayed.perLine, turnNumbered(number)));

    expect(texts).toHaveLength(1);
  });

  it.each(BYPASSED_TURNS)(
    "turn %i's Matriarch assistant_text comes from its only assistant line, a <synthetic> one, with that line's text",
    (number) => {
      const turn = turnNumbered(number);
      const replayed = replay(SLASH_FIXTURE);

      const assistants = assistantIndices(turn);
      expect(assistants).toHaveLength(1);
      const line = lineAt(assistants[0]!);
      expect(messageModel(line)).toBe('<synthetic>');
      const blocks = rawTextBlocks(line);
      expect(blocks).toHaveLength(1);

      const texts = matriarchTexts(turnEvents(replayed.perLine, turn));
      expect(texts).toHaveLength(1);
      expect(texts[0]!.raw).toEqual(line);
      expect(texts[0]!.payload).toEqual({ type: 'assistant_text', text: blocks[0] });
    },
  );

  it.each(BYPASSED_TURNS)(
    "turn %i's result line yields exactly one event, a Matriarch system result:success",
    (number) => {
      const replayed = replay(SLASH_FIXTURE);

      expectOnlyMatriarchResultSuccess(replayed.perLine[turnNumbered(number).resultIndex]!);
    },
  );
});

// ---------------------------------------------------------------------------
// The skill turn
// ---------------------------------------------------------------------------

describe('08-slash-commands: skill turn', () => {
  it('routes as an ordinary model turn: no user_message, one result:success event, one assistant_text from its text line', () => {
    const turn = turnNumbered(SKILL_TURN);
    const replayed = replay(SLASH_FIXTURE);
    const events = turnEvents(replayed.perLine, turn);

    expect(ofType(events, 'user_message')).toHaveLength(0);

    expectOnlyMatriarchResultSuccess(replayed.perLine[turn.resultIndex]!);

    const textLines = assistantIndices(turn).filter((index) => rawTextBlocks(lineAt(index)).length > 0);
    expect(textLines).toHaveLength(1);
    const textIndex = textLines[0]!;
    const line = lineAt(textIndex);

    const fromLine = matriarchTexts(replayed.perLine[textIndex]!);
    expect(fromLine).toHaveLength(1);
    expect(fromLine[0]!.raw).toEqual(line);

    const inTurn = matriarchTexts(events);
    expect(inTurn).toHaveLength(1);
    expect(inTurn[0]!.raw).toEqual(line);
  });
});

// ---------------------------------------------------------------------------
// What 08 does not record
// ---------------------------------------------------------------------------

describe('08-slash-commands: absences', () => {
  it('08 holds no user line (the same counter finds 07\'s two) and its replay yields no user_message', () => {
    expect(countOfType(COMPACT_FIXTURE, 'user')).toBe(2);
    expect(countOfType(SLASH_FIXTURE, 'user')).toBe(0);
    expect(ofType(replay(SLASH_FIXTURE).events, 'user_message')).toHaveLength(0);
  });

  it('08 holds no local_command_output line (the predicate matches a hand-built one)', () => {
    expect(
      isLocalCommandOutput({
        type: 'system',
        subtype: 'local_command_output',
        content: 'hand-built output',
      }),
    ).toBe(true);
    expect(isLocalCommandOutput({ type: 'system', subtype: 'init' })).toBe(false);

    expect(fixtureMessages(SLASH_FIXTURE).filter(isLocalCommandOutput)).toHaveLength(0);
  });

  it('replaying 08 yields no malformed event', () => {
    expect(ofType(replay(SLASH_FIXTURE).events, 'malformed')).toHaveLength(0);
  });
});
