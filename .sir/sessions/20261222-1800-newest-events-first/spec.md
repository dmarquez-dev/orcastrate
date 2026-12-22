# Newest events first

Activating a Pod opens its transcript on the newest events, and "Load earlier events" pages backwards to older ones.

## Context

- The backlog row asked for at Gate 3 D2 of 20261221-2358-real-session-load reads: "`setActivePod` reads its one page from `afterSeq` 0 and the store returns `ORDER BY seq ASC`, so a 15-page session opens 14 Load-more presses from its newest event; read the newest page first and have Load more page backwards". Its source is `docs/real-session-load/findings.md`, What breaks item 2.
- At base `9096a20`:
  - `SqliteEventStore.readEvents` runs `ORDER BY seq ASC LIMIT ?` (`src/main/store/sqlite-event-store.ts:493`).
  - `PodManager.readEvents` (`src/main/pod-manager/pod-manager.ts:1514-1545`) raises the lower bound to the latest `/clear` under `fromLatestClear`, and answers `hasMore` with a one-row probe past the last returned seq.
  - The renderer's `loadMoreEvents` (`src/renderer/src/state/store.ts:1090-1149`) pages forward from `cursorSeq` 0. The button is labelled "Load more events" and is rendered after the events (`src/renderer/src/transcript/TranscriptPane.tsx:316-325`).
- `discussion.md` holds the decisions approved at Gate 1. This spec settles the cursor's form, the scroll and focus behaviour, and how the work is split into tasks.

## Definition of done

1. A Pod's activation `events.read` returns its newest page in ascending `seq` order. Under `fromLatestClear` the page is bounded below by the latest `/clear` boundary.
2. Load earlier pages backwards. Each request carries `beforeSeq` equal to the lowest seq any page has returned.
3. On a page cut from the newest end, `hasMore` is true exactly when older rows exist in range. Paging stops at the `/clear` boundary and loads nothing below it.
4. `ReadEventsRequest` gains `beforeSeq?: Seq` and `fromNewest?: boolean`. Both `hasMore` docblocks state its meaning for each page end.
5. The forward `afterSeq` read stays and answers exactly as before.
6. A malformed `beforeSeq` or `fromNewest` answers `INVALID_ARGUMENT`. An unknown Pod answers `NOT_FOUND`.
7. The store query supports the backward read without a migration.
8. Every request the renderer's backfill issues carries `fromNewest: true` and `fromLatestClear: true`, and none carries `afterSeq`.
9. Three behaviours are preserved. Concurrent `loadMoreEvents` calls coalesce. Only a page that came back proves exhaustion. A call after a failed read re-issues the identical request.
10. A live push that arrives during a read is neither dropped nor duplicated, and it does not move the cursor.
11. The button sits above the events with the label "Load earlier events". It keeps test id `transcriptLoadMore` and is hidden when `hasMore` is false.
12. Prepending older events keeps the reader's place: the event that was first before the render stays at the same position in the viewport.
13. Two live-push behaviours are unchanged. A reader pinned to the bottom follows new events, and a reader scrolled up is not pulled down.
14. Focus behaves as contract C2 states. It stays on the button across pages. It moves to the scroll container when the button disappears while it holds focus. Otherwise it is not moved.
15. Docblocks, comments, tests and CSS that describe forward paging are updated.
16. End to end over the real `PodManager`, three things hold. Activation shows the newest page. Paging covers boundary..newest exactly once. Exhaustion then issues no read.
17. The probe harness's `measureReads` mirrors the new activation read.
18. `docs/real-session-load/findings.md`, `renderer-cost-model.md` and `evidence.json` stay unchanged, as dated records of the commits they name (Gate 2 D1).
19. The repo-wide typecheck and the full suite pass.
20. No added or changed line cites a session id, a task id or a `.sir/` path.
21. Human check H1 is run in `npm --prefix <worktree> run dev` against a Pod with more than 500 stored events since its latest `/clear`. Activating the Pod opens on its newest event, with Load earlier events above the oldest loaded event, and pressing the button keeps the reader's place. The dev run opens the real profile database. This session adds no migration, so nothing in that database is changed.
22. The backlog row "Make activating a Pod open on its newest events …" (20261221-2358-real-session-load) is removed from `.sir/backlog.md` at Gate 3.

## Scope

Main process: the store query, `PodManager.readEvents`, the IPC request validator and the shared contracts, plus the probe harness's activation read. Renderer: the backfill action, its state contract, the merge header and the transcript pane. Tests for each.

### Not in scope

- No schema migration. `src/main/store/schema.ts` is in no task's ownership set.
- Events before the Pod's latest `/clear` stay unloaded, as today.
- `App.tsx`, `src/main/ipc/handlers.ts` and `src/preload/api.ts` pass the request through unchanged, and no task owns them.
- No edit to `docs/real-session-load/findings.md`, `renderer-cost-model.md` or `evidence.json` (Gate 2 D1).

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| What form does the backward cursor take? | `beforeSeq?: Seq` is the exclusive upper bound. `fromNewest?: boolean` cuts the page from the range's highest-seq end. One range rule holds in both directions. | 4 | A lone `beforeSeq` cannot express the first read without a sentinel, because the renderer does not know `latestSeq`. `fromNewest` mirrors `fromLatestClear?: boolean` (`src/shared/contracts/ipc.ts:297`). Exclusive bounds mirror `afterSeq` (`src/main/store/sqlite-event-store.ts:486-488`). |
| Does a page stay ascending? | Yes, in both directions | 1 | discussion.md, Decisions; `mergeEvents` in `src/renderer/src/state/merge.ts` |
| Does the store query take the same keys? | Yes. `ReadEventsQuery` gains `beforeSeq` and `fromNewest`. The `/clear` bound and `hasMore` stay in `PodManager`. | 1 | `src/shared/contracts/event-store.ts:135-143`; `src/main/pod-manager/pod-manager.ts:1514-1545` |
| Is a migration needed? | No. The existing indexes serve the descending read without a temp B-tree. | 1 | The architect ran `EXPLAIN QUERY PLAN` over migration 1's events DDL (`src/main/store/schema.ts:544-562`). The cursor read searched `sqlite_autoindex_events_1 (pod_id=? AND seq>? AND seq<?)` and the lane read searched `idx_events_lane_seq (lane_id=? AND seq<?)`. None of the five plans used `USE TEMP B-TREE`. |
| What does `hasMore` mean on a backward page? | A row exists below the first returned seq, inside the range and under the same lane filter | 1 | The probe precedent at `src/main/pod-manager/pod-manager.ts:1529-1544` |
| Does `fromLatestClear` bound backward pages? | Yes, on every page, because the renderer never sends `afterSeq` | 1 | `src/shared/contracts/ipc.ts:275-284` |
| Is `beforeSeq: 0` accepted? | No: `INVALID_ARGUMENT`. It names an empty range and was the old cursor default. | 4 | `src/renderer/src/state/store.ts:202` |
| What type is `cursorSeq`? | `Seq \| null`, `null` until a page returns an event | 4 | `src/renderer/src/contracts/renderer-state.ts:451-452` |
| Where does focus go? | It stays on the button while the button is rendered. When the button disappears while focused, focus moves to the scroll container (`role="log"`, `tabIndex={0}`) without scrolling it. Otherwise focus is not moved. | 1 | Frontend discipline, Accessibility floor; `TranscriptPane.tsx:247-256`; the heading-focus precedent at `:168-177` |
| Does a prepend while pinned to the bottom keep the reader's place or stick? | Stick-to-bottom wins | 4 | `TranscriptPane.tsx:160-166` |
| Does `TranscriptView`'s index-stability promise survive? | No. It is dropped from the docblock. Rows are keyed by seq, so nothing relies on index position. | 1 | `renderer-state.ts:414,424`; `TranscriptPane.tsx:277` |
| Can the toolchain build and test concurrently? | Yes. `typecheck` is `tsc --noEmit`, and vitest writes only its cache. | 1 | `package.json` scripts; `.sir/lessons.md`, the 20261103-2240 node_modules lesson |
| How are the tasks ordered? | T1, then T2, then T3, one at a time. T2 runs after T1 so that its `typecheck:web` criterion compiles a finished `src/shared` (Gate 2 D4). T3 runs last because its end-to-end test imports T1's main code and its repo-wide gates read every file. | 1 | `tsconfig.web.json` includes `src/shared`; T3 C15, C23, C24 |
| Do the project's verification commands run in the worktree? | Yes, both | 1 | `state.json` `verification` |

## Contracts

- [`contracts/read-events-backward.ts`](contracts/read-events-backward.ts) (C1): the `beforeSeq` and `fromNewest` keys, the range and page rules, `hasMore`, errors, and the renderer's paging protocol. Defined by T1, consumed by T3.
- [`contracts/transcript-load-earlier.md`](contracts/transcript-load-earlier.md) (C2): the button's placement and name, the scroll rules for prepend and append, and focus. Defined by T2.

## Open questions

None.
