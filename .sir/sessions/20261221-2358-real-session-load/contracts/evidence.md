# Contract: the committed evidence file

Boundary between: T2 (produces `docs/real-session-load/evidence.json` with `probe/session-load/summarize.ts`) and T4 (cites it in the findings). The file is committed to a public repository: it identifies sessions by key only (`<label>#<n>`, `harness-cli.md`) and carries no path, no session id, no project name and no transcript text.

## Producer

```
node <W>/probe/session-load/summarize.ts --in <out>/sessions.jsonl --run <out>/run.json --out <W>/docs/real-session-load/evidence.json
```

Plain Node type stripping: `summarize.ts` imports nothing from `src/` and nothing extensionless. It reads only its two inputs and writes only `--out`. Exit codes as `harness-cli.md`.

## Shape

```ts
type Counts = Record<string, number>;
interface Distribution { min: number; p50: number; p90: number; p99: number; max: number }

/** Numeric and Counts fields of SessionRecord (session-record.md), minus label, key, sessionFile, sessionId, error. */
interface Profile {
  transcriptBytes: number; subagentFiles: number; subagentFilesUnlinked: number; subagentBytes: number;
  diskLines: number; unparseableLines: number; syntheticUserLines: number;
  eventsStored: number; eventsByType: Counts; matriarchEventsByType: Counts;
  largestCalfLaneEvents: number; largestCalfLaneEventsByType: Counts;
  calfLanesOpened: number; lanesByStatus: Counts; malformedByClass: Counts; noRouteByType: Counts;
  firstPageEvents: number; eventsReadAll: number; readPages: number; podEventPushes: number; podEventsPushed: number;
  writeMs: number; replayMs: number; firstPageMs: number; readMs: number; dbBytes: number;
  warnings: number; errors: number;
}

interface LabelTotals {
  sessions: number;
  sessionErrors: number;
  errorClasses: Counts;
  /** Sums over the label's sessions. */
  transcriptBytes: number; subagentFiles: number; subagentFilesUnlinked: number; subagentBytes: number;
  diskLines: number; unparseableLines: number; syntheticUserLines: number;
  eventsStored: number; calfLanesOpened: number; dbBytes: number;
  writeMs: number; replayMs: number; firstPageMs: number; readMs: number; warnings: number; errors: number;
  /** Summed per key. */
  diskLineTypes: Counts; notConvertedByType: Counts; fedByTypeSubtype: Counts;
  eventsByType: Counts; lanesByStatus: Counts; malformedByClass: Counts; noRouteByType: Counts;
  /** Over the label's sessions, nearest-rank percentiles. */
  distributions: Record<DistributedMeasure, Distribution>;
}

type DistributedMeasure =
  | 'transcriptBytes' | 'eventsStored' | 'calfLanesOpened' | 'malformed'
  | 'writeMs' | 'firstPageMs' | 'readMs' | 'replayMs' | 'dbBytes' | 'largestLaneEvents';

type TopMeasure = DistributedMeasure | 'noRoute';

interface Evidence {
  schemaVersion: 1;
  /** From run.json: node, platform, arch, cpuModel, cpuCount, totalMemBytes, and the run's startedAt date (YYYY-MM-DD only). */
  machine: { node: string; platform: string; arch: string; cpuModel: string; cpuCount: number; totalMemBytes: number; runDate: string };
  /** run.json's per-label counts, copied. */
  corpus: Record<string, { transcriptsFound: number; transcriptsReplayed: number; subagentFilesFound: number; subagentFilesAttached: number }>;
  labels: Record<string, LabelTotals>;
  /** Same shape as LabelTotals, over every session of every label. */
  totals: LabelTotals;
  /** Per measure, the 5 highest sessions corpus-wide, descending; ties by key ascending. */
  top: Record<TopMeasure, { session: string; value: number }[]>;
  /** One Profile for every key that appears in `top`, and for every "<label>#1". */
  profiles: Record<string, Profile>;
}
```

Derived measures: `malformed` = `eventsByType.malformed` (0 when absent); `noRoute` = the sum of `noRouteByType`; `largestLaneEvents` = the larger of the Matriarch lane's event count (sum of `matriarchEventsByType`) and `largestCalfLaneEvents`.

Every session identifier in the file matches `^[A-F]#[1-9][0-9]*$`. No key or value is a path, a session id, or text read from a transcript; `Counts` keys are on-disk `type` / `subtype` strings, `EventType` values, malformed classes (`replay-semantics.md` §5), store method names, lane statuses or error classes.
