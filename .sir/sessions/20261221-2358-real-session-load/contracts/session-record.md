# Contract: `SessionRecord` (one line of `<out>/sessions.jsonl`)

Boundary between: T1 (`replay` writes it) and T2 (`summarize` reads it). Field meanings are `replay-semantics.md` §5. Private: `sessionFile` and `sessionId` must never reach a committed file.

```ts
type Counts = Record<string, number>;

interface SessionRecord {
  /** "A".."F". */
  label: string;
  /** "<label>#<n>", harness-cli.md "Session key". */
  key: string;
  /** PRIVATE. Absolute path of the top-level transcript. */
  sessionFile: string;
  /** PRIVATE. The top-level transcript's basename without ".jsonl". */
  sessionId: string;

  transcriptBytes: number;          // the top-level file only
  subagentFiles: number;            // fed
  subagentFilesUnlinked: number;    // fed with parent_tool_use_id null
  subagentBytes: number;
  diskLines: number;                // non-empty lines, all files of the session
  diskLineTypes: Counts;
  notConvertedByType: Counts;
  fedByTypeSubtype: Counts;
  unparseableLines: number;
  syntheticUserLines: number;

  eventsStored: number;
  eventsByType: Counts;             // keys: EventType values (src/shared/contracts/events.ts)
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
  writeCalls: Counts;               // keys: appendMany, append, createLane, setLaneStatus, setLaneAgentId
  replayMs: number;
  firstPageMs: number;
  readMs: number;
  dbBytes: number;

  warnings: number;
  errors: number;
  /** null, or an error code / constructor name. Never a message. */
  error: string | null;
}
```

A session whose replay failed still has a record: `error` is set, and every measure it could not take is `0` / `{}`.
