/**
 * Summarizes one `replay` run into the committed evidence file
 * (`contracts/evidence.md`). THROWAWAY, like the rest of `probe/`.
 *
 *   node probe/session-load/summarize.ts --in <out>/sessions.jsonl --run <out>/run.json --out <evidence.json>
 *
 * Runs under plain Node type stripping: it imports only `node:` builtins and,
 * type-only, `SessionRecord` from the harness (erased before Node runs it).
 * It reads its two inputs and writes only `--out`.
 *
 * The evidence file is committed to a public repository. It names sessions by
 * key only (`<label>#<n>`), and it is built field by field from an explicit
 * list, so `sessionFile`, `sessionId`, `configPath` and every other private
 * value of the inputs never reach it. Every key is checked against the
 * session-key shape before anything is written.
 *
 * Exit codes follow `contracts/harness-cli.md`: 0 success; 2 usage error
 * (unknown, missing or repeated option); 3 an unexpected failure (an input
 * that cannot be read or does not have the shape the contracts state). A
 * failure prints the operation and the error's class, never its message: a
 * JSON parse error can quote an input line, and an input line can carry a
 * private path.
 */

import { readFileSync, writeFileSync } from 'node:fs';

import type { Counts, SessionRecord } from './harness/session-record.ts';

// ---------------------------------------------------------------------------
// The evidence file's shape. `contracts/evidence.md` is the agreement; this is
// its one declaration in the source tree, beside the only code that writes it.
// ---------------------------------------------------------------------------

interface Distribution {
  min: number;
  p50: number;
  p90: number;
  p99: number;
  max: number;
}

type NumberField = { [K in keyof SessionRecord]: SessionRecord[K] extends number ? K : never }[keyof SessionRecord];
type CountsField = { [K in keyof SessionRecord]: SessionRecord[K] extends Counts ? K : never }[keyof SessionRecord];

const PROFILE_NUMBERS = [
  'transcriptBytes',
  'subagentFiles',
  'subagentFilesUnlinked',
  'subagentBytes',
  'diskLines',
  'unparseableLines',
  'syntheticUserLines',
  'eventsStored',
  'largestCalfLaneEvents',
  'calfLanesOpened',
  'firstPageEvents',
  'eventsReadAll',
  'readPages',
  'podEventPushes',
  'podEventsPushed',
  'writeMs',
  'replayMs',
  'firstPageMs',
  'readMs',
  'dbBytes',
  'warnings',
  'errors',
] as const satisfies readonly NumberField[];

const PROFILE_COUNTS = [
  'eventsByType',
  'matriarchEventsByType',
  'largestCalfLaneEventsByType',
  'lanesByStatus',
  'malformedByClass',
  'noRouteByType',
] as const satisfies readonly CountsField[];

type Profile = { [K in (typeof PROFILE_NUMBERS)[number]]: number } & {
  [K in (typeof PROFILE_COUNTS)[number]]: Counts;
};

/** LabelTotals' sums over the label's sessions. */
const TOTAL_NUMBERS = [
  'transcriptBytes',
  'subagentFiles',
  'subagentFilesUnlinked',
  'subagentBytes',
  'diskLines',
  'unparseableLines',
  'syntheticUserLines',
  'eventsStored',
  'calfLanesOpened',
  'dbBytes',
  'writeMs',
  'replayMs',
  'firstPageMs',
  'readMs',
  'warnings',
  'errors',
] as const satisfies readonly NumberField[];

/** LabelTotals' per-key sums. */
const TOTAL_COUNTS = [
  'diskLineTypes',
  'notConvertedByType',
  'fedByTypeSubtype',
  'eventsByType',
  'lanesByStatus',
  'malformedByClass',
  'noRouteByType',
] as const satisfies readonly CountsField[];

/** Every Counts field of SessionRecord, validated on read. */
const RECORD_COUNTS = [
  ...TOTAL_COUNTS,
  'matriarchEventsByType',
  'largestCalfLaneEventsByType',
  'writeCalls',
] as const satisfies readonly CountsField[];

const DISTRIBUTED_MEASURES = [
  'transcriptBytes',
  'eventsStored',
  'calfLanesOpened',
  'malformed',
  'writeMs',
  'firstPageMs',
  'readMs',
  'replayMs',
  'dbBytes',
  'largestLaneEvents',
] as const;

type DistributedMeasure = (typeof DISTRIBUTED_MEASURES)[number];

const TOP_MEASURES = [...DISTRIBUTED_MEASURES, 'noRoute'] as const;

type TopMeasure = (typeof TOP_MEASURES)[number];

type LabelTotals = { sessions: number; sessionErrors: number; errorClasses: Counts } & {
  [K in (typeof TOTAL_NUMBERS)[number]]: number;
} & { [K in (typeof TOTAL_COUNTS)[number]]: Counts } & {
  distributions: Record<DistributedMeasure, Distribution>;
};

interface CorpusCounts {
  transcriptsFound: number;
  transcriptsReplayed: number;
  subagentFilesFound: number;
  subagentFilesAttached: number;
}

interface Evidence {
  schemaVersion: 1;
  machine: {
    node: string;
    platform: string;
    arch: string;
    cpuModel: string;
    cpuCount: number;
    totalMemBytes: number;
    runDate: string;
  };
  corpus: Record<string, CorpusCounts>;
  labels: Record<string, LabelTotals>;
  totals: LabelTotals;
  top: Record<TopMeasure, { session: string; value: number }[]>;
  profiles: Record<string, Profile>;
}

/** The fields of `<out>/run.json` this summary reads (`contracts/harness-cli.md`). */
interface RunInfo {
  labels: string[];
  startedAt: string;
  node: string;
  platform: string;
  arch: string;
  cpuModel: string | null;
  cpuCount: number;
  totalMemBytes: number;
  transcriptsFound: Record<string, number>;
  transcriptsReplayed: Record<string, number>;
  subagentFilesFound: Record<string, number>;
  subagentFilesAttached: Record<string, number>;
}

const SESSION_KEY = /^([A-F])#([1-9][0-9]*)$/;
const LABEL = /^[A-F]$/;
const TOP_ROWS = 5;

class UsageError extends Error {}

/** An input that does not have the shape the contracts state. Its message names fields and line numbers only. */
class InputError extends Error {}

// ---------------------------------------------------------------------------
// Reading and validating the inputs
// ---------------------------------------------------------------------------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finite(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new InputError(`${where} is not a finite number`);
  return value;
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string') throw new InputError(`${where} is not a string`);
  return value;
}

function counts(value: unknown, where: string): Counts {
  if (!isObject(value)) throw new InputError(`${where} is not an object`);
  const result: Counts = {};
  for (const [key, count] of Object.entries(value)) result[key] = finite(count, `${where} entry`);
  return result;
}

function perLabel(value: unknown, labels: readonly string[], where: string): Record<string, number> {
  if (!isObject(value)) throw new InputError(`${where} is not an object`);
  const result: Record<string, number> = {};
  for (const label of labels) result[label] = finite(value[label], `${where}.${label}`);
  return result;
}

function readRun(path: string): RunInfo {
  const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!isObject(raw)) throw new InputError('run.json is not an object');
  if (!Array.isArray(raw['labels'])) throw new InputError('run.json labels is not an array');
  const labels = raw['labels'].map((label) => text(label, 'run.json labels entry'));
  for (const label of labels) if (!LABEL.test(label)) throw new InputError('run.json labels holds a value that is not A to F');
  const startedAt = text(raw['startedAt'], 'run.json startedAt');
  if (!/^\d{4}-\d{2}-\d{2}T/.test(startedAt)) throw new InputError('run.json startedAt is not an ISO date-time');
  const cpuModel = raw['cpuModel'];
  return {
    labels,
    startedAt,
    node: text(raw['node'], 'run.json node'),
    platform: text(raw['platform'], 'run.json platform'),
    arch: text(raw['arch'], 'run.json arch'),
    cpuModel: cpuModel === null ? null : text(cpuModel, 'run.json cpuModel'),
    cpuCount: finite(raw['cpuCount'], 'run.json cpuCount'),
    totalMemBytes: finite(raw['totalMemBytes'], 'run.json totalMemBytes'),
    transcriptsFound: perLabel(raw['transcriptsFound'], labels, 'run.json transcriptsFound'),
    transcriptsReplayed: perLabel(raw['transcriptsReplayed'], labels, 'run.json transcriptsReplayed'),
    subagentFilesFound: perLabel(raw['subagentFilesFound'], labels, 'run.json subagentFilesFound'),
    subagentFilesAttached: perLabel(raw['subagentFilesAttached'], labels, 'run.json subagentFilesAttached'),
  };
}

/**
 * Validates one parsed line of `sessions.jsonl`. Only the fields this summary
 * reads are checked; the private `sessionFile` and `sessionId` are never read.
 */
function toRecord(raw: unknown, line: number): SessionRecord {
  const where = `sessions.jsonl line ${line}`;
  if (!isObject(raw)) throw new InputError(`${where} is not an object`);
  const key = text(raw['key'], `${where} key`);
  const match = SESSION_KEY.exec(key);
  if (match === null) throw new InputError(`${where} key does not have the shape <A-F>#<n>`);
  if (raw['label'] !== match[1]) throw new InputError(`${where} label does not match its key`);
  for (const field of PROFILE_NUMBERS) finite(raw[field], `${where} ${field}`);
  for (const field of RECORD_COUNTS) counts(raw[field], `${where} ${field}`);
  const error = raw['error'];
  if (error !== null) text(error, `${where} error`);
  return raw as unknown as SessionRecord;
}

function readSessions(path: string): SessionRecord[] {
  const lines = readFileSync(path, 'utf8').split('\n');
  const records: SessionRecord[] = [];
  const keys = new Set<string>();
  lines.forEach((line, index) => {
    if (line.trim() === '') return;
    const record = toRecord(JSON.parse(line), index + 1);
    if (keys.has(record.key)) throw new InputError(`sessions.jsonl line ${index + 1} repeats a key`);
    keys.add(record.key);
    records.push(record);
  });
  return records;
}

// ---------------------------------------------------------------------------
// Measures
// ---------------------------------------------------------------------------

function sum(values: Iterable<number>): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

/** The derived and direct measures `top` and `distributions` rank (evidence.md, last section). */
function measure(record: SessionRecord, name: TopMeasure): number {
  switch (name) {
    case 'malformed':
      return record.eventsByType['malformed'] ?? 0;
    case 'noRoute':
      return sum(Object.values(record.noRouteByType));
    case 'largestLaneEvents':
      return Math.max(sum(Object.values(record.matriarchEventsByType)), record.largestCalfLaneEvents);
    default:
      return record[name];
  }
}

/** Nearest rank: the smallest value with at least p% of the values at or below it. */
function nearestRank(sorted: readonly number[], percent: number): number {
  const rank = Math.max(1, Math.ceil((percent / 100) * sorted.length));
  return sorted[rank - 1] as number;
}

function distribution(values: readonly number[]): Distribution {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    min: sorted[0] as number,
    p50: nearestRank(sorted, 50),
    p90: nearestRank(sorted, 90),
    p99: nearestRank(sorted, 99),
    max: sorted[sorted.length - 1] as number,
  };
}

/** Counts with their keys in ascending order, so the file is the same for the same run. */
function sortedCounts(value: Counts): Counts {
  const result: Counts = {};
  for (const key of Object.keys(value).sort()) result[key] = value[key] as number;
  return result;
}

function addCounts(into: Counts, from: Counts): void {
  for (const [key, count] of Object.entries(from)) into[key] = (into[key] ?? 0) + count;
}

/** Session-key order (`contracts/harness-cli.md`): label, then rank `n` numerically. */
function compareKeys(a: string, b: string): number {
  const ma = SESSION_KEY.exec(a);
  const mb = SESSION_KEY.exec(b);
  if (ma === null || mb === null) throw new InputError('a session key does not have the shape <A-F>#<n>');
  const la = ma[1] as string;
  const lb = mb[1] as string;
  if (la !== lb) return la < lb ? -1 : 1;
  return Number(ma[2]) - Number(mb[2]);
}

function labelTotals(records: readonly SessionRecord[], scope: string): LabelTotals {
  if (records.length === 0) {
    // evidence.md defines no distribution over an empty set; refuse rather than invent one.
    throw new InputError(`${scope} has no sessions`);
  }
  const errorClasses: Counts = {};
  for (const record of records) if (record.error !== null) addCounts(errorClasses, { [record.error]: 1 });

  const numbers = {} as { [K in (typeof TOTAL_NUMBERS)[number]]: number };
  for (const field of TOTAL_NUMBERS) numbers[field] = sum(records.map((record) => record[field]));

  const summed = {} as { [K in (typeof TOTAL_COUNTS)[number]]: Counts };
  for (const field of TOTAL_COUNTS) {
    const total: Counts = {};
    for (const record of records) addCounts(total, record[field]);
    summed[field] = sortedCounts(total);
  }

  const distributions = {} as Record<DistributedMeasure, Distribution>;
  for (const name of DISTRIBUTED_MEASURES) {
    distributions[name] = distribution(records.map((record) => measure(record, name)));
  }

  return {
    sessions: records.length,
    sessionErrors: Object.values(errorClasses).reduce((a, b) => a + b, 0),
    errorClasses: sortedCounts(errorClasses),
    ...numbers,
    ...summed,
    distributions,
  };
}

function profile(record: SessionRecord): Profile {
  const result = {} as Profile;
  for (const field of PROFILE_NUMBERS) result[field] = record[field];
  for (const field of PROFILE_COUNTS) result[field] = sortedCounts(record[field]);
  return result;
}

function summarize(records: readonly SessionRecord[], run: RunInfo): Evidence {
  const byKey = new Map(records.map((record) => [record.key, record]));

  const corpus: Record<string, CorpusCounts> = {};
  const labels: Record<string, LabelTotals> = {};
  for (const label of run.labels) {
    corpus[label] = {
      transcriptsFound: run.transcriptsFound[label] as number,
      transcriptsReplayed: run.transcriptsReplayed[label] as number,
      subagentFilesFound: run.subagentFilesFound[label] as number,
      subagentFilesAttached: run.subagentFilesAttached[label] as number,
    };
    labels[label] = labelTotals(
      records.filter((record) => record.label === label),
      `label ${label}`,
    );
  }
  for (const record of records) {
    if (!run.labels.includes(record.label)) throw new InputError(`session ${record.key} has a label run.json does not list`);
  }

  const top = {} as Evidence['top'];
  for (const name of TOP_MEASURES) {
    top[name] = records
      .map((record) => ({ session: record.key, value: measure(record, name) }))
      .sort((a, b) => b.value - a.value || compareKeys(a.session, b.session))
      .slice(0, TOP_ROWS);
  }

  const profileKeys = new Set<string>(run.labels.map((label) => `${label}#1`));
  for (const name of TOP_MEASURES) for (const row of top[name]) profileKeys.add(row.session);
  const profiles: Record<string, Profile> = {};
  for (const key of [...profileKeys].sort(compareKeys)) {
    const record = byKey.get(key);
    if (record === undefined) throw new InputError(`session ${key} has no record`);
    profiles[key] = profile(record);
  }

  return {
    schemaVersion: 1,
    machine: {
      node: run.node,
      platform: run.platform,
      arch: run.arch,
      cpuModel: run.cpuModel ?? 'unknown',
      cpuCount: run.cpuCount,
      totalMemBytes: run.totalMemBytes,
      runDate: run.startedAt.slice(0, 10),
    },
    corpus,
    labels,
    totals: labelTotals(records, 'the run'),
    top,
    profiles,
  };
}

// ---------------------------------------------------------------------------
// Command line
// ---------------------------------------------------------------------------

function parseArgs(args: readonly string[]): { in: string; run: string; out: string } {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const arg = args[index] ?? '';
    const name = arg.startsWith('--') ? arg.slice(2) : '';
    if (!['in', 'run', 'out'].includes(name)) throw new UsageError(`unknown argument ${JSON.stringify(arg)}`);
    if (values.has(name)) throw new UsageError(`${arg} is given more than once`);
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) throw new UsageError(`${arg} needs a value`);
    values.set(name, value);
  }
  const get = (name: string): string => {
    const value = values.get(name);
    if (value === undefined) throw new UsageError(`--${name} is required`);
    return value;
  };
  return { in: get('in'), run: get('run'), out: get('out') };
}

function errorClass(err: unknown): string {
  if (isObject(err) && typeof err['code'] === 'string') return err['code'];
  if (err instanceof Error) return err.constructor.name;
  return typeof err;
}

function main(argv: readonly string[]): number {
  let step = 'parse arguments';
  try {
    const args = parseArgs(argv);
    step = 'read run.json';
    const run = readRun(args.run);
    step = 'read sessions.jsonl';
    const records = readSessions(args.in);
    step = 'summarize';
    const evidence = summarize(records, run);
    step = 'write the evidence file';
    writeFileSync(args.out, `${JSON.stringify(evidence, null, 2)}\n`);
    process.stdout.write(
      `sessions=${evidence.totals.sessions} labels=${run.labels.join(',')} profiles=${Object.keys(evidence.profiles).length}\n`,
    );
    return 0;
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`usage error: ${err.message}\n`);
      return 2;
    }
    if (err instanceof InputError) {
      // Built here from field names and line numbers only, so safe to print.
      process.stderr.write(`failed to ${step}: ${err.message}\n`);
      return 3;
    }
    process.stderr.write(`failed to ${step}: ${errorClass(err)}\n`);
    return 3;
  }
}

process.exitCode = main(process.argv.slice(2));
