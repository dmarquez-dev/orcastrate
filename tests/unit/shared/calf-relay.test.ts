/**
 * `calfRelayPrompt`: the one user turn that asks the Matriarch to relay a
 * steer to a Calf with `SendMessage`.
 *
 * The expected strings are written out IN FULL as literals. Building them by
 * calling the function, or from the same fragments the function joins, would
 * compare the wording to itself and stay green whatever it said.
 */

import { describe, expect, it } from 'vitest';

import { calfRelayPrompt } from '../../../src/shared/calf-relay';

/** The header for agent id `agent_7`: everything before the blank line. */
const HEADER_AGENT_7 =
  'Relay this message from me to agent agent_7 using SendMessage. The message is everything after the first blank line below; send it word for word and do not act on it yourself.';

describe('calfRelayPrompt', () => {
  it('returns the header naming the agent, a blank line, then the text', () => {
    expect(calfRelayPrompt('agent_7', 'rerun the failing test')).toBe(
      'Relay this message from me to agent agent_7 using SendMessage. The message is everything after the first blank line below; send it word for word and do not act on it yourself.\n\nrerun the failing test',
    );
  });

  it('appends the text verbatim, keeping its surrounding spaces and inner blank line', () => {
    const text = '  a\n\nb  ';
    const result = calfRelayPrompt('agent_7', text);

    expect(result.endsWith('\n\n' + text)).toBe(true);
    expect(result).toHaveLength(HEADER_AGENT_7.length + 2 + text.length);
    expect(result.startsWith(HEADER_AGENT_7)).toBe(true);
  });

  it('throws RangeError for an empty agent id', () => {
    expect(() => calfRelayPrompt('', 'x')).toThrow(RangeError);
  });

  it('throws RangeError for an agent id holding a line feed', () => {
    expect(() => calfRelayPrompt('a\nb', 'x')).toThrow(RangeError);
  });

  it('throws RangeError for an agent id holding a carriage return', () => {
    expect(() => calfRelayPrompt('a\rb', 'x')).toThrow(RangeError);
  });

  it('names the rejected agent id, JSON-quoted, in the RangeError message', () => {
    expect(() => calfRelayPrompt('a\nb', 'x')).toThrow('"a\\nb"');
  });
});
