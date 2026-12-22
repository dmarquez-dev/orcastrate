/**
 * `leak-scan` (`contracts/harness-cli.md`): counts UUID-shaped strings and
 * denylist entries in files. It has no built-in term of its own; every private
 * term comes from the corpus config, so no committed file has to spell one.
 *
 * It prints counts and file names only, never the matched text and never
 * which denylist entry matched.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { UsageError } from './config';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export interface FileHits {
  file: string;
  uuid: number;
  denylist: number;
}

/** Every regular file under `target` (the file itself when it is one), in name order. */
function filesUnder(target: string): string[] {
  const stat = statSync(target);
  if (stat.isFile()) return [target];
  if (!stat.isDirectory()) return [];
  const files: string[] = [];
  const entries = readdirSync(target, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    const path = join(target, entry.name);
    if (entry.isDirectory()) files.push(...filesUnder(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    count += 1;
    from = haystack.indexOf(needle, from + needle.length);
  }
  return count;
}

export function scanFile(file: string, denylist: readonly string[]): FileHits {
  const text = readFileSync(file, { encoding: 'utf8', flag: 'r' });
  const lower = text.toLowerCase();
  return {
    file,
    uuid: (text.match(UUID) ?? []).length,
    denylist: denylist.reduce((sum, entry) => sum + countOccurrences(lower, entry.toLowerCase()), 0),
  };
}

/** Returns the exit code: 1 when anything was hit, else 0. */
export function leakScan(
  targets: readonly string[],
  denylist: readonly string[],
  print: (line: string) => void,
): number {
  if (targets.length === 0) throw new UsageError('leak-scan: name at least one file or directory');
  const files: string[] = [];
  for (const target of targets) {
    let found: string[];
    try {
      found = filesUnder(target);
    } catch (err) {
      const code = (err as { code?: unknown }).code;
      throw new UsageError(
        `leak-scan: a target cannot be read (${typeof code === 'string' ? code : 'unreadable'})`,
      );
    }
    files.push(...found);
  }

  let hits = 0;
  for (const file of files) {
    const result = scanFile(file, denylist);
    const total = result.uuid + result.denylist;
    if (total === 0) continue;
    hits += total;
    print(`${result.file} uuid=${result.uuid} denylist=${result.denylist}`);
  }
  print(`files=${files.length} hits=${hits}`);
  return hits > 0 ? 1 : 0;
}
