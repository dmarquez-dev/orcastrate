/**
 * The harness's command line (`contracts/harness-cli.md`). `cli.mjs` imports
 * this file and sets the process exit code from `main`'s answer:
 *
 *   0 success; 1 the check failed; 2 usage error; 3 unexpected failure.
 *
 * A usage error prints one stderr line naming options, keys and labels only.
 * An unexpected failure prints its class only: its message could quote a
 * transcript line or name a private path.
 */

import { resolve } from 'node:path';

import { isLabel, loadCorpusConfig, UsageError } from './config';
import type { Label } from './config';
import { leakScan } from './leak-scan';
import { errorClass, replay } from './replay';
import { selfcheck } from './selfcheck';

export interface Io {
  out: (line: string) => void;
  err: (line: string) => void;
}

interface ParsedArgs {
  options: Map<string, string[]>;
  positional: string[];
}

/** `--name value` pairs (each option takes one value) and positional arguments. */
function parseArgs(args: readonly string[], allowed: readonly string[]): ParsedArgs {
  const options = new Map<string, string[]>();
  const positional: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? '';
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const name = arg.slice(2);
    if (!allowed.includes(name)) throw new UsageError(`unknown option ${arg}`);
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) throw new UsageError(`${arg} needs a value`);
    options.set(name, [...(options.get(name) ?? []), value]);
    index += 1;
  }
  return { options, positional };
}

function single(parsed: ParsedArgs, name: string): string | undefined {
  const values = parsed.options.get(name);
  if (values === undefined) return undefined;
  if (values.length > 1) throw new UsageError(`--${name} is given more than once`);
  return values[0];
}

function required(parsed: ParsedArgs, name: string): string {
  const value = single(parsed, name);
  if (value === undefined) throw new UsageError(`--${name} is required`);
  return value;
}

function noPositional(parsed: ParsedArgs, subcommand: string): void {
  if (parsed.positional.length > 0) throw new UsageError(`${subcommand} takes no positional argument`);
}

async function runReplay(args: readonly string[], io: Io): Promise<number> {
  const parsed = parseArgs(args, ['config', 'out', 'label', 'limit']);
  noPositional(parsed, 'replay');
  const configArg = required(parsed, 'config');
  const out = resolve(required(parsed, 'out'));

  let limit: number | null = null;
  const limitArg = single(parsed, 'limit');
  if (limitArg !== undefined) {
    if (!/^[1-9][0-9]*$/.test(limitArg)) throw new UsageError('--limit must be a positive integer');
    limit = Number(limitArg);
  }

  const config = loadCorpusConfig(configArg);

  const requested = parsed.options.get('label');
  let labels: Label[] = [...config.folders.keys()];
  if (requested !== undefined) {
    for (const label of requested) {
      if (!isLabel(label) || !config.folders.has(label)) {
        throw new UsageError(`--label ${JSON.stringify(label)} is not a label of the config`);
      }
    }
    labels = labels.filter((label) => requested.includes(label));
  }

  await replay({ config, out, labels, limit }, io.out);
  return 0;
}

async function runSelfcheck(args: readonly string[], io: Io): Promise<number> {
  const parsed = parseArgs(args, ['out']);
  noPositional(parsed, 'selfcheck');
  return selfcheck(resolve(required(parsed, 'out')), io.out);
}

function runLeakScan(args: readonly string[], io: Io): number {
  const parsed = parseArgs(args, ['config']);
  const config = loadCorpusConfig(required(parsed, 'config'));
  return leakScan(parsed.positional, config.denylist, io.out);
}

export async function main(argv: readonly string[], io: Io): Promise<number> {
  const [subcommand, ...args] = argv;
  try {
    switch (subcommand) {
      case 'replay':
        return await runReplay(args, io);
      case 'selfcheck':
        return await runSelfcheck(args, io);
      case 'leak-scan':
        return runLeakScan(args, io);
      default:
        throw new UsageError(
          subcommand === undefined
            ? 'name a subcommand: replay, selfcheck or leak-scan'
            : `unknown subcommand ${JSON.stringify(subcommand)}`,
        );
    }
  } catch (err) {
    if (err instanceof UsageError) {
      io.err(`usage error: ${err.message}`);
      return 2;
    }
    io.err(`unexpected failure: ${errorClass(err)}`);
    return 3;
  }
}
