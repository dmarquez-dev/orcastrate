/**
 * Which slash commands the composer offers for a draft. Pure: no state, no
 * React, no IPC.
 *
 * The rules, in full:
 * - The draft must match /^\/(\S*)$/: a leading `/` and no whitespace after
 *   it anywhere, a newline included. Anything else offers nothing.
 * - Let `p` be the captured text after `/`, lowercased. The match ignores
 *   case: both sides are lowercased with `toLowerCase()` before comparing.
 * - A command is a PREFIX match when its lowercased `name`, or any one of its
 *   lowercased `aliases`, starts with `p`. A bare `/` captures `''`, which
 *   every command matches this way.
 * - A command that is not a prefix match is a SUBSEQUENCE match when its
 *   lowercased `name`, or any one of its lowercased `aliases`, holds every
 *   character of `p` in order, gaps allowed: `/cpt` finds `compact`.
 * - The result is the prefix matches in the order of `commands`, then the
 *   subsequence matches in the order of `commands`, cut to the first
 *   `SLASH_SUGGESTION_LIMIT`. No command appears twice. Each entry is the
 *   command object itself, so an alias match still carries the canonical
 *   `name`.
 */

import type { SlashCommandInfo } from '@shared/contracts/ipc';

/** The most rows the suggestion list ever shows. */
export const SLASH_SUGGESTION_LIMIT = 5;

const SLASH_DRAFT = /^\/(\S*)$/;

/** Whether `haystack` holds every character of `needle` in order, gaps allowed. */
function holdsInOrder(haystack: string, needle: string): boolean {
  let from = 0;
  for (const character of needle) {
    const at = haystack.indexOf(character, from);
    if (at === -1) return false;
    from = at + character.length;
  }
  return true;
}

export function matchSlashCommands(
  text: string,
  commands: readonly SlashCommandInfo[],
): SlashCommandInfo[] {
  const draft = SLASH_DRAFT.exec(text);
  if (draft === null) return [];
  // The capture group is unconditional in the pattern, so a match always
  // carries it; a missing one would mean the pattern changed.
  const captured = draft[1];
  if (captured === undefined) throw new Error('slash draft pattern matched without its prefix group');
  const prefix = captured.toLowerCase();

  const prefixMatches: SlashCommandInfo[] = [];
  const subsequenceMatches: SlashCommandInfo[] = [];
  for (const candidate of commands) {
    // Once the prefix tier alone fills the list, nothing later can be shown.
    if (prefixMatches.length === SLASH_SUGGESTION_LIMIT) break;
    const name = candidate.name.toLowerCase();
    const aliases = candidate.aliases.map((alias) => alias.toLowerCase());
    if (name.startsWith(prefix) || aliases.some((alias) => alias.startsWith(prefix))) {
      prefixMatches.push(candidate);
    } else if (holdsInOrder(name, prefix) || aliases.some((alias) => holdsInOrder(alias, prefix))) {
      subsequenceMatches.push(candidate);
    }
  }
  return [...prefixMatches, ...subsequenceMatches].slice(0, SLASH_SUGGESTION_LIMIT);
}
