/**
 * What the harness reads under one label's folder (`contracts/corpus-config.md`,
 * "What the harness reads under a label's folder"), and the session keys
 * (`contracts/harness-cli.md`, "Session key").
 *
 * Only directory listings and `stat` happen here; no transcript is opened.
 */

import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import type { Label } from './config';

const TRANSCRIPT_SUFFIX = '.jsonl';
const META_SUFFIX = '.meta.json';

export interface SubagentFile {
  /** PRIVATE. */
  path: string;
  /** File name, used only for the merge's tie order. */
  name: string;
  /** PRIVATE. The sibling `<basename>.meta.json`, whether or not it exists. */
  metaPath: string;
  bytes: number;
}

export interface SessionPlan {
  label: Label;
  /** `<label>#<rank>`. */
  key: string;
  /** PRIVATE. Absolute path of the top-level transcript. */
  file: string;
  /** PRIVATE. File name without `.jsonl`. */
  id: string;
  bytes: number;
  /** Ascending by file name. */
  subagents: SubagentFile[];
}

export interface LabelInventory {
  label: Label;
  /** In session-key order, before any `--limit`. */
  sessions: SessionPlan[];
  /** Every `.jsonl` file in a `<dir>/subagents` folder of the label's folder, attached or not. */
  subagentFilesFound: number;
}

function byName(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** Regular `*.jsonl` files directly in `dir`, ascending by name; none when `dir` is not a directory. */
function jsonlFilesIn(dir: string): string[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    // Expected: most top-level transcripts have no `<name>/subagents` folder.
    if ((err as { code?: unknown }).code === 'ENOENT' || (err as { code?: unknown }).code === 'ENOTDIR') {
      return [];
    }
    throw err;
  }
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(TRANSCRIPT_SUFFIX))
    .map((entry) => entry.name)
    .sort(byName);
}

function subagentsOf(folder: string, id: string): SubagentFile[] {
  const dir = join(folder, id, 'subagents');
  return jsonlFilesIn(dir).map((name) => {
    const path = join(dir, name);
    const base = name.slice(0, -TRANSCRIPT_SUFFIX.length);
    return { path, name, metaPath: join(dir, `${base}${META_SUFFIX}`), bytes: statSync(path).size };
  });
}

export function inventoryLabel(label: Label, folder: string): LabelInventory {
  const entries = readdirSync(folder, { withFileTypes: true });

  const tops = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(TRANSCRIPT_SUFFIX))
    .map((entry) => {
      const file = join(folder, entry.name);
      return { file, name: entry.name, bytes: statSync(file).size };
    })
    // Byte size descending, ties by file name ascending.
    .sort((a, b) => b.bytes - a.bytes || byName(a.name, b.name));

  const sessions = tops.map((top, index): SessionPlan => {
    const id = top.name.slice(0, -TRANSCRIPT_SUFFIX.length);
    return {
      label,
      key: `${label}#${index + 1}`,
      file: top.file,
      id,
      bytes: top.bytes,
      subagents: subagentsOf(folder, id),
    };
  });

  let subagentFilesFound = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    subagentFilesFound += jsonlFilesIn(join(folder, entry.name, 'subagents')).length;
  }

  return { label, sessions, subagentFilesFound };
}
