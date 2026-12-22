# Newest events first

Activating a Pod opens its transcript on the newest events, and Load more pages backwards to
older ones. This is backlog row 37 of `.sir/backlog.md`, decided at Gate 3 D2 of
20261221-2358-real-session-load.

## Context

- PR mode, `gh` ready. Preflight found no `CLAUDE.md` or auto-memory line that overrides the closeout.
- The backlog row (`.sir/backlog.md` line 37) says: "`setActivePod` reads its one page from
  `afterSeq` 0 and the store returns `ORDER BY seq ASC`, so a 15-page session opens 14 Load-more
  presses from its newest event; read the newest page first and have Load more page backwards".
  The source is `docs/real-session-load/findings.md`, What breaks item 2.
- Today's code, read at `9096a20`:
  - `src/main/store/sqlite-event-store.ts:477-498` `readEvents` filters by `pod_id`, optional
    `lane_id` and `seq > afterSeq`, then runs `ORDER BY seq ASC LIMIT ?` (`:493`).
  - `src/main/pod-manager/pod-manager.ts:1507-1544` handles the events read. `fromLatestClear: true`
    with `afterSeq` absent or `0` reads as though `afterSeq` were `latestClearSeq(podId) - 1`.
    `hasMore` comes from a probe read past the last returned `seq` (`:1529-1544`). The comment at
    `:1529-1533` explains why the row set alone cannot answer it.
  - `src/shared/contracts/ipc.ts:271-303` defines `ReadEventsRequest` (`afterSeq`, the
    `fromLatestClear` docblock at `:275-297`) and the page's `hasMore` (`:303`).
    `src/main/ipc/validate.ts` validates the request.
  - `src/renderer/src/state/store.ts:1084-1149` `loadMoreEvents` says it "Pages FORWARD by
    `afterSeq`" (`:1085`). It reads `afterSeq = backfill?.cursorSeq ?? 0` (`:1106`), coalesces
    concurrent calls through `inflightBackfill`, and treats only a `'ready'` page with
    `!hasMore` as exhausted (`:1098-1104`). `backfill.cursorSeq` starts at `0` (`:202`). The
    comment at `:470` covers an event that arrives mid-backfill, which must be neither
    duplicated nor dropped.
  - `src/renderer/src/transcript/TranscriptPane.tsx:316-325` renders the "Load more events"
    button (`TEST_IDS.transcriptLoadMore`) after the events and the working indicator. The pane
    sticks to the bottom on new content when the reader was pinned there (`:157-165`), and
    `TranscriptPane.test.tsx:179-207` tests that with `stubScrollGeometry` from
    `transcript/test-fixtures.ts:319-336`, because jsdom performs no layout.
  - Other files that name `fromLatestClear`: `src/renderer/src/state/store.test.ts`,
    `src/renderer/src/contracts/renderer-state.ts` and
    `src/renderer/src/__tests__/clear-cut.e2e.test.tsx`. Other files that name `Load more` or
    `loadMoreEvents`: `App.tsx`, `shell/WorkspaceAlerts.tsx`, `state/workspace-provider.test.tsx`
    and `contracts/renderer-state.ts`.
  - `grep -n -E 'Load more|afterSeq|backfill|oldest'` over the design spec
    (`docs/superpowers/specs/2026-08-18-orcastrate-design.md`) printed nothing. Its control,
    `grep -c -E 'transcript|Transcript'`, printed `17`, so the spec does not describe
    backfill paging.
- Lessons this work should heed: line 30 and line 31 of `.sir/lessons.md` (run tests in the
  worktree with `npm --prefix <worktree> test`), line 45 (a dev-run human check opens the real
  profile database), lines 53 and 57 (an injected defect must land on what the named test
  asserts), line 36 and line 80 (`deletedPods` tombstones refuse writes for a deleted Pod in
  `store.ts`), and line 56 (the CSS-module Proxy makes class-absence checks vacuous without a
  control).

## Decisions

- Gate 1 approved the Standard track and branch `feat/newest-events-first`.
- When the Pod is activated, the first read returns the newest page: the highest-`seq` events,
  still bounded below by the latest `/clear` boundary when `fromLatestClear` applies.
- Load more pages backwards from the oldest loaded `seq`. `hasMore` means that older rows exist
  (back to the clear boundary).
- A page still arrives in ascending `seq` order, so the renderer's merge keeps its ordering.
- The contract gains a backward cursor on `ReadEventsRequest`, `beforeSeq` or an equivalent form
  the spec phase settles. The forward `afterSeq` read stays in the contract, and the renderer's
  backfill stops using it.
- Backward paging stops at the Pod's latest `/clear` boundary, as today. Events from before the
  latest `/clear` stay unloaded.
- The Load more button moves above the events. It keeps test id `transcriptLoadMore`, and its
  label becomes "Load earlier events".
- Prepending older events keeps the reader's place on screen. Stick-to-bottom on live pushes is
  unchanged.
- Coalescing of concurrent `loadMoreEvents` calls stays. So does the rule that only a page that
  came back proves exhaustion. A live push that arrives during a read is neither dropped nor
  duplicated.
- Docblocks and tests that describe forward paging are updated to match.
- One human check is expected: open a Pod with more than one page in
  `npm --prefix <worktree> run dev`. It should open at the newest event, show Load earlier
  events above the oldest loaded event, and keep the reader's place when that button is
  pressed. The check opens the real profile database.
- Implementers and reviewers dispatch on opus, and sir-git on haiku.
