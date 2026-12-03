/**
 * `/exit` recognition, and the autocomplete list it joins.
 *
 * `isExitCommand` is exact once trimmed and case-sensitive, with no alias and
 * no arguments: anything else is an ordinary message and is sent verbatim.
 */

import { describe, expect, it } from 'vitest';

import type { SlashCommandInfo } from '@shared/contracts/ipc';

import { EXIT_SLASH_COMMAND, isExitCommand, withOrcastrateCommands } from './exit-command';

function sdkCommand(name: string): SlashCommandInfo {
  return { name, description: `the SDK's ${name}`, argumentHint: '', aliases: [] };
}

describe('isExitCommand', () => {
  it.each(['/exit', '  /exit\n'])('is true for %j', (text) => {
    expect(isExitCommand(text)).toBe(true);
  });

  it.each(['/Exit', '/EXIT', '/exit now', '/quit', 'exit', '/exi', '/exit/'])(
    'is false for %j',
    (text) => {
      expect(isExitCommand(text)).toBe(false);
    },
  );
});

describe('EXIT_SLASH_COMMAND', () => {
  it("is named 'exit', described, takes no argument and has no alias", () => {
    expect(EXIT_SLASH_COMMAND.name).toBe('exit');
    expect(EXIT_SLASH_COMMAND.description.length).toBeGreaterThan(0);
    expect(EXIT_SLASH_COMMAND.argumentHint).toBe('');
    expect(EXIT_SLASH_COMMAND.aliases).toEqual([]);
  });
});

describe('withOrcastrateCommands', () => {
  it('offers /exit alone when the Pod reported no commands', () => {
    const result = withOrcastrateCommands([]);
    expect(result).toHaveLength(1);
    expect(result[0]).toBe(EXIT_SLASH_COMMAND);
  });

  it("lists /exit once, as Orcastrate's own entry, when the SDK also lists one", () => {
    const sdkExit = sdkCommand('exit');
    const result = withOrcastrateCommands([sdkCommand('clear'), sdkExit, sdkCommand('compact')]);

    const named = result.filter((command) => command.name === 'exit');
    expect(named).toHaveLength(1);
    expect(named[0]).toBe(EXIT_SLASH_COMMAND);
    expect(result).not.toContain(sdkExit);
  });

  it('puts /exit first and keeps the SDK entries in the order they were reported', () => {
    const clear = sdkCommand('clear');
    const compact = sdkCommand('compact');
    const review = sdkCommand('review');
    const result = withOrcastrateCommands([review, clear, sdkCommand('exit'), compact]);

    expect(result).toEqual([EXIT_SLASH_COMMAND, review, clear, compact]);
    expect(result[0]).toBe(EXIT_SLASH_COMMAND);
    expect(result[1]).toBe(review);
    expect(result[2]).toBe(clear);
    expect(result[3]).toBe(compact);
  });
});
