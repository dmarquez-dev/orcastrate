/**
 * `replay`: every selected top-level transcript becomes one Pod in its own
 * SQLite file, driven through the SHIPPED pipeline exactly as the app
 * assembles it (`contracts/replay-semantics.md` section 1):
 *
 *   openEventStore -> PodManager (ROUTING_MODE, createPushes) -> a PodRunner
 *   from createPodRunnerWith(<the replay bridge below>)
 *
 * so `LaneRouter.ingest` is reached through PodManager's own `onMessage` ->
 * `#persist`, and every lane row is written by PodManager's own code. The only
 * thing this file supplies is the SDK boundary: a bridge, in place of the
 * shipped SDK bridge (`src/main/pod/sdk-bridge.ts`), whose stream yields the
 * converted transcript and which calls no SDK function, so the SDK's `query`
 * is never invoked. The Agent SDK package is still loaded: `src/main/pod`
 * imports the shipped SDK bridge, which imports it.
 *
 * Nothing printed here names a path, a session id or transcript text: stdout
 * carries session keys and numbers only. The private details go to files
 * under `--out` alone.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';

import type { EventStore } from '../../../src/shared/contracts/event-store';
import type { LaneId, PodId } from '../../../src/shared/contracts/events';
import { EVENT_CHANNELS } from '../../../src/shared/contracts/ipc';
import { createPodRunnerWith } from '../../../src/main/pod';
import type { PodStreamItem, SdkBridge } from '../../../src/main/pod';
import { createPushes, PodManager, ROUTING_MODE } from '../../../src/main/pod-manager';
import { openEventStore } from '../../../src/main/store';

import type { Label, ValidatedCorpusConfig } from './config';
import { convertSource, mergeByTimestamp } from './convert';
import type { SessionSource } from './convert';
import { inventoryLabel } from './corpus';
import type { LabelInventory, SessionPlan } from './corpus';
import { bump } from './session-record';
import type { Counts, SessionRecord } from './session-record';

/** The page size of the renderer's activation read (`DEFAULT_BACKFILL_PAGE_SIZE`). */
const RENDERER_PAGE_SIZE = 500;
/** The store's maximum page, used only to count rows for the measures. */
const STORE_COUNT_PAGE = 5000;

const WRITE_METHODS = ['appendMany', 'append', 'createLane', 'setLaneStatus', 'setLaneAgentId'] as const;
type WriteMethod = (typeof WRITE_METHODS)[number];

export interface ReplayOptions {
  config: ValidatedCorpusConfig;
  /** Absolute output directory. */
  out: string;
  /** Labels to replay, in label order. */
  labels: readonly Label[];
  /** `--limit`, or null for every session. */
  limit: number | null;
}

export interface ReplayResult {
  records: SessionRecord[];
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** The runner stopped consuming before the last item: the Pod was Beached. */
class ReplayStreamStopped extends Error {}
/** The runner handed the bridge no abort signal, so the stream could not be ended. */
class ReplayNoAbortSignal extends Error {}
/** Something asked the replay bridge for a CLI control request it cannot serve. */
class ReplayNoCli extends Error {}

/**
 * The class of a failure, for `SessionRecord.error`: an identifier-shaped
 * `code` when the error carries one, else its constructor name. Never a
 * message, which could quote transcript text.
 */
export function errorClass(err: unknown): string {
  if (typeof err === 'object' && err !== null) {
    const code = (err as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Za-z0-9_]+$/.test(code)) return code;
    const name = (err as { constructor?: { name?: unknown } }).constructor?.name;
    if (typeof name === 'string' && name.length > 0) return name;
  }
  return typeof err;
}

// ---------------------------------------------------------------------------
// The SDK boundary
// ---------------------------------------------------------------------------

function untilAborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

/**
 * The converted items, held back until `run()` so that the Pod is fully open
 * before the first one is consumed, and kept open after the last one until the
 * runner aborts, so the stream's end adds no event (`#dispose` has already
 * marked the session disposed by then).
 */
class Feed {
  readonly #items: readonly PodStreamItem[];
  readonly #gate: Promise<void>;
  readonly #drained: Promise<void>;
  #open: () => void = () => undefined;
  #done: () => void = () => undefined;
  #fail: (err: unknown) => void = () => undefined;

  constructor(items: readonly PodStreamItem[]) {
    this.#items = items;
    this.#gate = new Promise((resolve) => {
      this.#open = resolve;
    });
    this.#drained = new Promise((resolve, reject) => {
      this.#done = resolve;
      this.#fail = reject;
    });
    // A failure can arrive before `run()` is awaited (a Pod beached while it
    // opens). `run()` hands this same promise to its caller, who sees the
    // rejection; this handler only keeps it from counting as unhandled first.
    this.#drained.catch(() => undefined);
  }

  async *stream(signal: AbortSignal): AsyncGenerator<PodStreamItem, void> {
    const aborted = untilAborted(signal);
    const go = await Promise.race([this.#gate.then(() => true), aborted.then(() => false)]);
    if (!go) return;
    for (const item of this.#items) yield item;
    // Reached only when the runner asks for the item after the last one, so
    // every item's handlers have run.
    this.#done();
    await aborted;
  }

  /** Releases the items; resolves once the runner has consumed the last one. */
  run(): Promise<void> {
    this.#open();
    return this.#drained;
  }

  fail(err: unknown): void {
    this.#fail(err);
  }
}

function replayBridge(feed: Feed): SdkBridge {
  return ({ options }) => {
    const signal = options.abortController?.signal;
    if (signal === undefined) throw new ReplayNoAbortSignal();
    const refuse = (): Promise<never> => Promise.reject(new ReplayNoCli());
    return {
      stream: feed.stream(signal),
      interrupt: refuse,
      setPermissionMode: refuse,
      stopTask: refuse,
      initialized: () => Promise.resolve(),
    };
  };
}

/**
 * The runner's own warn sink. Its one warning is a Claude Code session id that
 * changes mid-run, read only off `system`/`init` and `result` messages; it is
 * dropped rather than printed because it quotes session ids, and it is not a
 * `SessionRecord` measure (`warnings` counts PodManager's logger only).
 */
const RUNNER_LOGGER: Pick<Console, 'warn'> = { warn: () => undefined };

// ---------------------------------------------------------------------------
// Store write timing
// ---------------------------------------------------------------------------

interface WriteTally {
  enabled: boolean;
  ms: number;
  calls: Counts;
}

function isWriteMethod(prop: string | symbol): prop is WriteMethod {
  return typeof prop === 'string' && (WRITE_METHODS as readonly string[]).includes(prop);
}

/** The store, with the five write methods timed while `tally.enabled`. */
function timeWrites(store: EventStore, tally: WriteTally): EventStore {
  return new Proxy(store, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      const method = value as (...args: unknown[]) => unknown;
      if (!isWriteMethod(prop)) return method.bind(target);
      return (...args: unknown[]): unknown => {
        if (!tally.enabled) return method.apply(target, args);
        const started = performance.now();
        try {
          return method.apply(target, args);
        } finally {
          tally.ms += performance.now() - started;
          bump(tally.calls, prop);
        }
      };
    },
  });
}

// ---------------------------------------------------------------------------
// Measures
// ---------------------------------------------------------------------------

const FED_MALFORMED_SEPARATOR = '\u0000';

/** `malformedByClass` key of one stored `malformed` row (`replay-semantics.md` section 5). */
function malformedClass(rawLine: string, parseError: string, fedMalformed: Map<string, number>): string {
  const fedKey = `${rawLine}${FED_MALFORMED_SEPARATOR}${parseError}`;
  const fed = fedMalformed.get(fedKey) ?? 0;
  if (fed > 0) {
    fedMalformed.set(fedKey, fed - 1);
    return 'unparseable-line';
  }
  const unquote = (text: string): string => text.replace(/^"|"$/g, '');
  if (parseError.startsWith('unrecognized message type ')) {
    return `no-route:${unquote(parseError.slice('unrecognized message type '.length))}`;
  }
  const reserved = /^system subtype "(.*)" is reserved for/.exec(parseError);
  if (reserved !== null) return `reserved-subtype:${reserved[1] ?? ''}`;
  if (parseError.startsWith('unrecognized content block type ')) {
    return `unreadable-block:${unquote(parseError.slice('unrecognized content block type '.length))}`;
  }
  if (
    parseError === 'content block is not an object' ||
    parseError === 'tool_use block has no id or name' ||
    parseError === 'tool_result block has no tool_use_id'
  ) {
    return 'unreadable-block';
  }
  if (parseError === 'not an SDK message envelope') return 'not-envelope';
  if (parseError.startsWith('router error: ')) return 'router-error';
  return 'other';
}

/** The store-side measures, read through the store's own API after the feed. */
function measureStore(
  store: EventStore,
  podId: PodId,
  fedMalformed: Map<string, number>,
  record: SessionRecord,
): void {
  const lanes = store.listLanes(podId);
  const perLane = new Map<LaneId, Counts>();

  let afterSeq: number | undefined;
  for (;;) {
    const page = store.readEvents({
      podId,
      ...(afterSeq !== undefined ? { afterSeq } : {}),
      limit: STORE_COUNT_PAGE,
    });
    if (page.length === 0) break;
    for (const event of page) {
      record.eventsStored += 1;
      bump(record.eventsByType, event.type);
      const laneCounts = perLane.get(event.laneId) ?? {};
      bump(laneCounts, event.type);
      perLane.set(event.laneId, laneCounts);
      if (event.payload.type === 'malformed') {
        const cls = malformedClass(event.payload.rawLine, event.payload.parseError, fedMalformed);
        bump(record.malformedByClass, cls);
        if (cls.startsWith('no-route:')) bump(record.noRouteByType, cls.slice('no-route:'.length));
      }
      afterSeq = event.seq;
    }
  }

  let largest: Counts | null = null;
  let largestTotal = -1;
  for (const lane of lanes) {
    bump(record.lanesByStatus, lane.status);
    const counts = perLane.get(lane.id) ?? {};
    if (lane.kind === 'matriarch') {
      record.matriarchEventsByType = counts;
      continue;
    }
    record.calfLanesOpened += 1;
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    if (total > largestTotal) {
      largest = counts;
      largestTotal = total;
    }
  }
  record.largestCalfLaneEvents = Math.max(largestTotal, 0);
  record.largestCalfLaneEventsByType = largest ?? {};
}

/**
 * The renderer's activation read, then the same read paged to exhaustion.
 *
 * Issued as the renderer's backfill issues it: every request carries
 * `fromLatestClear: true` and `fromNewest: true` and no lower bound, so the
 * activation read (no `beforeSeq`) opens on the newest page, and each later
 * page carries `beforeSeq` set to the lowest seq returned so far. Exhaustion is
 * a page answering `hasMore: false`.
 */
function measureReads(manager: PodManager, podId: PodId, record: SessionRecord): void {
  const firstStarted = performance.now();
  const first = manager.readEvents({ podId, limit: RENDERER_PAGE_SIZE, fromLatestClear: true, fromNewest: true });
  record.firstPageMs = performance.now() - firstStarted;
  record.firstPageEvents = first.events.length;

  const allStarted = performance.now();
  let lowestSeq: number | undefined;
  let hasMore = true;
  while (hasMore) {
    const page = manager.readEvents({
      podId,
      limit: RENDERER_PAGE_SIZE,
      fromLatestClear: true,
      fromNewest: true,
      ...(lowestSeq !== undefined ? { beforeSeq: lowestSeq } : {}),
    });
    record.readPages += 1;
    record.eventsReadAll += page.events.length;
    for (const event of page.events) lowestSeq = Math.min(lowestSeq ?? event.seq, event.seq);
    hasMore = page.hasMore && page.events.length > 0;
  }
  record.readMs = performance.now() - allStarted;
}

function dbFilesOf(dbFile: string): string[] {
  return [dbFile, `${dbFile}-wal`, `${dbFile}-shm`];
}

function blankRecord(plan: SessionPlan): SessionRecord {
  return {
    label: plan.label,
    key: plan.key,
    sessionFile: plan.file,
    sessionId: plan.id,
    transcriptBytes: plan.bytes,
    subagentFiles: plan.subagents.length,
    subagentFilesUnlinked: 0,
    subagentBytes: plan.subagents.reduce((sum, sub) => sum + sub.bytes, 0),
    diskLines: 0,
    diskLineTypes: {},
    notConvertedByType: {},
    fedByTypeSubtype: {},
    unparseableLines: 0,
    syntheticUserLines: 0,
    eventsStored: 0,
    eventsByType: {},
    matriarchEventsByType: {},
    largestCalfLaneEvents: 0,
    largestCalfLaneEventsByType: {},
    calfLanesOpened: 0,
    lanesByStatus: {},
    malformedByClass: {},
    noRouteByType: {},
    firstPageEvents: 0,
    eventsReadAll: 0,
    readPages: 0,
    podEventPushes: 0,
    podEventsPushed: 0,
    writeMs: 0,
    writeCalls: Object.fromEntries(WRITE_METHODS.map((method) => [method, 0])),
    replayMs: 0,
    firstPageMs: 0,
    readMs: 0,
    dbBytes: 0,
    warnings: 0,
    errors: 0,
    error: null,
  };
}

// ---------------------------------------------------------------------------
// One session
// ---------------------------------------------------------------------------

/**
 * The `toolUseId` of a subagent file's meta file, or null when the file is
 * missing, unreadable, not JSON, or has no string `toolUseId`
 * (`replay-semantics.md` section 2: each of those leaves `P` null).
 */
function readMetaToolUseId(metaPath: string): string | null {
  if (!existsSync(metaPath)) return null;
  try {
    const meta: unknown = JSON.parse(readFileSync(metaPath, { encoding: 'utf8', flag: 'r' }));
    const toolUseId = (meta as { toolUseId?: unknown } | null)?.toolUseId;
    return typeof toolUseId === 'string' ? toolUseId : null;
  } catch {
    // Expected failure turned into a value, per the contract: an unreadable or
    // non-JSON meta file leaves the subagent unlinked, and the record counts
    // it in `subagentFilesUnlinked`.
    return null;
  }
}

/** Reads, converts and merges the session's files; fills the disk-side measures. */
function prepareFeed(
  plan: SessionPlan,
  record: SessionRecord,
): { items: PodStreamItem[]; fedMalformed: Map<string, number> } {
  const sources: SessionSource[] = [{ path: plan.file, parentToolUseId: null }];
  for (const sub of plan.subagents) {
    const metaToolUseId = readMetaToolUseId(sub.metaPath);
    if (metaToolUseId === null) record.subagentFilesUnlinked += 1;
    sources.push({
      path: sub.path,
      parentToolUseId: metaToolUseId,
    });
  }

  const items: PodStreamItem[] = [];
  const fedMalformed = new Map<string, number>();
  for (const line of mergeByTimestamp(sources.map(convertSource))) {
    record.diskLines += 1;
    bump(record.diskLineTypes, line.diskType);
    if (line.item === null || line.fedKey === null) {
      bump(record.notConvertedByType, line.diskType);
      continue;
    }
    items.push(line.item);
    bump(record.fedByTypeSubtype, line.fedKey);
    if (line.synthetic) record.syntheticUserLines += 1;
    if (line.item.kind === 'malformed') {
      record.unparseableLines += 1;
      const key = `${line.item.rawLine}${FED_MALFORMED_SEPARATOR}${line.item.parseError}`;
      fedMalformed.set(key, (fedMalformed.get(key) ?? 0) + 1);
    }
  }
  return { items, fedMalformed };
}

/** Drives one session through the shipped pipeline into `dbFile`. */
async function drive(plan: SessionPlan, dbFile: string, cwd: string, record: SessionRecord): Promise<void> {
  const { items, fedMalformed } = prepareFeed(plan, record);

  for (const file of dbFilesOf(dbFile)) rmSync(file, { force: true });
  const store = openEventStore(dbFile);
  try {
    store.migrate();
    const tally: WriteTally = { enabled: false, ms: 0, calls: record.writeCalls };
    const feed = new Feed(items);
    const manager = new PodManager({
      store: timeWrites(store, tally),
      createRunner: createPodRunnerWith(replayBridge(feed), RUNNER_LOGGER),
      push: createPushes((channel, payload) => {
        if (channel === EVENT_CHANNELS.podEvent) {
          record.podEventPushes += 1;
          record.podEventsPushed += (payload as { events: unknown[] }).events.length;
        } else if (channel === EVENT_CHANNELS.podStatus) {
          if ((payload as { status?: unknown }).status === 'beached') feed.fail(new ReplayStreamStopped());
        }
      }),
      routingMode: ROUTING_MODE,
      // Counted, never printed: PodManager's log lines can quote a raw line.
      logger: {
        warn: () => {
          record.warnings += 1;
        },
        error: () => {
          record.errors += 1;
        },
      },
    });

    try {
      const pod = manager.createPod({ title: plan.key, cwd, permissionMode: 'default' });
      await manager.openPod(pod.id);

      tally.enabled = true;
      const started = performance.now();
      await feed.run();
      record.replayMs = performance.now() - started;
      tally.enabled = false;
      record.writeMs = tally.ms;

      measureStore(store, pod.id, fedMalformed, record);
      measureReads(manager, pod.id, record);
    } finally {
      await manager.disposeAll();
    }
  } finally {
    store.close();
  }

  record.dbBytes = dbFilesOf(dbFile)
    .filter((file) => existsSync(file))
    .reduce((sum, file) => sum + statSync(file).size, 0);
}

async function replaySession(plan: SessionPlan, out: string): Promise<SessionRecord> {
  const record = blankRecord(plan);
  try {
    const dir = join(out, 'db', plan.label);
    mkdirSync(dir, { recursive: true });
    await drive(plan, join(dir, `${plan.id}.db`), out, record);
  } catch (err) {
    // Confined to this session: recorded by class and the run continues
    // (`replay-semantics.md` section 5, `error`).
    record.error = errorClass(err);
  }
  return record;
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

function sessionLine(record: SessionRecord): string {
  const malformed = record.eventsByType['malformed'] ?? 0;
  const line =
    `${record.key} events=${record.eventsStored} calf=${record.calfLanesOpened} ` +
    `malformed=${malformed} ms=${Math.round(record.replayMs)}`;
  return record.error === null ? line : `${line} error=${record.error}`;
}

export async function replay(options: ReplayOptions, print: (line: string) => void): Promise<ReplayResult> {
  const startedAt = new Date().toISOString();
  const { config, out, labels, limit } = options;

  const inventories: LabelInventory[] = labels.map((label) => {
    const folder = config.folders.get(label);
    if (folder === undefined) throw new Error(`label ${label} has no folder`);
    return inventoryLabel(label, folder);
  });

  mkdirSync(out, { recursive: true });
  const sessionsFile = join(out, 'sessions.jsonl');
  writeFileSync(sessionsFile, '');

  const records: SessionRecord[] = [];
  const transcriptsFound: Record<string, number> = {};
  const transcriptsReplayed: Record<string, number> = {};
  const subagentFilesFound: Record<string, number> = {};
  const subagentFilesAttached: Record<string, number> = {};
  const sessionErrors: Record<string, number> = {};

  for (const inventory of inventories) {
    const { label } = inventory;
    transcriptsFound[label] = inventory.sessions.length;
    subagentFilesFound[label] = inventory.subagentFilesFound;
    transcriptsReplayed[label] = 0;
    subagentFilesAttached[label] = 0;
    sessionErrors[label] = 0;

    const selected = limit === null ? inventory.sessions : inventory.sessions.slice(0, limit);
    for (const plan of selected) {
      const record = await replaySession(plan, out);
      records.push(record);
      appendFileSync(sessionsFile, `${JSON.stringify(record)}\n`);
      transcriptsReplayed[label] += 1;
      subagentFilesAttached[label] += record.subagentFiles;
      if (record.error !== null) sessionErrors[label] += 1;
      print(sessionLine(record));
    }
  }

  const errors = records.filter((record) => record.error !== null).length;
  const events = records.reduce((sum, record) => sum + record.eventsStored, 0);
  print(`replayed sessions=${records.length} errors=${errors} events=${events}`);

  const cpuList = cpus();
  writeFileSync(
    join(out, 'run.json'),
    `${JSON.stringify(
      {
        configPath: config.configPath,
        labels: [...labels],
        limit,
        startedAt,
        finishedAt: new Date().toISOString(),
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        cpuModel: cpuList[0]?.model ?? null,
        cpuCount: cpuList.length,
        totalMemBytes: totalmem(),
        transcriptsFound,
        transcriptsReplayed,
        subagentFilesFound,
        subagentFilesAttached,
        sessionErrors,
      },
      null,
      2,
    )}\n`,
  );

  return { records };
}
