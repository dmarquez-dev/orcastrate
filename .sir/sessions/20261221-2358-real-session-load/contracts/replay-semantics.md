# Contract: replay semantics (conversion, subagent feed, pipeline, measures)

Boundary between: T1 (implements), T2 (runs it and summarizes what it measures), T4 (states its caveats in the findings, D4 and D9). Every per-session measure named in `session-record.md` means what this file says it means.

## 1. Pipeline: the shipped code, assembled as the app assembles it

Each top-level transcript becomes **one Pod** in **its own** SQLite database file, driven through:

- `openEventStore(<db file>)` from `src/main/store` (then `migrate()`);
- `PodManager` from `src/main/pod-manager`, with `routingMode: ROUTING_MODE` and `push: createPushes(<harness counter>)`, both exported from `src/main/pod-manager`;
- a `PodRunner` built by `createPodRunnerWith(<harness SdkBridge>)` from `src/main/pod` — the seam `tests/unit/ipc/helpers.ts` uses at its `createRunner` (line 247 at 92435e9). The harness's `SdkBridge` yields the converted stream items (section 2) as its `stream` and never calls the SDK.

So `LaneRouter.ingest` (`src/main/lane/lane-router.ts:237`) is reached through `PodManager`'s own `onMessage` → `#persist` path, and lane rows are written by `PodManager`'s own code. The harness copies neither the router, the store, nor `PodManager`'s persistence glue. It never imports `defaultSdkBridge`, `createPodRunner` (without `With`), or `src/main/index.ts`.

The Pod is created with the run's output directory as its `cwd`. No prompt is ever sent. After the last item is consumed, measures are read (section 5) and the Pod is disposed with `PodManager.disposeAll()`, which marks the session disposed before the runner stops, so the stream's end adds no event.

## 2. Conversion: one on-disk line → at most one stream item

Every non-empty line of a transcript file is classified by its JSON `type`:

| On-disk line | Stream item fed |
| --- | --- |
| not valid JSON (e.g. a half-written last line) | the item the shipped `parseStreamLine(<line>)` (`src/main/pod`) returns — a `malformed` item. Counted in `unparseableLines`. |
| `type: "assistant"` | `{ kind: 'message', message: { type: 'assistant', message: <line.message>, parent_tool_use_id: P, uuid: <line.uuid>, session_id: <line.sessionId> } }` |
| `type: "user"` | as `assistant`, with `type: 'user'`; plus `isSynthetic: true` when the line has `isMeta === true` or `isCompactSummary === true` (otherwise no `isSynthetic` key); plus `tool_use_result: <line.toolUseResult>` when that key is present. Lines so flagged are counted in `syntheticUserLines`. |
| `type: "system"` | `{ kind: 'message', message: <every key of the line, unchanged>, plus session_id: <line.sessionId> and parent_tool_use_id: P }`. The `subtype` is **not renamed** (an on-disk `local_command` stays `local_command`). |
| any other `type`, or no string `type` | **nothing is fed.** Counted per `type` in `notConvertedByType` (key `"<none>"` when `type` is absent or not a string). |

`P` is `null` for a line of the top-level transcript. For a line of a subagent file it is the `toolUseId` string read from that file's `.meta.json`; when the meta file is missing, unreadable, or has no string `toolUseId`, `P` is `null` and the file is counted in `subagentFilesUnlinked` (it is still fed).

No other message is synthesized: no `result`, no `system/init`, no `system/task_started` / `task_updated` / `task_notification`, no `stream_event`.

## 3. Subagent feed (D4)

On disk a subagent's transcript is a separate file; the live SDK stream with `forwardSubagentText` interleaves its messages into the parent stream, tagged with `parent_tool_use_id`. The harness reproduces that by a **timestamp merge**:

- every file (the top-level transcript and each of its subagent files) keeps its own line order;
- at each step the next item comes from the file whose next line has the earliest `timestamp` (compared as `Date.parse` values);
- ties go to the top-level transcript first, then to subagent files in ascending file-name order;
- a line with no parseable `timestamp` (including an unparseable line) takes the timestamp of the previous line in the same file, or sorts before everything when it is the file's first line.

Consequences the findings must state (T4):

1. A Calf lane is opened by the router when it routes the **dispatching `Agent`/`Task` tool_use block** in the parent's stream (`routeDispatch`), not by the subagent file. `calfLanesOpened` therefore counts dispatches the router turned into lanes, up to its depth cap (`DEFAULT_MAX_LANE_DEPTH = 2`, `lane-router.ts:128`).
2. Subagent messages reach their Calf lane only through `P`; a subagent whose `P` matches no lane the router knows routes to the Matriarch (router contract, `src/shared/contracts/lane-router.ts`, `ingest`).
3. On-disk transcripts carry no `system/task_*` messages and no `result`, so **no Calf lane is ever closed** by the replay and `onTurnEnd` never fires: `lanesByStatus` is expected to show every Calf `running`. Lane closure is not measured by this harness.
4. Sessions run from a terminal mostly dispatched agents in the background; the app forces foreground dispatch (`forceForegroundDispatch`, `src/main/pod/options.ts`). The merge models the app's foreground interleaving, not what the terminal session's own stream carried.

## 4. What is read

Only the files `corpus-config.md` names. Every transcript and meta file is opened read-only. Nothing is written outside the run's output directory (`harness-cli.md`).

## 5. Measures (per session)

- **eventsStored** — rows in the database's `events` table after the last item is consumed and before disposal.
- **eventsByType** — those rows counted by `events.type`.
- **calfLanesOpened** — rows in `lanes` with `kind = 'calf'`.
- **lanesByStatus** — `lanes` rows counted by `status`, Matriarch included.
- **matriarchEventsByType** — `eventsByType` restricted to the Matriarch lane.
- **largestCalfLaneEvents / largestCalfLaneEventsByType** — the Calf lane with the most events, and its counts by type (0 / `{}` when there is no Calf).
- **malformedByClass** — `malformed` rows counted by class, from `payload.parseError`:
  - `no-route:<t>` — starts with `unrecognized message type ` (`lane-router.ts:362`); `<t>` is the type the router named, quotes removed;
  - `reserved-subtype:<s>` — matches `system subtype "<s>" is reserved for` (`lane-router.ts:621-663`);
  - `unreadable-block:<b>` — starts with `unrecognized content block type ` (`src/main/lane/messages.ts:221`); `<b>` the block type, quotes removed;
  - `unreadable-block` — any other `messages.ts` block reason (`:176`, `:195`, `:205`);
  - `not-envelope` — equals `not an SDK message envelope` (`src/main/pod/pod-runner.ts`, `#consume`);
  - `router-error` — starts with `router error: ` (`lane-router.ts:244`);
  - `unparseable-line` — every `malformed` row produced from an item the harness fed as `parseStreamLine`'s `malformed` item;
  - `other` — anything else.
  A class key never contains any part of a `rawLine` or of a JSON parse error message.
- **noRouteByType** — the `no-route:<t>` classes, keyed by `<t>`.
- **diskLineTypes** — every non-empty line of the session's files counted by on-disk `type` (`"<unparseable>"`, `"<none>"` as above).
- **fedByTypeSubtype** — items fed, keyed `"<type>"`, or `"system/<subtype>"` for `system`, or `"<unparseable>"`.
- **writeMs** — summed wall time (`performance.now()`) spent inside the store's `appendMany`, `append`, `createLane`, `setLaneStatus` and `setLaneAgentId` during the feed; **writeCalls** — call counts per those methods.
- **replayMs** — wall time from feeding the first item to consuming the last.
- **firstPageMs / firstPageEvents** — wall time of, and events returned by, one `PodManager.readEvents({ podId, afterSeq: 0, limit: 500, fromLatestClear: true })`. This is what the renderer reads when a Pod is activated: `setActivePod` calls `loadMoreEvents` once (`src/renderer/src/state/store.ts:854`), and `loadMoreEvents` (`:1090`) reads one page per call, of `DEFAULT_BACKFILL_PAGE_SIZE = 500` (`:74`). Later pages are read only when a pane's `onLoadMore` calls `loadMoreEvents` again (`src/renderer/src/App.tsx:252-254`).
- **readMs** — wall time to page that same read from `afterSeq: 0` until `hasMore` is false, advancing `afterSeq` to the highest `seq` returned: the cost of loading every page. **eventsReadAll** — events those pages returned; **readPages** — pages read.
- **podEventPushes / podEventsPushed** — `podEvent` pushes `PodManager` made through `createPushes`, and the events they carried.
- **dbBytes** — size of the database file plus any `-wal` and `-shm` siblings, after the store is closed.
- **warnings / errors** — calls `PodManager` made to its injected logger's `warn` / `error`.
- **error** — `null`, or the class of a failure that stopped this session's replay (an error `code` or constructor name, never a message that could quote transcript text). A failed session is recorded and the run continues.
