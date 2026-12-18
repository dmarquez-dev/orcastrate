/**
 * The relay framing: the single user turn Orcastrate sends the Matriarch to
 * pass a steer on to one running Calf.
 *
 * There is no host API that puts text into a sub-agent, so a steer reaches a
 * Calf only through the Matriarch calling `SendMessage`. This module is the
 * ONE place the wording of that request is written. The runner pushes this
 * string into the streaming input and the manager persists the same string as
 * the Matriarch-lane `user_message`, so the transcript row and the pending-echo
 * record hold, byte for byte, the text the CLI received. Neither writes the
 * wording a second time.
 */

import type { AgentId } from './contracts/events';

/**
 * Returns EXACTLY the concatenation of:
 *
 *   'Relay this message from me to agent '
 *   + agentId
 *   + ' using SendMessage. The message is everything after the first blank'
 *   + ' line below; send it word for word and do not act on it yourself.'
 *   + '\n\n'
 *   + text
 *
 * - `text` is appended VERBATIM: not trimmed, not escaped, not truncated. It
 *   may contain anything, blank lines included. The header names the FIRST
 *   blank line as the separator and holds no line break itself, so nothing in
 *   `text` can move the separator.
 * - Throws `RangeError` when `agentId` is the empty string or contains a line
 *   feed or a carriage return, because a line break in the header would make
 *   the separator ambiguous. The message names the rejected `agentId`,
 *   JSON-quoted. The IPC layer classifies a `RangeError` as `INVALID_ARGUMENT`.
 * - Pure: no I/O and no clock; the same inputs give the same string.
 */
export function calfRelayPrompt(agentId: AgentId, text: string): string {
  if (agentId === '' || agentId.includes('\n') || agentId.includes('\r')) {
    throw new RangeError(
      `calfRelayPrompt: agentId must be non-empty and hold no line break, got ${JSON.stringify(agentId)}`,
    );
  }
  return (
    'Relay this message from me to agent ' +
    agentId +
    ' using SendMessage. The message is everything after the first blank' +
    ' line below; send it word for word and do not act on it yourself.' +
    '\n\n' +
    text
  );
}
