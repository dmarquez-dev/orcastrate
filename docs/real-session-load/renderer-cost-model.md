# Renderer cost model: the transcript pane

What Orcastrate's transcript pane puts in the DOM per event, how many events one pane renders, and what one live push costs, read from the code at commit `92435e9`. Every `file:line` is a path under `src/` at that commit. Nothing here was measured from session data: the per-event figures are meant to be multiplied by the per-type counts of an evidence profile (`matriarchEventsByType`, `largestCalfLaneEventsByType` in `docs/real-session-load/evidence.json`).

## Units

- **element**: one HTML element node in the DOM. Text nodes and attributes are not counted. `Labelled` (`renderer/src/transcript/TranscriptEventItem.tsx:38-45`) returns a React fragment, which adds no element of its own: it contributes its one `<span>` and its children.
- **row**: one `<li>` in the pane's `<ol>`, which is one rendered event (`TranscriptEventItem.tsx:320-338`).
- Every per-event figure below includes that row's `<li>`.
- `k` (dispatch cards only): the number of lanes `collectDispatchedLanes` returns for the dispatch, which is the dispatched lane plus every lane descended from it in the Pod's lane registry (`renderer/src/transcript/lane-index.ts:45-66`).

## 1. Per event type

The 12 members of `EventType` are at `shared/contracts/events.ts:247-259`. `sed -n 247,259p src/shared/contracts/events.ts | grep -c "^  | '"` prints 12.

The filter's sets are `CONVERSATION` (`renderer/src/transcript/transcript-filter.ts:50-55`), `DIAGNOSTIC` (`:57`) and `PLUMBING` (`:59-66`). `DEFAULT_TRANSCRIPT_FILTER` is `'conversation'` (`:213`). In that mode, `filterTranscriptEvents` (`:539-545`) keeps every event for which `isHiddenInConversation` (`:520-526`) returns false. That function hides an event only when its type is in `HIDDEN_IN_CONVERSATION`, which is built from `PLUMBING` (`:235`), and the event matches none of the four payload exemptions:

- `isStartupReconciliationNotice` (`:291-300`);
- `conversationBoundaryOf` (`:375-385`);
- `informationalBannerOf` (`:468-485`);
- `isDeliberateStopNotice` (`:331-334`).

The other mode is `'everything'`, in which `filterTranscriptEvents` returns `events.slice()` (`:543`) and hides nothing.

In the table, "collapsed" is the state of a row at first render, before the reader expands anything.

| type | default filter | full filter | renders as | elements | text rendered |
|---|---|---|---|---|---|
| `user_message` | shown: `CONVERSATION` (`transcript-filter.ts:51`) | shown | `EventBody` case `'user_message'` (`TranscriptEventItem.tsx:91-96`) | 3 (`li`, `span`, `p`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:91-96`). Cannot be expanded. | full `payload.text` |
| `assistant_text` | shown: `CONVERSATION` (`transcript-filter.ts:52`) | shown | `EventBody` case `'assistant_text'` (`TranscriptEventItem.tsx:98-103`) | 3 (`li`, `span`, `p`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:98-103`). Cannot be expanded. | full `payload.text` |
| `thinking` | hidden: `PLUMBING` (`transcript-filter.ts:60`), no exemption | shown | `EventBody` case `'thinking'` (`TranscriptEventItem.tsx:105-110`) | 3 (`li`, `span`, `p`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:105-110`). Cannot be expanded. | full `payload.text` |
| `tool_use` | shown: `CONVERSATION` (`transcript-filter.ts:53`) | shown | Two forms, chosen by `dispatchedLaneIdOf` (`DispatchCard.tsx:23-27`) at `TranscriptEventItem.tsx:317`, `:333-337`. A plain call renders through `EventBody` case `'tool_use'` (`TranscriptEventItem.tsx:115-125`) and then `ToolDisclosure` (`ToolDisclosure.tsx:68-122`). A dispatch, meaning a payload with `dispatchedLaneId` set, renders as `DispatchCard` (`DispatchCard.tsx:44-84`). | **Plain call: 6 collapsed, 7 expanded.** The 6 are `li`, `span`, `div.toolRow`, `button`, `span` summary and `span` chevron (`TranscriptEventItem.tsx:320-338`, `:38-45`, `:115-125`; `ToolDisclosure.tsx:87-107`). `attached` is not set, so there is no glyph `span` (`ToolDisclosure.tsx:88-92`). Expanding adds one `pre` (`ToolDisclosure.tsx:108-119`). **Dispatch: 4 when `k` = 0, and 4 + 6k to 4 + 7k when `k` ≥ 1.** The 4 are `li`, `div`, `p` count, and then either `p` "no rows" or `ul` (`DispatchCard.tsx:52-58`). Each lane adds `li`, `button`, `span` type, `span` status, `span` dot and `span` sr-only, plus a description `span` when `lane.description` is not null (`DispatchCard.tsx:60-78`). `k` is 0 in `'inline'` routing mode (`TranscriptPane.tsx:125`), and also in `'lanes'` mode whenever the dispatched lane is not yet in the lane registry, because `collectDispatchedLanes` returns `[]` when `index.get` misses (`lane-index.ts:46-47`). The card cannot be expanded. | **Plain call:** the summary is truncated. `summarizeToolCall` (`tool-summary.ts:129-136`) gives the tool name plus a bracket value cut by `elide` (`tool-summary.ts:77-82`) to `TOOL_SUMMARY_MAX_CHARS` = 120 code points (`tool-summary.ts:37`). The input is deferred until expanded: `renderBody` runs only while the row is expanded (`ToolDisclosure.tsx:108-119`), and it then shows the full `preview(payload.input)`, which is `JSON.stringify(…, null, 2)` (`TranscriptEventItem.tsx:28-36`, `:122`). **Dispatch:** no input text. Each lane shows its `subagentType` and its full `description`. |
| `tool_result` | shown: `CONVERSATION` (`transcript-filter.ts:54`) | shown | `EventBody` case `'tool_result'` (`TranscriptEventItem.tsx:132-166`) and then `ToolDisclosure` with `attached` set (`ToolDisclosure.tsx:68-122`). Each result is **its own row**: it is not drawn inside its `tool_use`'s disclosure (`TranscriptEventItem.tsx:127-131`). | **7 collapsed, 8 expanded.** The 7 are `li`, `span`, `div.toolRow`, `span` glyph `└`, `button`, `span` summary and `span` chevron (`TranscriptEventItem.tsx:320-338`, `:38-45`, `:153-165`; `ToolDisclosure.tsx:87-107`). Expanding adds one `pre` (`ToolDisclosure.tsx:108-119`). A result that is an error starts expanded, at 8 (`expandedInitially={failed}`, `TranscriptEventItem.tsx:146`, `:157`). A result counts as an error when `isError` is set and `bashExitCode` (`bash-exit.ts:49-60`) returns null, which includes a result whose `tool_use` is not loaded. So the range is 7–8, and it depends on `isError` and on the call's name and the result's text. | **Collapsed:** only the size label, `N chars` (`toolResultSizeLabel`, `tool-summary.ts:205-207`). The size comes from `toolResultCharCount` (`tool-summary.ts:185-199`), which runs `JSON.stringify` over content that is not a string on every render of the row (`TranscriptEventItem.tsx:133`). The body is deferred until expanded. **Expanded:** the full `preview(payload.content)` (`TranscriptEventItem.tsx:162`). An error result puts its full content in the DOM at first render. |
| `lane_opened` | hidden: `PLUMBING` (`transcript-filter.ts:62`), no exemption | shown | `EventBody` case `'lane_opened'` (`TranscriptEventItem.tsx:168-176`) | 3 (`li`, `span`, `p`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:168-176`). Cannot be expanded. | full `subagentType` and `description` |
| `lane_closed` | hidden: `PLUMBING` (`transcript-filter.ts:63`). **Exception:** a payload with `status === 'stopped'` is shown (`isDeliberateStopNotice`, `transcript-filter.ts:331-334`, checked at `:525`). | shown | `EventBody` case `'lane_closed'` (`TranscriptEventItem.tsx:178-188`) | 5 (`li`, `span`, `p`, `span.status`, `span.dot`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:178-188`). Cannot be expanded. | the status label only (`LANE_STATUS_LABEL`) |
| `permission_request` | hidden: `PLUMBING` (`transcript-filter.ts:64`), no exemption | shown | `EventBody` case `'permission_request'` (`TranscriptEventItem.tsx:190-196`) | 4 (`li`, `span`, `p`, `pre`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:190-196`). Cannot be expanded. | the full tool name and the full `preview(payload.input)`, shown inline rather than deferred (`TranscriptEventItem.tsx:194`) |
| `permission_decision` | hidden: `PLUMBING` (`transcript-filter.ts:65`), no exemption | shown | `EventBody` case `'permission_decision'` (`TranscriptEventItem.tsx:198-206`) | 3 (`li`, `span`, `p`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:198-206`). Cannot be expanded. | the decision and the full `reason` |
| `system` | hidden: `PLUMBING` (`transcript-filter.ts:61`). **Three exceptions are shown:** the startup-reconciliation notice (`isStartupReconciliationNotice`, `:291-300`, checked at `:522`), a conversation boundary (`conversationBoundaryOf`, `:375-385`, checked at `:523`) and an informational banner (`informationalBannerOf`, `:468-485`, checked at `:524`). | shown | `EventBody` case `'system'` (`TranscriptEventItem.tsx:208-254`), in one of three forms: a banner (`:219-243`), `ConversationDivider` (`:68-75`, `:248`), or a generic row (`:249-253`) | **3–4, depending on the payload.** A banner is 3 (`li`, `span`, `p`), or 4 with the stopped-note `p` when `prevent_continuation` is true (`TranscriptEventItem.tsx:229-241`). A divider is 4 (`li`, `div`, `p`, `hr`; `:68-75`), with no `Labelled`. A generic row is 3 (`li`, `span`, `pre`; `:249-253`); the startup-reconciliation notice renders this way, because neither `informationalBannerOf` nor `conversationBoundaryOf` accepts it. All three forms also count `TranscriptEventItem.tsx:320-338` and `:38-45`. Cannot be expanded. | **Banner:** full `content`. **Divider:** fixed copy (`DIVIDER_COPY`, `:54-57`). **Generic:** the full `preview(payload.data)`, shown inline (`:251`). |
| `error` | shown: `DIAGNOSTIC` (`transcript-filter.ts:57`) | shown | `EventBody` case `'error'` (`TranscriptEventItem.tsx:256-270`) | **3–4.** The 3 are `li`, `span` and `p`. A second `p` is added when `exitCode` is neither undefined nor null (`TranscriptEventItem.tsx:320-338`, `:38-45`, `:261-269`). Cannot be expanded. | full `message` and the exit code |
| `malformed` | shown: `DIAGNOSTIC` (`transcript-filter.ts:57`) | shown | `EventBody` case `'malformed'` (`TranscriptEventItem.tsx:272-284`) | 4 (`li`, `span`, `pre`, `p`; `TranscriptEventItem.tsx:320-338`, `:38-45`, `:277-283`). Cannot be expanded. | full `rawLine` and full `parseError` |

Per-type element bounds at first render, for use in section 2:

| type | `e_min` | `e_max` |
|---|---|---|
| `user_message`, `assistant_text`, `thinking`, `lane_opened`, `permission_decision` | 3 | 3 |
| `tool_use` (plain call) | 6 | 6 (7 once the reader expands it) |
| `tool_use` (dispatch) | 4 | 4 + 7k |
| `tool_result` | 7 | 8 |
| `lane_closed` | 5 | 5 |
| `permission_request`, `malformed` | 4 | 4 |
| `system`, `error` | 3 | 4 |

## 2. Pane formula

**Which lane a pane shows.** `Workspace` (`renderer/src/App.tsx:58`) mounts at most two `TranscriptPane`s (`renderer/src/transcript/TranscriptPane.tsx:52-336`):

- the **primary pane** (`App.tsx:245-260`), fed `session.primaryLaneId` (`App.tsx:88`). `assertPanePolicy` (`renderer/src/state/store.ts:1446`) requires this to be the Matriarch's lane on every runtime write.
- the **split pane** (`App.tsx:265-284`), fed `followerLaneIds[0]` (`App.tsx:89`). It is mounted only while a follower lane is shown, and `MAX_FOLLOWER_PANES` is 1 (`renderer/src/contracts/renderer-state.ts:92`).

Each pane's `view` is one lane's events, from `useTranscript` (`renderer/src/state/workspace-provider.tsx:460-474`). Lanes are bucketed by `event.laneId` in `applyEvents` (`store.ts:478-518`). The shipped routing mode is `'lanes'` (`main/pod-manager/routing-mode.ts:20`), so a Calf's events fill its own lane. In `'inline'` mode every event carries the Matriarch's lane id and the primary pane holds all of them.

The most a Pod puts on screen is therefore the Matriarch's lane in the primary pane plus one Calf lane in the split pane. For the evidence profiles, the largest Calf lane is the worst case.

**What one pane renders.** `TranscriptPane` filters `view.events` with `filterTranscriptEvents` (`TranscriptPane.tsx:94-97`). It then renders one `TranscriptEventItem` (`TranscriptEventItem.tsx:311-342`) per filtered event, in `events.map` (`TranscriptPane.tsx:274-288`), with no slice or window (section 4).

A `tool_result` is a row of its own, so it counts once under its own type. Two lookups feed the rows:

- the tool name for each result comes from `toolNamesById` (`TranscriptPane.tsx:146-152`);
- the lanes for each dispatch card come from `dispatchLanesBySeq` (`TranscriptPane.tsx:123-134`), through `buildLaneIndex` (`lane-index.ts:19-23`), `collectDispatchedLanes` (`lane-index.ts:45-66`) and `dispatchedLaneIdOf` (`DispatchCard.tsx:23-27`).

The pane header's toggle is `TranscriptFilterToggle` (`TranscriptFilterToggle.tsx:74-106`), and its count comes from `hiddenEventCount` (`transcript-filter.ts:548-553`, called at `TranscriptPane.tsx:104-107`).

The pane also calls `systemEventNoun` (`TranscriptFilterToggle.tsx:39-41`) and `systemEventPronoun` (`TranscriptFilterToggle.tsx:52-54`), at `TranscriptPane.tsx:271`. Each returns a string, used only in the empty-state copy inside the `p` at `TranscriptPane.tsx:259-272`, which `c_pane` already counts in place of the `ol`, so they add no element and no row.

Let `N[t]` be a lane's per-type count. Use `N = matriarchEventsByType` for the primary pane and `N = largestCalfLaneEventsByType` for the split pane.

**Rows, full filter:** `R_full(N) = Σ_t N[t]` over all 12 types.

**Rows, default filter:** `R_def(N) = N[user_message] + N[assistant_text] + N[tool_use] + N[tool_result] + N[error] + N[malformed] + x`, where `0 ≤ x ≤ N[system] + N[lane_closed]`. Here `x` is the number of `system` events that match one of the three `system` exemptions, plus the number of `lane_closed` events with status `stopped`. A per-type profile does not split those, so `x` is a bound and not a figure.

**Elements:** `E(N) = c_pane + Σ_t r[t] · e[t]`, where:

- `r[t]` is the type's row count under the filter in use. Under the default filter, `r[t]` is `N[t]` for the six shown types, the exempt subset `x` for `system` and `lane_closed`, and 0 for the rest.
- `e[t]` lies between `e_min[t]` and `e_max[t]` from section 1.
- For `tool_use`, split `N[tool_use]` into `D` dispatches and `N[tool_use] − D` plain calls. Dispatches then contribute `Σ_i (4 + 6k_i … 4 + 7k_i)`. In a lane tree with no nested Calfs, `k_i` = 1 and a dispatch is 10–11 elements once its lane is in the registry, and `k_i` = 0 (4 elements) before that. A per-type profile gives no `D`. Each dispatch names exactly one lane (`dispatchedLaneId` is singular, `shared/contracts/events.ts:292`), so if no two dispatches name the same lane, `D ≤ calfLanesOpened`.
- `c_pane` is the pane's fixed chrome, counted from `TranscriptPane.tsx:186-334` and `TranscriptFilterToggle.tsx:82-105`, without permission cards. It is always 10 elements: `section`, `header`, the header-row `div`, `h2`, the actions `div`, the toggle `button`, its `span`, the scroll `div`, `ol` (or the empty-state `p`), and the permission-slot `div`. Up to 13 more appear by state:
  - the pinned tag `span` (split only);
  - the count `span` when `hiddenCount > 0`;
  - the Unpin `button` (split only);
  - the subtitle `p`;
  - the loading `p`;
  - the error `p`;
  - the working indicator, 6 elements (`:301-308`);
  - the Load-more `button`.

  So `c_pane` is 10–21 for the primary pane and 10–23 for the split pane.

**On screen for a Pod:** `E(matriarchEventsByType) + E(largestCalfLaneEventsByType)` while that Calf is in the split pane, or `E(matriarchEventsByType)` alone with no split.

**At activation and after every page.** Activation reads one page of at most `DEFAULT_BACKFILL_PAGE_SIZE` = 500 events (`store.ts:74`): `setActivePod` (`store.ts:842-855`) calls `loadMoreEvents` (`store.ts:1090-1141`) once, at `store.ts:854`. That page is Pod-wide, across every lane (`api.events.read({ podId, afterSeq, limit, fromLatestClear: true })`, `store.ts:1118`).

At activation, a pane therefore holds only its lane's share of the first page. Its rows are at most `min(firstPageEvents, R(N))`, and the per-type split of that page is not in the profile.

Each further page loads only when the reader presses Load more (`TranscriptPane.tsx:316-325`, wired at `App.tsx:252-254`). "After every page is loaded" therefore means `R(N)` rows after the reader has pressed it until `hasMore` is false.

**Caveat, `/clear`.** `deriveTranscripts` (`workspace-provider.tsx:355-373`) cuts every lane at the latest loaded `/clear` boundary (`latestClearSeqOf`, `:335-345`), and the first page starts there (`fromLatestClear`, `store.ts:1118`). The profile's counts are whole-session counts. So the formula is exact for a session with no `/clear` marker, and an upper bound for a session with one.

## 3. Update cost of one `podEvent` push

The push carries `k` events. The pane's lane already holds `n` events, of which `m` pass the filter. The active Pod holds `N` loaded events across `L` lanes.

1. **Merge (store).** `onPodEvent` (`store.ts:474-476`) calls `applyEvents` (`store.ts:478-518`). That function buckets the push by lane, O(k), and copies the `transcripts` and `laneUnread` records, O(L). For each lane the push touches, it calls `mergeEvents(before, laneEvents)` (`renderer/src/state/merge.ts:41-83`). The merge sorts the incoming events (O(k log k)) and walks both lists into a **new array of n + k events**, so the cost is **O(n) per push to that lane**: it is a copy, not an append. `patchRuntime` (`store.ts:317-332`) runs `assertPanePolicy` and commits (`store.ts:301-305`), which notifies every subscriber.
2. **Derive (provider).** `WorkspaceProvider` re-reads the store through `useSyncExternalStore` (`workspace-provider.tsx:120`). Its context value is a `useMemo` over `[state, nowMs, store]` (`:139-149`), so it calls `deriveSession` (`:223-243`) and then `deriveTranscripts` (`:355-373`).
   - `latestClearSeqOf` (`:335-345`) calls `conversationBoundaryOf` on **every loaded event of every lane of the active Pod**, which is **O(N)** on every store commit. That includes a push for a Pod that is not active, and the backfill-phase writes.
   - When a `/clear` is loaded, every lane's array is also re-filtered (`:362-363`), O(N). This gives every lane a **new `events` array on every derivation**, even when nothing in it changed.
   - The same derivation also runs once every `ELAPSED_TICK_MS` = 1000 ms (`:83`) while any lane of the active Pod is running (`useElapsedClock`, `:167-180`, fed by `hasRunningLane`, `:130-131`).
3. **Re-render the arranger.** `Workspace` (`App.tsx:58`) reads the context (`useWorkspace`, `App.tsx:74`; `workspace-provider.tsx:426-433`), so it re-renders on every new context value. Each render creates a new `jumpToLane` closure (`App.tsx:218-220`) and passes it to both panes as `onJumpToLane` (`App.tsx:251`, `:275`). `grep -c useCallback src/renderer/src/App.tsx` prints 0; the positive control is `grep -c useCallback src/renderer/src/transcript/TranscriptPane.tsx`, which is not 0.
4. **Re-render the pane.** `TranscriptPane` is not wrapped in `memo`: `grep -c "memo(" src/renderer/src/transcript/TranscriptPane.tsx` prints 0, and the same command on `TranscriptEventItem.tsx` prints 1. So the pane re-renders every time `Workspace` does.
   - When `view.events` has a new identity, four memos recompute: `filterTranscriptEvents` (`TranscriptPane.tsx:94-97`, O(n)), `hiddenEventCount` (`:104-107`, a second full O(n) filter pass), `dispatchLanesBySeq` (`:123-134`, O(m) plus `collectDispatchedLanes` per dispatch, which is O(L²) at worst) and `toolNamesById` (`:146-152`, O(n)). The identity is new after a merge into this lane, and after every derivation while a `/clear` is loaded.
   - `events.map` (`:275-287`) then creates **m elements on every pane render** whatever changed.
5. **What `memo` on `TranscriptEventItem` (`TranscriptEventItem.tsx:342`) does and does not save.** React compares each item's props shallowly: `event`, `dispatchLanes`, `resultToolName` and `onJumpToLane`.
   - **It does not save the item renders on a push, a tick or any other store commit.** Those all re-render `Workspace`, so `onJumpToLane` is a new function, the comparison fails for every item, and all `m` items re-run `TranscriptEventItemImpl` and `EventBody`.
   - Those re-renders repeat per-render payload work. Every `tool_result` re-runs `toolResultCharCount` (a `JSON.stringify` of content that is not a string, `TranscriptEventItem.tsx:133`) and `bashExitCode` (`:145`). Every rendered `permission_request` and generic `system` row re-runs `preview` (`:194`, `:251`). Every expanded `ToolDisclosure`, including each error result that starts expanded, re-runs `renderBody()`, which is `preview` (`ToolDisclosure.tsx:117`).
   - **It saves the item renders only when the pane re-renders without `Workspace` re-rendering.** That happens on the pane's own state change, a filter toggle (`TranscriptPane.tsx:78-81`). Even then a dispatch item still re-renders, because `dispatchLanesBySeq` rebuilds its lane arrays.
   - It never affects the DOM writes. React commits only the nodes that changed, so an appended push inserts its `k` new rows' elements and rewrites nothing else.
6. **Scroll.** `useLayoutEffect` (`TranscriptPane.tsx:162-166`), keyed on `[events, laneId]`, runs whenever the filtered array has a new identity. When the reader is at the bottom, it reads `scrollHeight` and writes `scrollTop`. Reading `scrollHeight` needs up-to-date layout of the scroll container, whose content is all `m` rows. Whether a browser's layout cost then grows with `m` is not shown here, because jsdom has no layout.

**Proportional to `n`, `m` or `N` on every push:**

- the merge copy, O(n);
- `latestClearSeqOf`, O(N), plus the `/clear` re-filter, O(N);
- the pane's four memos, O(n), whenever its lane changed or a `/clear` is loaded;
- the `m` element creations;
- the `m` item re-renders, plus the stringify work of their payloads.

Only the DOM insertion is O(k). Both mounted panes pay their own share. A backfill page takes the same path with `k` up to 500 (`store.ts:1128`), and `loadMoreEvents` adds two more commits per page (`store.ts:1110-1113`, `:1130-1139`).

## 4. Virtualization

`src/renderer/src/transcript/` renders every event it is given, with no windowing or virtualization:

```
grep -rnE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso' src/renderer/src/transcript | wc -l
```

prints `0` at `92435e9`. Its positive control:

```
echo react-window | grep -cE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso'
```

prints `1`.

The same conclusion from the code that does the rendering: the files under `src/renderer/src/transcript/` that are not tests hold two `.map` calls that render lists. `grep -rn "events.map\|\.map((" src/renderer/src/transcript --include=*.tsx --exclude=*.test.tsx` lists them:

- `TranscriptPane.tsx:275`, over the whole filtered array, with no slice;
- `DispatchCard.tsx:59`, over one card's lanes.

There is also no CSS render skipping anywhere under `src/renderer/src`. `grep -rnE 'content-visibility|contain-intrinsic|contain:' src/renderer/src` prints nothing. Its positive control, `echo 'content-visibility: auto;' | grep -cE 'content-visibility|contain-intrinsic|contain:'`, prints `1`.
