# Real-session load: findings

Would Orcastrate handle the load of real Claude Code sessions? To find out, the on-disk transcripts of six projects, labelled A to F, were replayed offline through the app's own main-process pipeline. Each top-level transcript became one Pod, with its subagent transcripts merged in, and was stored in its own SQLite database. The transcript renderer was then judged by reading its code.

How to read the figures:

- Every corpus figure comes from `docs/real-session-load/evidence.json`, and the JSON path it was read from is cited beside it, for example `totals.eventsStored` or `profiles['A#1'].readMs`.
- Sessions are named by label and rank only. `A#1` is label A's largest top-level transcript by bytes.
- Every `file:line` is a path under `src/`, read in the tree at commit `8e2155c`.
- Renderer costs come from `docs/real-session-load/renderer-cost-model.md`, which is called "the cost model" below.
- The harness that produced the evidence is `probe/session-load/`.

## What holds

- **Every session replays without a failure.** `totals.sessions` is 491, `totals.sessionErrors` is 0 and `totals.errorClasses` is `{}`. For every label, `corpus.<label>.transcriptsReplayed` equals `corpus.<label>.transcriptsFound`, so no transcript in the corpus folders was skipped.
- **Nothing the corpus fed was malformed or left unrouted.**
  - `totals.unparseableLines` is 0.
  - `totals.malformedByClass` is `{}` and `totals.noRouteByType` is `{}`.
  - `totals.eventsByType` has no `malformed` key, and `totals.distributions.malformed.max` is 0.
  - `PodManager` called its logger's `warn` and `error` 0 times (`totals.warnings`, `totals.errors`).
- **The stored events add up to the fed items.**
  - Every fed `assistant` line is accounted for. `totals.fedByTypeSubtype.assistant` is 151407. That equals `totals.eventsByType.assistant_text` 12188 + `totals.eventsByType.thinking` 39540 + `totals.eventsByType.tool_use` 99679.
  - Every fed `user` line is accounted for. `totals.fedByTypeSubtype.user` is 109735. That equals `totals.eventsByType.user_message` 3226 + `totals.eventsByType.tool_result` 99674 + `totals.syntheticUserLines` 6835.
  - `totals.eventsByType.system` is 12784. That is the fed `system/*` lines, 5949 (the sum of the `system/*` keys of `totals.fedByTypeSubtype`), plus the 6835 synthetic user lines. This is consistent with the router, which turns a user message flagged `isSynthetic` into one `system` event built from its first text block (`main/lane/lane-router.ts:390-400`). So `system` events are not one per on-disk `system` line.
  - `totals.eventsStored` is 268967. That equals 151407 + 109735 + 5949 + `totals.eventsByType.lane_opened` 1876.
  - These are balances of totals: the evidence file records no per-line breakdown that would prove the match line by line.
- **Subagent transcripts link to lanes.**
  - `totals.subagentFiles` is 1876 and `totals.subagentFilesUnlinked` is 0. For every label, `corpus.<label>.subagentFilesAttached` equals `corpus.<label>.subagentFilesFound`.
  - The router opened `totals.calfLanesOpened` 1876 Calf lanes. The largest number in one session was `top.calfLanesOpened[0].value` 57, in `top.calfLanesOpened[0].session` E#1.
  - The two totals are equal, but nothing here pairs one subagent file with one lane.
- **Store writes keep up.**
  - Every session together took `totals.replayMs` 29061.8 ms, fed as fast as the pipeline would take the items. Of that, `totals.writeMs` 27215.3 ms was spent inside the store's write methods.
  - The slowest session took `top.replayMs[0].value` 1205.0 ms (E#1). It stored `profiles['E#1'].eventsStored` 7051 events.
  - The p99 session took `totals.distributions.replayMs.p99` 338.1 ms.
  - All of these are rounded to 0.1 ms.
- **Store reads are fast.**
  - The first page is the read a Pod's activation makes. It took at most `totals.distributions.firstPageMs.max` 45.5 ms, and `totals.distributions.firstPageMs.p99` 13.5 ms at p99.
  - Reading every page took at most `totals.distributions.readMs.max` 99.6 ms. That was E#1, over `profiles['E#1'].readPages` 15 pages.
- **Databases are smaller than their transcripts.**
  - All databases together take `totals.dbBytes` 568324096 bytes. The transcripts they came from take `totals.transcriptBytes` 1080592231 bytes, plus `totals.subagentBytes` 1630470451 bytes of subagent transcripts.
  - The largest database is `top.dbBytes[0].value` 12038144 bytes (E#1).

## What breaks

The corpus fed no type the router cannot route, so nothing here is a routing failure the corpus produced. What breaks is the renderer at the sizes the corpus reaches, plus the SDK types with no route, which the corpus could not exercise. The renderer items are risks read from code and sized with corpus figures where a figure exists. Each item has a row in `Proposed backlog rows`.

1. **The transcript pane renders every loaded event of its lane.** The renderer has no windowing or virtualization (cost model, section 4).
   - The largest lane in the corpus holds `top.largestLaneEvents[0].value` 1010 events. It is A#1's Matriarch lane.
   - A#1's largest Calf lane holds `profiles['A#1'].largestCalfLaneEvents` 976 more.
   - With every page loaded and that Calf in the split pane, both panes render every one of those events under the full filter. `Renderer load` puts that at 11563 to 12938 DOM elements, worked from `profiles['A#1'].matriarchEventsByType` and `profiles['A#1'].largestCalfLaneEventsByType`.
   - Across the corpus, a session's largest lane is `totals.distributions.largestLaneEvents.p90` 421 events at p90 and `totals.distributions.largestLaneEvents.p99` 864 at p99.
2. **Activating a Pod shows its oldest events, not its newest.**
   - `setActivePod` reads one page from `afterSeq` 0 (`renderer/src/state/store.ts:854`, `:1106`), and the store returns events `ORDER BY seq ASC` (`main/store/sqlite-event-store.ts:493`).
   - That page is `profiles['E#1'].firstPageEvents` 500 events. E#1 needs `profiles['E#1'].readPages` 15 pages, so its newest events are 15 − 1 = 14 Load-more presses away. A#1 needs `profiles['A#1'].readPages` 12 pages, which is 11 presses.
   - At p90, a session stores `totals.distributions.eventsStored.p90` 1045 events. That is more than two pages of 500, so at least one session in ten opens on a page that is not its latest.
3. **Every live push re-renders every rendered row.**
   - `Workspace` creates a new `jumpToLane` closure on every render (`renderer/src/App.tsx:218-220`). This defeats `memo` on `TranscriptEventItem` (cost model, section 3, step 5).
   - The replay measured how often `PodManager` pushes. A#1 made `profiles['A#1'].podEventPushes` 5861 pushes for `profiles['A#1'].podEventsPushed` 5884 events. E#1 made `profiles['E#1'].podEventPushes` 6994 pushes for `profiles['E#1'].podEventsPushed` 7051 events. That is close to one push per event.
   - So a session of this size running live re-renders every row of both panes on nearly every event.
4. **Every store commit scans every loaded event of the active Pod.**
   - `latestClearSeqOf` (`renderer/src/state/workspace-provider.tsx:335-345`) calls `conversationBoundaryOf` on each loaded event. It runs on every store commit, and on every elapsed-clock tick while a lane is running (cost model, section 3, step 2).
   - Once every page of A#1 is loaded, that is `profiles['A#1'].eventsReadAll` 5884 events per commit.
5. **Payload work is redone on every row render.**
   - Each `tool_result` row runs `toolResultCharCount`, which calls `JSON.stringify` on content that is not a string, on every render (`renderer/src/transcript/TranscriptEventItem.tsx:133`).
   - `tool_result` is the most common stored type: `totals.eventsByType.tool_result` 99674 of `totals.eventsStored` 268967. A#1's Matriarch lane alone holds `profiles['A#1'].matriarchEventsByType.tool_result` 358.
   - Together with item 3, this work repeats on nearly every push.
6. **`tool_use_summary` has no route.** It falls to `default` (`main/lane/lane-router.ts:360-364`) and is stored as a Matriarch `malformed` event. The default filter shows such an event, including its full raw line (cost model, section 1).
   - The installed SDK declares no option that gates this message.
   - The corpus cannot say how often it arrives. `tool_use_summary` is absent from `totals.diskLineTypes`, and the conversion feeds no type the transcripts do not hold.
7. **`stream_event` has no route (dormant).** The SDK emits it only when the `includePartialMessages` option is set, and the app does not set that option today. If it ever did, every partial-message event would be stored as `malformed`. The corpus fed none: `totals.fedByTypeSubtype` has no `stream_event` key.
8. **`prompt_suggestion` has no route (dormant).** The SDK emits it only when the `promptSuggestions` option is set, and the app does not set that option either. The corpus fed none: `totals.fedByTypeSubtype` has no `prompt_suggestion` key.

Two results follow from the method and are not defects. Both are explained under `Method and caveats`:

- every Calf lane stays `running` (`totals.lanesByStatus`);
- every `system/local_command` line is stored as an ordinary `system` event.

## Method and caveats

**Pipeline.** Each top-level transcript is replayed as one Pod in its own database. The shipped code does the work:

- `PodManager` with the shipped routing mode and pushes;
- a `PodRunner` built by `createPodRunnerWith` over a harness bridge;
- `LaneRouter`;
- the SQLite event store.

The harness's bridge yields the converted transcript lines as its stream. No prompt is sent.

**What is enforced, and what is not.** The harness README says no network module is imported. That is not true of any harness that drives the shipped `PodRunner` and `PodManager`:

- `main/pod/pod-runner.ts:39` value-imports `defaultSdkBridge`;
- `main/pod/sdk-bridge.ts:13` value-imports `@anthropic-ai/claude-agent-sdk`;
- `main/pod-manager/pod-manager.ts:89` imports the `../pod` index.

So the SDK package is loaded. When the harness was reviewed, a trace of the built-in modules Node had loaded during the self-check listed `child_process`, `net`, `http`, `https` and `tls`. The same trace of `node -e 0` listed none of them.

The corpus run ran under Node's permission model, with no `--allow-child-process` and with writes allowed only to the run's `--out` directory. Under it, the guarantees are these:

- no SDK function is called, because the harness bridge replaces `defaultSdkBridge`, so `query` is never invoked;
- no child process can start;
- nothing is written outside `--out`.

Since `query` is never invoked, no token is spent. Node's permission model has no network flag, so it does not block sockets. That no network request is made rests on `query` never being called.

**Subagent feed.** On disk, a subagent's transcript is a separate file. The live stream with `forwardSubagentText` (set at `main/pod-manager/pod-manager.ts:926`) interleaves those messages into the parent stream, tagged with `parent_tool_use_id`. The replay reproduces this with a timestamp merge:

- each file keeps its own line order;
- the next item always comes from the file whose next line has the earliest `timestamp`;
- ties go to the top-level transcript, then to subagent files by file name.

A subagent file's `parent_tool_use_id` is the `toolUseId` read from its `.meta.json`. This choice has four consequences for the Calf-lane figures:

1. **The router opens a Calf lane when it routes the parent's dispatching `Agent`/`Task` `tool_use` block** (`routeDispatch`), not when a subagent file appears. `calfLanesOpened` therefore counts dispatches the router turned into lanes, up to its depth cap (`DEFAULT_MAX_LANE_DEPTH`, `main/lane/lane-router.ts:128`).
2. **A subagent's messages reach its Calf lane only through `parent_tool_use_id`.** A subagent whose id matches no lane the router knows routes to the Matriarch.
3. **No Calf lane is ever closed by the replay.** On-disk transcripts carry no `system/task_*` messages and no `result`, so `onTurnEnd` never fires either. Every Calf stays `running`: `totals.lanesByStatus` is `{"running": 2367}`, which is the 491 Matriarch lanes (`totals.sessions`) plus the 1876 Calf lanes (`totals.calfLanesOpened`). Lane closure is not measured here.
4. **The merge models the app's foreground interleaving.** Sessions run from a terminal often dispatched agents in the background. The app forces foreground dispatch (`forceForegroundDispatch`, `main/pod/options.ts:163`, installed as a pre-tool-use hook at `main/pod/pod-runner.ts:187`). So the merge shows what the app's stream would carry, not what the terminal session's own stream carried.

**Conversion choices.** These affect how the figures should be weighed:

- **User lines flagged `isMeta` or `isCompactSummary` are fed with `isSynthetic: true`.** This is a judgment call: the SDK declares `isSynthetic?: boolean` without defining it. `totals.syntheticUserLines` 6835 lines were flagged this way. The router stores each one as a `system` event of subtype `synthetic_user_message` (`main/lane/messages.ts:62`), not as a `user_message`.
- **`system` lines are fed with every key unchanged, and their subtypes are not renamed.**
  - An on-disk `local_command` stays `local_command`, so `totals.fedByTypeSubtype['system/local_command']` 453 lines became ordinary, hidden `system` events. The SDK's own `local_command_output` subtype would have become `assistant_text` (`main/lane/lane-router.ts:690-699`).
  - The SDK's `sdk.d.ts` declares none of the fed subtypes `away_summary`, `local_command`, `stop_hook_summary` and `turn_duration`.
- **No message is synthesized.** There is no `result`, `system/init`, `system/task_started`, `task_updated`, `task_notification` or `stream_event`. So turn ends, lane closure and the `result`-driven paths are not exercised.
- **On-disk line types with no SDK counterpart are dropped, and counted.** `totals.diskLines` is 604470. Of those, 337379 were not fed: the sum of `totals.notConvertedByType`, listed by type under `SDK message types against routes`.
- **A line with no parseable `timestamp` takes the previous line's** for the merge. No such line affected the totals, since `totals.unparseableLines` is 0.

**Machine.** The timings were taken on one machine, read from the evidence file's `machine`:

- Node `v24.24.0` on `win32` `x64`;
- CPU `AMD Ryzen 7 PRO 7840U w/ Radeon 780M Graphics`, with 16 logical CPUs;
- 29705728000 bytes of memory;
- run date `2026-12-22`.

The timings are main-process times with no renderer and no IPC, and the sessions were fed back to back.

**Other caveats.**

- `top.malformed` and `top.noRoute` list A#1 to A#5 with value 0. Every session is 0 on both measures, and the ties are broken by session-key order, so those rows are not "the most malformed sessions".
- The cost model is exact for a session with no `/clear` boundary and an upper bound otherwise. For the profiles used under `Renderer load`, `eventsReadAll` equals `eventsStored`, so the read from the latest `/clear` cut nothing.
- The corpus grew while this work ran. The figures describe it at the run.
- Sessions started inside worktree folders are not in the corpus.

## SDK message types against routes

The installed SDK is `@anthropic-ai/claude-agent-sdk` 0.3.235. Its `SDKMessage` union is at `sdk.d.ts:4310`.

```
grep -m1 '^export declare type SDKMessage =' node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts | tr '|' '\n' | wc -l
```

prints `39`. The table has one row per member, in the union's order. The `type` and `subtype` columns are read from each member's declaration.

`LaneRouter.route`'s `switch (type)` is at `main/lane/lane-router.ts:285-365`.

```
sed -n '285,365p' src/main/lane/lane-router.ts | grep -c "case '"
```

prints `8`. The table's `type` column holds 11 distinct values: `assistant`, `user`, `result`, `system`, `stream_event`, `tool_progress`, `auth_status`, `tool_use_summary`, `rate_limit_event`, `prompt_suggestion` and `conversation_reset`. The three with no `case` are `stream_event`, `tool_use_summary` and `prompt_suggestion`. Each falls to `default` (`:360`) and is stored as a Matriarch `malformed` event with the reason `unrecognized message type` (`:362`).

**How the table's routes are written.**

- **"ordinary"** means `routeSystem`'s fall-through: one Matriarch `system` event carrying the subtype (`:716`).
- **Reserved subtypes.** `routeSystem` first refuses four reserved subtypes (`:617`, `:629`, `:654`). No member's `subtype` equals any of them.
- **Fed** is `totals.fedByTypeSubtype`, keyed `<type>` or `system/<subtype>`. "0 (no key)" means the key is absent from that map.

| # | Member | `type` | `subtype` | Route | Fed (`totals.fedByTypeSubtype`) |
|---|---|---|---|---|---|
| 1 | `SDKAssistantMessage` | `assistant` | — | `case 'assistant'` (`:286`) → `routeTranscript` (`:382`) | 151407 (`assistant`) |
| 2 | `SDKUserMessage` | `user` | — | `case 'user'` (`:287`) → `routeTranscript`. With `isSynthetic: true`, the first text block becomes one `system` event, `synthetic_user_message` (`:390-400`, `:1148`) | 109735 (`user`), of which `totals.syntheticUserLines` 6835 flagged `isSynthetic` |
| 3 | `SDKUserMessageReplay` | `user` (`isReplay: true`) | — | `case 'user'` → `routeTranscript`. The first text block becomes one `system` event, `replayed_user_message` (`:1149`) | 0 as replays: the conversion never sets `isReplay` |
| 4 | `SDKResultMessage` | `result` | `success` or one of four `error_*` | `case 'result'` (`:293`) → `routeResult` (`:863`) | 0 (no key) |
| 5 | `SDKSystemMessage` | `system` | `init` | `case 'system'` (`:290`) → `routeSystem` (`:614`), ordinary | 0 (no key) |
| 6 | `SDKPartialAssistantMessage` | `stream_event` | — | no case: `default` (`:360`), stored as `malformed` | 0 (no key) |
| 7 | `SDKCompactBoundaryMessage` | `system` | `compact_boundary` | `routeSystem` `compact_boundary` branch (`:642`): a Matriarch boundary `system` event | 52 (`system/compact_boundary`) |
| 8 | `SDKStatusMessage` | `system` | `status` | `routeSystem`, ordinary | 0 (no key) |
| 9 | `SDKAPIRetryMessage` | `system` | `api_retry` | `routeSystem`, ordinary | 0 (no key) |
| 10 | `SDKControlRequestProgressMessage` | `system` | `control_request_progress` | `routeSystem`, ordinary | 0 (no key) |
| 11 | `SDKModelRefusalFallbackMessage` | `system` | `model_refusal_fallback` | `routeSystem`, ordinary | 0 (no key) |
| 12 | `SDKModelRefusalNoFallbackMessage` | `system` | `model_refusal_no_fallback` | `routeSystem`, ordinary | 0 (no key) |
| 13 | `SDKLocalCommandOutputMessage` | `system` | `local_command_output` | `routeSystem` `local_command_output` branch (`:690`): Matriarch `assistant_text` when `content` is non-empty, else ordinary | 0 (no key) |
| 14 | `SDKHookStartedMessage` | `system` | `hook_started` | `routeSystem`, ordinary | 0 (no key) |
| 15 | `SDKHookProgressMessage` | `system` | `hook_progress` | `routeSystem`, ordinary | 0 (no key) |
| 16 | `SDKHookResponseMessage` | `system` | `hook_response` | `routeSystem`, ordinary | 0 (no key) |
| 17 | `SDKPluginInstallMessage` | `system` | `plugin_install` | `routeSystem`, ordinary | 0 (no key) |
| 18 | `SDKToolProgressMessage` | `tool_progress` | — | `case 'tool_progress'` (`:305`): a Matriarch `system` event | 0 (no key) |
| 19 | `SDKAuthStatusMessage` | `auth_status` | — | `case 'auth_status'` (`:334`): an `error` event when `error` is a non-empty string, else a Matriarch `system` event | 0 (no key) |
| 20 | `SDKTaskNotificationMessage` | `system` | `task_notification` | `routeSystem`, ordinary, then `onTaskNotification` (`:732`) | 0 (no key) |
| 21 | `SDKTaskStartedMessage` | `system` | `task_started` | `routeSystem`, ordinary, then `onTaskStarted` (`:726`) | 0 (no key) |
| 22 | `SDKTaskUpdatedMessage` | `system` | `task_updated` | `routeSystem`, ordinary, then `onTaskUpdated` (`:729`) | 0 (no key) |
| 23 | `SDKTaskProgressMessage` | `system` | `task_progress` | `routeSystem` `task_progress` branch (`:701`): a `system` event on the lane resolved from `tool_use_id` | 0 (no key) |
| 24 | `SDKBackgroundTasksChangedMessage` | `system` | `background_tasks_changed` | `routeSystem`, ordinary | 0 (no key) |
| 25 | `SDKThinkingTokensMessage` | `system` | `thinking_tokens` | `routeSystem`, ordinary | 0 (no key) |
| 26 | `SDKSessionStateChangedMessage` | `system` | `session_state_changed` | `routeSystem`, ordinary | 0 (no key) |
| 27 | `SDKWorkerShuttingDownMessage` | `system` | `worker_shutting_down` | `routeSystem`, ordinary | 0 (no key) |
| 28 | `SDKCommandsChangedMessage` | `system` | `commands_changed` | `routeSystem`, ordinary | 0 (no key) |
| 29 | `SDKNotificationMessage` | `system` | `notification` | `routeSystem`, ordinary | 0 (no key) |
| 30 | `SDKFilesPersistedEvent` | `system` | `files_persisted` | `routeSystem`, ordinary | 0 (no key) |
| 31 | `SDKToolUseSummaryMessage` | `tool_use_summary` | — | no case: `default` (`:360`), stored as `malformed` | 0 (no key) |
| 32 | `SDKMemoryRecallMessage` | `system` | `memory_recall` | `routeSystem`, ordinary | 0 (no key) |
| 33 | `SDKRateLimitEvent` | `rate_limit_event` | — | `case 'rate_limit_event'` (`:296`): a Matriarch `system` event | 0 (no key) |
| 34 | `SDKElicitationCompleteMessage` | `system` | `elicitation_complete` | `routeSystem`, ordinary | 0 (no key) |
| 35 | `SDKPermissionDeniedMessage` | `system` | `permission_denied` | `routeSystem`, ordinary | 0 (no key) |
| 36 | `SDKPromptSuggestionMessage` | `prompt_suggestion` | — | no case: `default` (`:360`), stored as `malformed` | 0 (no key) |
| 37 | `SDKMirrorErrorMessage` | `system` | `mirror_error` | `routeSystem`, ordinary | 0 (no key) |
| 38 | `SDKInformationalMessage` | `system` | `informational` | `routeSystem` `informational` branch (`:668`): a Matriarch banner when `level` is `notice`, `suggestion` or `warning` and `content` is non-empty, else ordinary | 47 (`system/informational`) |
| 39 | `SDKConversationResetMessage` | `conversation_reset` | — | `case 'conversation_reset'` (`:318`): a Matriarch boundary `system` event | 0 (no key) |

**Fed `system` subtypes that no union member declares.** Each of these took `routeSystem`'s ordinary route (`:716`). For each, `grep -c "'<subtype>'"` on `sdk.d.ts` prints `0`.

| `totals.fedByTypeSubtype` key | Lines |
|---|---|
| `system/away_summary` | 198 |
| `system/local_command` | 453 |
| `system/stop_hook_summary` | 2816 |
| `system/turn_duration` | 2383 |

**On-disk line types the conversion did not feed.** These come from `totals.notConvertedByType`, and together they total 337379 lines.

| Type | Lines |
|---|---|
| `ai-title` | 16717 |
| `api-request` | 63181 |
| `api-request-blob` | 33669 |
| `api-request-route` | 8334 |
| `api-request-shape` | 2538 |
| `atis-latch` | 17297 |
| `attachment` | 57895 |
| `call-started` | 2378 |
| `cost-state` | 470 |
| `data-flow-incomplete` | 4 |
| `data-flow-records` | 63346 |
| `derived-from` | 484 |
| `file-history-delta` | 3194 |
| `file-history-snapshot` | 1425 |
| `last-prompt` | 17304 |
| `mode` | 17746 |
| `permission-mode` | 758 |
| `pr-link` | 123 |
| `queue-operation` | 8683 |
| `session-owner` | 17749 |
| `tools-used` | 4084 |

## Renderer load

This section applies the cost model to the three sessions at the top of `top.largestLaneEvents`: A#1, E#1 and E#2. Each figure is an estimate built from the cost model's per-type element bounds at first render, before the reader expands anything.

**Symbols.**

- **Primary pane.** `N` is the session's `matriarchEventsByType`.
- **Split pane.** `N` is the session's `largestCalfLaneEventsByType`. This assumes the largest Calf is the one in the split pane, which is the worst case (cost model, section 2).
- **c_pane** is the pane's own chrome: 10 to 21 elements for the primary pane and 10 to 23 for the split pane.
- **L** is the session's `calfLanesOpened`.

**Bounds used.**

- **Rows and elements per type.**
  - `user_message`, `assistant_text`, `thinking` and `lane_opened` are 3 elements each.
  - `system` is 3 to 4.
  - `tool_result` is 7 to 8.
  - A plain `tool_use` is 6.
  - A dispatch `tool_use` is 4 + 6k to 4 + 7k, and 4 when `k` is 0. `k` is 0 when the dispatched lane is not yet in the registry, not only in `'inline'` mode.
- **Bounding the dispatch cards.** A per-type profile does not split dispatches from plain calls. So `D`, the number of dispatches, is bounded by L, assuming no two dispatches name the same lane. The sum of `k` over one lane's dispatches is also at most L, because the lanes they name are disjoint subtrees. This gives `tool_use` elements between 6·N[tool_use] − 2·min(L, N[tool_use]) and 6·N[tool_use] + 7·L.
- **Under the default filter**, `thinking` and `lane_opened` are hidden. Only `x` of the `system` events are shown, where 0 ≤ x ≤ N[system]. None of these profiles holds a `lane_closed`, `error`, `malformed` or permission event.
- **At activation**, `setActivePod` reads one Pod-wide page of `firstPageEvents` events.
  - A pane's rows are at most min(firstPageEvents, R).
  - The two panes together hold at most `firstPageEvents` rows.
  - No row is more than 8 elements, except that a dispatch's 4 + 7k is 8 + 7k at most. So the elements are at most c_pane + 8·rows + 7·L, capped by the after-every-page bound.
  - The profile does not record how the first page splits across lanes, so the activation figures are upper bounds only.
- **After every page is loaded**, a pane holds every event of its lane. For all three sessions, `eventsReadAll` equals `eventsStored`, so no `/clear` cut applies.

### A#1

The session's inputs:

- `top.largestLaneEvents[0].value` = 1010
- `profiles['A#1'].calfLanesOpened` = 23, so L = 23
- `profiles['A#1'].firstPageEvents` = 500
- `profiles['A#1'].eventsReadAll` = 5884, which equals `profiles['A#1'].eventsStored` = 5884
- `profiles['A#1'].readPages` = 12

**Primary pane (Matriarch lane).** N = `profiles['A#1'].matriarchEventsByType`: assistant_text 83, system 120, thinking 89, tool_result 358, tool_use 358, user_message 2. c_pane is 10–21.

- `tool_use` elements: 6·358 − 2·23 = 2102 to 6·358 + 7·23 = 2309.
- **After every page, full filter.**
  - Rows: R_full = 2 + 83 + 89 + 120 + 358 + 358 = **1010**.
  - Elements = c_pane + 3·(2 + 83 + 89) + (3 to 4)·120 + (7 to 8)·358 + tool_use.
  - Minimum: 10 + 522 + 360 + 2506 + 2102 = **5500**.
  - Maximum: 21 + 522 + 480 + 2864 + 2309 = **6196**.
- **After every page, default filter.**
  - Rows: R_def = 2 + 83 + 358 + 358 + x, with 0 ≤ x ≤ 120, which is **801** to **921**.
  - Elements = c_pane + 3·(2 + 83) + tool_use + (7 to 8)·358 + (0 to 4·120).
  - Minimum: 10 + 255 + 2102 + 2506 + 0 = **4873**.
  - Maximum: 21 + 255 + 2309 + 2864 + 480 = **5929**.
- **At activation, full filter.**
  - Rows ≤ min(500, 1010) = **500**.
  - Elements ≤ min(21 + 8·500 + 7·23, 6196) = min(4182, 6196) = **4182**.
- **At activation, default filter.**
  - Rows ≤ min(500, 921) = **500**.
  - Elements ≤ min(21 + 8·500 + 7·23, 5929) = min(4182, 5929) = **4182**.

**Split pane (largest Calf lane).** N = `profiles['A#1'].largestCalfLaneEventsByType`: assistant_text 14, lane_opened 1, system 6, thinking 48, tool_result 453, tool_use 453, user_message 1. c_pane is 10–23.

- `tool_use` elements: 6·453 − 2·23 = 2672 to 6·453 + 7·23 = 2879.
- **After every page, full filter.**
  - Rows: R_full = 1 + 14 + 48 + 1 + 6 + 453 + 453 = **976**.
  - Elements = c_pane + 3·(1 + 14 + 48 + 1) + (3 to 4)·6 + (7 to 8)·453 + tool_use.
  - Minimum: 10 + 192 + 18 + 3171 + 2672 = **6063**.
  - Maximum: 23 + 192 + 24 + 3624 + 2879 = **6742**.
- **After every page, default filter.**
  - Rows: R_def = 1 + 14 + 453 + 453 + x, with 0 ≤ x ≤ 6, which is **921** to **927**.
  - Elements = c_pane + 3·(1 + 14) + tool_use + (7 to 8)·453 + (0 to 4·6).
  - Minimum: 10 + 45 + 2672 + 3171 + 0 = **5898**.
  - Maximum: 23 + 45 + 2879 + 3624 + 24 = **6595**.
- **At activation, full filter.**
  - Rows ≤ min(500, 976) = **500**.
  - Elements ≤ min(23 + 8·500 + 7·23, 6742) = min(4184, 6742) = **4184**.
- **At activation, default filter.**
  - Rows ≤ min(500, 927) = **500**.
  - Elements ≤ min(23 + 8·500 + 7·23, 6595) = min(4184, 6595) = **4184**.

**Both panes, after every page.**

- Full filter: 1010 + 976 = **1986** rows, and 5500 + 6063 = **11563** to 6196 + 6742 = **12938** elements.
- Default filter: **1722** to **1848** rows, and **10771** to **12524** elements.
- At activation, both panes together hold at most 500 rows.

### E#1

The session's inputs:

- `top.largestLaneEvents[1].value` = 990
- `profiles['E#1'].calfLanesOpened` = 57, so L = 57
- `profiles['E#1'].firstPageEvents` = 500
- `profiles['E#1'].eventsReadAll` = 7051, which equals `profiles['E#1'].eventsStored` = 7051
- `profiles['E#1'].readPages` = 15

**Primary pane (Matriarch lane).** N = `profiles['E#1'].matriarchEventsByType`: assistant_text 42, system 95, thinking 103, tool_result 366, tool_use 366, user_message 18. c_pane is 10–21.

- `tool_use` elements: 6·366 − 2·57 = 2082 to 6·366 + 7·57 = 2595.
- **After every page, full filter.**
  - Rows: R_full = 18 + 42 + 103 + 95 + 366 + 366 = **990**.
  - Elements = c_pane + 3·(18 + 42 + 103) + (3 to 4)·95 + (7 to 8)·366 + tool_use.
  - Minimum: 10 + 489 + 285 + 2562 + 2082 = **5428**.
  - Maximum: 21 + 489 + 380 + 2928 + 2595 = **6413**.
- **After every page, default filter.**
  - Rows: R_def = 18 + 42 + 366 + 366 + x, with 0 ≤ x ≤ 95, which is **792** to **887**.
  - Elements = c_pane + 3·(18 + 42) + tool_use + (7 to 8)·366 + (0 to 4·95).
  - Minimum: 10 + 180 + 2082 + 2562 + 0 = **4834**.
  - Maximum: 21 + 180 + 2595 + 2928 + 380 = **6104**.
- **At activation, full filter.**
  - Rows ≤ min(500, 990) = **500**.
  - Elements ≤ min(21 + 8·500 + 7·57, 6413) = min(4420, 6413) = **4420**.
- **At activation, default filter.**
  - Rows ≤ min(500, 887) = **500**.
  - Elements ≤ min(21 + 8·500 + 7·57, 6104) = min(4420, 6104) = **4420**.

**Split pane (largest Calf lane).** N = `profiles['E#1'].largestCalfLaneEventsByType`: assistant_text 7, lane_opened 1, system 2, thinking 41, tool_result 140, tool_use 140, user_message 1. c_pane is 10–23.

- `tool_use` elements: 6·140 − 2·57 = 726 to 6·140 + 7·57 = 1239.
- **After every page, full filter.**
  - Rows: R_full = 1 + 7 + 41 + 1 + 2 + 140 + 140 = **332**.
  - Elements = c_pane + 3·(1 + 7 + 41 + 1) + (3 to 4)·2 + (7 to 8)·140 + tool_use.
  - Minimum: 10 + 150 + 6 + 980 + 726 = **1872**.
  - Maximum: 23 + 150 + 8 + 1120 + 1239 = **2540**.
- **After every page, default filter.**
  - Rows: R_def = 1 + 7 + 140 + 140 + x, with 0 ≤ x ≤ 2, which is **288** to **290**.
  - Elements = c_pane + 3·(1 + 7) + tool_use + (7 to 8)·140 + (0 to 4·2).
  - Minimum: 10 + 24 + 726 + 980 + 0 = **1740**.
  - Maximum: 23 + 24 + 1239 + 1120 + 8 = **2414**.
- **At activation, full filter.**
  - Rows ≤ min(500, 332) = **332**.
  - Elements ≤ min(23 + 8·332 + 7·57, 2540) = min(3078, 2540) = **2540**.
- **At activation, default filter.**
  - Rows ≤ min(500, 290) = **290**.
  - Elements ≤ min(23 + 8·290 + 7·57, 2414) = min(2742, 2414) = **2414**.

**Both panes, after every page.**

- Full filter: 990 + 332 = **1322** rows, and 5428 + 1872 = **7300** to 6413 + 2540 = **8953** elements.
- Default filter: **1080** to **1177** rows, and **6574** to **8518** elements.
- At activation, both panes together hold at most 500 rows.

### E#2

The session's inputs:

- `top.largestLaneEvents[2].value` = 990
- `profiles['E#2'].calfLanesOpened` = 16, so L = 16
- `profiles['E#2'].firstPageEvents` = 500
- `profiles['E#2'].eventsReadAll` = 1936, which equals `profiles['E#2'].eventsStored` = 1936
- `profiles['E#2'].readPages` = 4

**Primary pane (Matriarch lane).** N = `profiles['E#2'].matriarchEventsByType`: assistant_text 72, system 77, thinking 152, tool_result 340, tool_use 340, user_message 9. c_pane is 10–21.

- `tool_use` elements: 6·340 − 2·16 = 2008 to 6·340 + 7·16 = 2152.
- **After every page, full filter.**
  - Rows: R_full = 9 + 72 + 152 + 77 + 340 + 340 = **990**.
  - Elements = c_pane + 3·(9 + 72 + 152) + (3 to 4)·77 + (7 to 8)·340 + tool_use.
  - Minimum: 10 + 699 + 231 + 2380 + 2008 = **5328**.
  - Maximum: 21 + 699 + 308 + 2720 + 2152 = **5900**.
- **After every page, default filter.**
  - Rows: R_def = 9 + 72 + 340 + 340 + x, with 0 ≤ x ≤ 77, which is **761** to **838**.
  - Elements = c_pane + 3·(9 + 72) + tool_use + (7 to 8)·340 + (0 to 4·77).
  - Minimum: 10 + 243 + 2008 + 2380 + 0 = **4641**.
  - Maximum: 21 + 243 + 2152 + 2720 + 308 = **5444**.
- **At activation, full filter.**
  - Rows ≤ min(500, 990) = **500**.
  - Elements ≤ min(21 + 8·500 + 7·16, 5900) = min(4133, 5900) = **4133**.
- **At activation, default filter.**
  - Rows ≤ min(500, 838) = **500**.
  - Elements ≤ min(21 + 8·500 + 7·16, 5444) = min(4133, 5444) = **4133**.

**Split pane (largest Calf lane).** N = `profiles['E#2'].largestCalfLaneEventsByType`: assistant_text 2, lane_opened 1, system 1, thinking 34, tool_result 71, tool_use 71, user_message 1. c_pane is 10–23.

- `tool_use` elements: 6·71 − 2·16 = 394 to 6·71 + 7·16 = 538.
- **After every page, full filter.**
  - Rows: R_full = 1 + 2 + 34 + 1 + 1 + 71 + 71 = **181**.
  - Elements = c_pane + 3·(1 + 2 + 34 + 1) + (3 to 4)·1 + (7 to 8)·71 + tool_use.
  - Minimum: 10 + 114 + 3 + 497 + 394 = **1018**.
  - Maximum: 23 + 114 + 4 + 568 + 538 = **1247**.
- **After every page, default filter.**
  - Rows: R_def = 1 + 2 + 71 + 71 + x, with 0 ≤ x ≤ 1, which is **145** to **146**.
  - Elements = c_pane + 3·(1 + 2) + tool_use + (7 to 8)·71 + (0 to 4·1).
  - Minimum: 10 + 9 + 394 + 497 + 0 = **910**.
  - Maximum: 23 + 9 + 538 + 568 + 4 = **1142**.
- **At activation, full filter.**
  - Rows ≤ min(500, 181) = **181**.
  - Elements ≤ min(23 + 8·181 + 7·16, 1247) = min(1583, 1247) = **1247**.
- **At activation, default filter.**
  - Rows ≤ min(500, 146) = **146**.
  - Elements ≤ min(23 + 8·146 + 7·16, 1142) = min(1303, 1142) = **1142**.

**Both panes, after every page.**

- Full filter: 990 + 181 = **1171** rows, and 5328 + 1018 = **6346** to 5900 + 1247 = **7147** elements.
- Default filter: **906** to **984** rows, and **5551** to **6586** elements.
- At activation, both panes together hold at most 500 rows.

### What the estimates say

- **At activation, the page size limits the load.** A pane holds at most 500 rows and at most 4420 elements in these three sessions. The Pod-wide page also limits the two panes together to 500 rows.
- **After every page, the panes hold far more.** A#1's two panes hold 1986 rows and up to 12938 elements under the full filter, with no windowing.
- **A live push costs time in proportion to those rows** (cost model, section 3). It re-runs the pane's filter and lookups over every loaded event of the lane, and it re-renders every shown row.
- **What this means for the screen cannot be measured here.** jsdom has no layout, so how these counts turn into frame time needs a measurement in a real window.

## Proposed backlog rows

Each row below uses the `.sir/backlog.md` line form, dated `2026-12-21`.

- Each row's `Check:` command was run from the repository root at commit `8e2155c`, and its output is quoted beside it.
- Each row covers one item of `What breaks`, in order.
- None of them duplicates or extends an open backlog row.

```text
2026-12-21 20261221-2358-real-session-load Window or virtualize the transcript pane's event list, which today renders every loaded event of its lane and, for the largest replayed session, puts 1986 rows and up to 12938 elements in the two panes once every page is loaded (docs/real-session-load/findings.md, Renderer load). Check: `grep -rnE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso' src/renderer/src/transcript | wc -l` prints `0` at `8e2155c` (control: `echo react-window | grep -cE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso'` prints `1`).
```

```text
2026-12-21 20261221-2358-real-session-load Decide whether activating a Pod should open on its newest events, since `setActivePod`'s one page is read from `afterSeq` 0 in `ORDER BY seq ASC` order and so leaves the newest events of a 15-page session 14 Load-more presses away (docs/real-session-load/findings.md, What breaks item 2). Check: `grep -c 'ORDER BY seq ASC LIMIT' src/main/store/sqlite-event-store.ts` prints `1` and `grep -n 'const afterSeq = backfill?.cursorSeq ?? 0;' src/renderer/src/state/store.ts` prints `1106:        const afterSeq = backfill?.cursorSeq ?? 0;` at `8e2155c`.
```

```text
2026-12-21 20261221-2358-real-session-load Give `Workspace`'s `jumpToLane` callback (`src/renderer/src/App.tsx`) a stable identity so that `memo` on `TranscriptEventItem` can skip unchanged rows, instead of every row of both panes re-rendering on each live push, of which the replay measured close to one per event (docs/real-session-load/findings.md, What breaks item 3). Check: `grep -c useCallback src/renderer/src/App.tsx` prints `0` at `8e2155c` (control: `grep -c useCallback src/renderer/src/transcript/TranscriptPane.tsx` prints `3`).
```

```text
2026-12-21 20261221-2358-real-session-load Stop `latestClearSeqOf` (`src/renderer/src/state/workspace-provider.tsx`) from calling `conversationBoundaryOf` on every loaded event of the active Pod on every store commit and every elapsed-clock tick, for example by tracking the latest `/clear` boundary as events are merged (docs/real-session-load/findings.md, What breaks item 4). Check: `grep -n 'for (const event of transcript.events)' src/renderer/src/state/workspace-provider.tsx` prints `339:    for (const event of transcript.events) {` at `8e2155c`.
```

```text
2026-12-21 20261221-2358-real-session-load Memoize the per-row payload work in `TranscriptEventItem` (`toolResultCharCount`'s `JSON.stringify` of non-string `tool_result` content, `bashExitCode`, and `preview` of inline payloads), which reruns on every row render (docs/real-session-load/findings.md, What breaks item 5). Check: `grep -c useMemo src/renderer/src/transcript/TranscriptEventItem.tsx` prints `0` at `8e2155c` (control: `grep -c useMemo src/renderer/src/transcript/TranscriptPane.tsx` prints `5`).
```

```text
2026-12-21 20261221-2358-real-session-load Give the SDK's `tool_use_summary` message a route in `LaneRouter.route` (`src/main/lane/lane-router.ts`), where it now falls to `default` and is stored as a Matriarch `malformed` event that the default transcript filter shows, although no option declared in the installed SDK's `sdk.d.ts` gates it (docs/real-session-load/findings.md, What breaks item 6). Check: `grep -c "case 'tool_use_summary'" src/main/lane/lane-router.ts` prints `0` at `8e2155c` (control: `grep -c "case 'tool_progress'" src/main/lane/lane-router.ts` prints `1`).
```

```text
2026-12-21 20261221-2358-real-session-load Before any Pod sets the SDK's `includePartialMessages` option, give `stream_event` a route in `LaneRouter.route`, which today has no case for it and would store every partial-message event as `malformed` (docs/real-session-load/findings.md, What breaks item 7). Check: `grep -rnE "includePartialMessages|case 'stream_event'" src | wc -l` prints `0` at `8e2155c` (control: `grep -rnE "forwardSubagentText|case 'rate_limit_event'" src | wc -l` prints `5`).
```

```text
2026-12-21 20261221-2358-real-session-load Before any Pod sets the SDK's `promptSuggestions` option, give `prompt_suggestion` a route in `LaneRouter.route`, which today has no case for it and would store each suggestion as `malformed` (docs/real-session-load/findings.md, What breaks item 8). Check: `grep -rnE "promptSuggestions|case 'prompt_suggestion'" src | wc -l` prints `0` at `8e2155c` (control: `grep -rnE "forwardSubagentText|case 'rate_limit_event'" src | wc -l` prints `5`).
```
