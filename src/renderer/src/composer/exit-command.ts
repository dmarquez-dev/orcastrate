/**
 * `/exit`: the one slash command Orcastrate owns. Pure: no state, no React,
 * no IPC.
 *
 * A draft is `/exit` exactly when it reads `/exit` once leading and trailing
 * whitespace is trimmed. Case-sensitive, no alias, no arguments: `/Exit` and
 * `/exit now` are ordinary messages and are sent verbatim. What `/exit` does
 * (stop the Pod) is the connector's business, not this module's.
 *
 * The autocomplete offers it as its own entry, first, because the list shows
 * at most five rows and an entry further down could be cut off. An entry the
 * Pod reports under the same name is dropped, so `/exit` is listed once.
 */

import type { SlashCommandInfo } from '@shared/contracts/ipc';

const EXIT_TEXT = '/exit';

export function isExitCommand(text: string): boolean {
  return text.trim() === EXIT_TEXT;
}

export const EXIT_SLASH_COMMAND: SlashCommandInfo = {
  name: 'exit',
  description: 'Stop this Pod',
  argumentHint: '',
  aliases: [],
};

/**
 * `EXIT_SLASH_COMMAND` first, then `commands` in their order, minus any entry
 * named `exit`.
 */
export function withOrcastrateCommands(commands: readonly SlashCommandInfo[]): SlashCommandInfo[] {
  return [EXIT_SLASH_COMMAND, ...commands.filter((command) => command.name !== EXIT_SLASH_COMMAND.name)];
}
