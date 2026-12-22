/**
 * One line of `<out>/sessions.jsonl`, exactly as `contracts/session-record.md`
 * states it. This file is the shape's one home in the source tree: a reader of
 * `sessions.jsonl` imports `SessionRecord` from here rather than declaring it
 * again. Field meanings are `contracts/replay-semantics.md` section 5.
 *
 * PRIVATE fields (`sessionFile`, `sessionId`) never reach a committed file.
 */

export type Counts = Record<string, number>;

export interface SessionRecord {
  /** "A".."F". */
  label: string;
  /** "<label>#<n>". */
  key: string;
  /** PRIVATE. Absolute path of the top-level transcript. */
  sessionFile: string;
  /** PRIVATE. The top-level transcript's basename without ".jsonl". */
  sessionId: string;

  transcriptBytes: number;
  subagentFiles: number;
  subagentFilesUnlinked: number;
  subagentBytes: number;
  diskLines: number;
  diskLineTypes: Counts;
  notConvertedByType: Counts;
  fedByTypeSubtype: Counts;
  unparseableLines: number;
  syntheticUserLines: number;

  eventsStored: number;
  eventsByType: Counts;
  matriarchEventsByType: Counts;
  largestCalfLaneEvents: number;
  largestCalfLaneEventsByType: Counts;
  calfLanesOpened: number;
  lanesByStatus: Counts;
  malformedByClass: Counts;
  noRouteByType: Counts;

  firstPageEvents: number;
  eventsReadAll: number;
  readPages: number;
  podEventPushes: number;
  podEventsPushed: number;

  writeMs: number;
  writeCalls: Counts;
  replayMs: number;
  firstPageMs: number;
  readMs: number;
  dbBytes: number;

  warnings: number;
  errors: number;
  /** null, or an error code / constructor name. Never a message. */
  error: string | null;
}

/** Adds one to `counts[key]`. */
export function bump(counts: Counts, key: string, by = 1): void {
  counts[key] = (counts[key] ?? 0) + by;
}
