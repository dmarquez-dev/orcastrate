/**
 * Conversion of one on-disk transcript line into at most one stream item, and
 * the timestamp merge of a session's files into one stream
 * (`contracts/replay-semantics.md` sections 2 and 3).
 *
 * Every line goes through the shipped `parseStreamLine` first, so a line that
 * is not JSON becomes exactly the `malformed` item the app's own parser makes.
 */

import { readFileSync } from 'node:fs';

import { parseStreamLine } from '../../../src/main/pod';
import type { PodStreamItem } from '../../../src/main/pod';

/** On-disk type key of a line that is not valid JSON. */
export const UNPARSEABLE = '<unparseable>';
/** On-disk type key of a line whose `type` is absent or not a string. */
export const NO_TYPE = '<none>';

export interface ConvertedLine {
  /** Merge key: `Date.parse` of the line's timestamp, or the carried-over one. */
  at: number;
  /** `diskLineTypes` key. */
  diskType: string;
  /** The item fed, or `null` when the line has no SDK counterpart. */
  item: PodStreamItem | null;
  /** `fedByTypeSubtype` key when `item` is not null. */
  fedKey: string | null;
  /** True for a `user` line fed with `isSynthetic: true`. */
  synthetic: boolean;
}

/** One file of a session, with the `P` its lines carry. */
export interface SessionSource {
  /** PRIVATE. */
  path: string;
  /** `parent_tool_use_id` for every line of this file. */
  parentToolUseId: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Non-empty lines of a file, in file order. The file is opened read-only. */
export function readTranscriptLines(path: string): string[] {
  return readFileSync(path, { encoding: 'utf8', flag: 'r' })
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
}

interface Conversion {
  diskType: string;
  item: PodStreamItem | null;
  fedKey: string | null;
  synthetic: boolean;
  /** NaN when the line has no parseable `timestamp`. */
  timestamp: number;
}

function convertLine(rawLine: string, parentToolUseId: string | null): Conversion {
  const parsed = parseStreamLine(rawLine);
  if (parsed.kind === 'malformed') {
    return { diskType: UNPARSEABLE, item: parsed, fedKey: UNPARSEABLE, synthetic: false, timestamp: NaN };
  }

  const line = parsed.message;
  if (!isRecord(line) || typeof line['type'] !== 'string') {
    return { diskType: NO_TYPE, item: null, fedKey: null, synthetic: false, timestamp: NaN };
  }
  const type = line['type'];
  const stamp = line['timestamp'];
  const timestamp = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
  const notFed: Conversion = { diskType: type, item: null, fedKey: null, synthetic: false, timestamp };

  let message: Record<string, unknown>;
  let synthetic = false;
  switch (type) {
    case 'assistant':
    case 'user': {
      message = {
        type,
        message: line['message'],
        parent_tool_use_id: parentToolUseId,
        uuid: line['uuid'],
        session_id: line['sessionId'],
      };
      if (type === 'user') {
        if (line['isMeta'] === true || line['isCompactSummary'] === true) {
          message['isSynthetic'] = true;
          synthetic = true;
        }
        if ('toolUseResult' in line) message['tool_use_result'] = line['toolUseResult'];
      }
      break;
    }
    case 'system': {
      // Every key unchanged, the subtype NOT renamed.
      message = { ...line, session_id: line['sessionId'], parent_tool_use_id: parentToolUseId };
      break;
    }
    default:
      return notFed;
  }

  const subtype = typeof message['subtype'] === 'string' ? message['subtype'] : NO_TYPE;
  return {
    diskType: type,
    item: { kind: 'message', message },
    fedKey: type === 'system' ? `system/${subtype}` : type,
    synthetic,
    timestamp,
  };
}

/**
 * Converts every non-empty line of one file. A line with no parseable
 * timestamp takes the previous line's; the file's first such line sorts before
 * everything.
 */
export function convertSource(source: SessionSource): ConvertedLine[] {
  let previous = Number.NEGATIVE_INFINITY;
  return readTranscriptLines(source.path).map((rawLine) => {
    const { timestamp, ...rest } = convertLine(rawLine, source.parentToolUseId);
    const at = Number.isNaN(timestamp) ? previous : timestamp;
    previous = at;
    return { at, ...rest };
  });
}

/**
 * The timestamp merge. Each file keeps its own order; the next line comes from
 * the file whose next line is earliest; a tie goes to the earlier source, so
 * `sources` must be the top-level transcript first, then the subagent files
 * ascending by file name.
 */
export function mergeByTimestamp(sources: readonly ConvertedLine[][]): ConvertedLine[] {
  const cursors = sources.map(() => 0);
  const merged: ConvertedLine[] = [];
  for (;;) {
    let best = -1;
    let bestAt = 0;
    sources.forEach((lines, index) => {
      const next = lines[cursors[index] ?? 0];
      if (next === undefined) return;
      if (best === -1 || next.at < bestAt) {
        best = index;
        bestAt = next.at;
      }
    });
    if (best === -1) return merged;
    const cursor = cursors[best] ?? 0;
    const line = sources[best]?.[cursor];
    if (line === undefined) return merged;
    merged.push(line);
    cursors[best] = cursor + 1;
  }
}
