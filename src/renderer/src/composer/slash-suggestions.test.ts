/**
 * The slash-command matcher, as a pure function of the draft and the list.
 *
 * The rules under test: the draft opens suggestions only when it is a leading
 * `/` followed by no whitespace at all. With `p` the text after `/`,
 * lowercased, a command is a prefix match when its lowercased `name`, or one
 * of its lowercased `aliases`, starts with `p`; otherwise it is a subsequence
 * match when its lowercased `name`, or one of its lowercased `aliases`, holds
 * every character of `p` in order, gaps allowed (`/cpt` finds `compact`). The
 * prefix matches come back first, then the subsequence matches, each tier in
 * the order of the input list, no command twice, and at most five in all.
 */

import { describe, expect, it } from 'vitest';

import type { SlashCommandInfo } from '@shared/contracts/ipc';

import { matchSlashCommands } from './slash-suggestions';

function command(name: string, aliases: string[] = []): SlashCommandInfo {
  return { name, description: `${name} description`, argumentHint: '', aliases };
}

/** Asserts the exact list, then that each entry is the very command object passed in. */
function expectExactly(shown: SlashCommandInfo[], expected: SlashCommandInfo[]): void {
  expect(shown).toEqual(expected);
  expected.forEach((entry, index) => expect(shown[index]).toBe(entry));
}

describe('matchSlashCommands', () => {
  it("returns exactly the first five of seven commands, in input order, for a bare '/'", () => {
    const commands = ['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7'].map((name) => command(name));
    const shown = matchSlashCommands('/', commands);
    expect(shown).toHaveLength(5);
    expect(shown).toEqual(commands.slice(0, 5));
    commands.slice(0, 5).forEach((expected, index) => expect(shown[index]).toBe(expected));
  });

  it("returns the prefix matches for '/co', in input order, then the subsequence match 'scope'", () => {
    const compact = command('compact');
    const config = command('config');
    const cost = command('cost');
    const scope = command('scope');
    const commands = [command('clear'), compact, command('help'), config, scope, cost];
    expectExactly(matchSlashCommands('/co', commands), [compact, config, cost, scope]);
  });

  it("matches a command by alias and returns that command object itself, not a copy renamed to the alias, for '/st'", () => {
    const usage = command('usage', ['stats']);
    const shown = matchSlashCommands('/st', [command('help'), usage, command('review')]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBe(usage);
    expect(shown[0]?.name).toBe('usage');
  });

  it.each(['compact', ' /compact', '/compact now', '/com\npact'])(
    'returns [] for %j, which is not a leading slash followed by no whitespace',
    (text) => {
      expect(matchSlashCommands(text, [command('compact')])).toEqual([]);
    },
  );

  it.each(['/C', '/CO', '/cOm'])("returns exactly [compact] for %j: the match ignores case", (text) => {
    const compact = command('compact');
    const shown = matchSlashCommands(text, [compact]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBe(compact);
  });

  it("matches a command by alias whatever the draft's case, and keeps the canonical name, for '/ST'", () => {
    const usage = command('usage', ['stats']);
    const shown = matchSlashCommands('/ST', [command('help'), usage, command('review')]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBe(usage);
    expect(shown[0]?.name).toBe('usage');
  });

  it("matches a name stored with capitals, 'Review', by the lowercase draft '/re'", () => {
    const review = command('Review');
    const shown = matchSlashCommands('/re', [command('help'), review]);
    expect(shown).toHaveLength(1);
    expect(shown[0]).toBe(review);
  });

  it("returns [] for '/zz' when no name or alias starts with 'zz'", () => {
    expect(matchSlashCommands('/zz', [command('compact', ['zip']), command('usage', ['stats'])])).toEqual([]);
  });

  it("matches by name subsequence, gaps allowed: '/cpt' returns exactly [compact]", () => {
    const compact = command('compact');
    expectExactly(matchSlashCommands('/cpt', [command('help'), compact]), [compact]);
  });

  it("matches by alias subsequence: '/sts' returns exactly [usage] through its alias 'stats'", () => {
    // 'usage' itself holds no s-t-s subsequence, so only the alias can match.
    const usage = command('usage', ['stats']);
    expectExactly(matchSlashCommands('/sts', [command('help'), usage]), [usage]);
  });

  it("lowercases the draft for a subsequence match: '/CPT' returns exactly [compact]", () => {
    const compact = command('compact');
    expectExactly(matchSlashCommands('/CPT', [compact]), [compact]);
  });

  it("lowercases the name for a subsequence match: '/cpt' returns exactly [ComPact]", () => {
    const compact = command('ComPact');
    expectExactly(matchSlashCommands('/cpt', [compact]), [compact]);
  });

  it("lowercases an alias for a subsequence match: '/sts' returns exactly [usage] through its alias 'STATS'", () => {
    const usage = command('usage', ['STATS']);
    expectExactly(matchSlashCommands('/sts', [usage]), [usage]);
  });

  it("puts prefix matches before subsequence matches: '/co' against [scope, compact] returns exactly [compact, scope]", () => {
    const scope = command('scope');
    const compact = command('compact');
    expectExactly(matchSlashCommands('/co', [scope, compact]), [compact, scope]);
  });

  it("caps the list at five across both tiers: '/ab' returns exactly [abc, axb1, axb2, axb3, axb4]", () => {
    const subsequences = ['axb1', 'axb2', 'axb3', 'axb4', 'axb5', 'axb6'].map((name) => command(name));
    const abc = command('abc');
    expectExactly(matchSlashCommands('/ab', [...subsequences, abc]), [abc, ...subsequences.slice(0, 4)]);
  });

  it("returns [] for '/tpc': the letters of 'compact' are there, but not in that order", () => {
    expectExactly(matchSlashCommands('/tpc', [command('compact')]), []);
  });

  it("lists a command once when it is both a prefix match and a subsequence match: '/co' returns exactly [compact]", () => {
    const compact = command('compact', ['cxo']);
    expectExactly(matchSlashCommands('/co', [compact]), [compact]);
  });
});
