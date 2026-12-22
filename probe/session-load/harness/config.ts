/**
 * The corpus config: read once, validated whole, before any transcript is
 * opened (`contracts/corpus-config.md`, "Validation").
 *
 * Every failure is a `UsageError`. Its message names keys and labels only: a
 * `labels` value is a private folder path and a `denylist` entry is a private
 * term, so neither is ever put in a message, and neither is the config's own
 * path.
 */

import { readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';

export const LABELS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type Label = (typeof LABELS)[number];

const TOP_LEVEL_KEYS = new Set(['version', 'labels', 'denylist']);

/** A usage error: exit code 2, one stderr line, nothing read and nothing written. */
export class UsageError extends Error {}

/** The config after validation: label folders resolved to absolute paths. */
export interface ValidatedCorpusConfig {
  /** Absolute path of the config file. PRIVATE: written only to `<out>/run.json`. */
  configPath: string;
  /** Label -> absolute folder, in label order. PRIVATE. */
  folders: ReadonlyMap<Label, string>;
  /** PRIVATE. */
  denylist: readonly string[];
}

export function isLabel(value: string): value is Label {
  return (LABELS as readonly string[]).includes(value);
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    // Expected failure, turned into a value: a path that cannot be stat'ed
    // does not name an existing directory, which the caller reports by key.
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function loadCorpusConfig(path: string): ValidatedCorpusConfig {
  const configPath = resolve(path);

  let text: string;
  try {
    text = readFileSync(configPath, 'utf8');
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    throw new UsageError(
      `--config: the file cannot be read (${typeof code === 'string' ? code : 'unreadable'})`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // The parse error's message can quote the file's text, so only the fact
    // of the failure is reported.
    throw new UsageError('--config: the file is not valid JSON');
  }
  if (!isPlainObject(parsed)) throw new UsageError('config: the top level is not a JSON object');

  for (const key of Object.keys(parsed)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new UsageError(`config: top-level key ${JSON.stringify(key)} is not allowed`);
    }
  }

  if (parsed['version'] !== 1) throw new UsageError('config: "version" must be the number 1');

  const labels = parsed['labels'];
  if (!isPlainObject(labels)) throw new UsageError('config: "labels" must be an object');
  const keys = Object.keys(labels);
  if (keys.length === 0) throw new UsageError('config: "labels" is empty');

  const base = dirname(configPath);
  const folders = new Map<Label, string>();
  for (const key of keys) {
    if (!isLabel(key)) {
      throw new UsageError(`config: "labels" key ${JSON.stringify(key)} is not one of A-F`);
    }
  }
  for (const label of LABELS) {
    if (!(label in labels)) continue;
    const value = labels[label];
    if (typeof value !== 'string' || value.length === 0) {
      throw new UsageError(`config: "labels" value for ${label} is not a non-empty string`);
    }
    const folder = isAbsolute(value) ? value : resolve(base, value);
    if (!isDirectory(folder)) {
      throw new UsageError(`config: "labels" value for ${label} does not name an existing directory`);
    }
    folders.set(label, folder);
  }

  const denylist = parsed['denylist'] ?? [];
  if (!Array.isArray(denylist)) throw new UsageError('config: "denylist" must be an array');
  denylist.forEach((entry: unknown, index: number) => {
    if (typeof entry !== 'string' || entry.length === 0) {
      throw new UsageError(`config: "denylist" entry ${index} is not a non-empty string`);
    }
  });

  return { configPath, folders, denylist: denylist as string[] };
}
