<!-- frozen: 20261222-1800-newest-events-first, Gate 2 -->

# Contract C2: the transcript pane's Load earlier affordance

Defined by T2 (frontend, `src/renderer/src/transcript/TranscriptPane.tsx`).
`TranscriptPaneProps` is unchanged: `hasMore: boolean` and `onLoadMore(): void`
keep their names, types and wiring (`App.tsx` passes
`session.backfill.hasMore` and `actions.loadMoreEvents(podId)`, and no task
edits `App.tsx`). This contract fixes behaviour only. It declares no new
operation.

## Placement and naming

- The control is a `<button type="button">` rendered inside the pane's scroll
  container, BEFORE the event list (or before the empty-state paragraph when
  the lane has no rendered events), and therefore above the oldest loaded
  event.
- Its accessible name and visible text are exactly `Load earlier events`.
- Its test id stays `TEST_IDS.transcriptLoadMore` (`'transcript-load-more'`,
  declared in `src/renderer/src/contracts/renderer-view.ts`). No test id is
  added, renamed or removed.
- It is rendered when, and only when, `hasMore` is `true`. Activating it calls
  `onLoadMore` once.
- The working indicator and the permission slot keep their places after the
  event list.

## Scroll

Let "pinned" mean the existing at-bottom test: `scrollHeight - scrollTop -
clientHeight <= BOTTOM_EPSILON_PX` as of the last scroll event (initially
pinned).

- **Prepend, not pinned.** When a render of the same lane adds events with a
  `seq` lower than the lowest `seq` previously rendered, and the reader is not
  pinned, the event that was first before the render stays at the same
  vertical position in the viewport: `scrollTop` grows by exactly the height
  the render inserted above that event.
- **Prepend, pinned.** Stick-to-bottom wins: `scrollTop` becomes
  `scrollHeight`, exactly as for an append.
- **Append (live push).** Unchanged: a pinned reader follows the new events
  to the bottom, and a reader who is not pinned keeps the same `scrollTop`.
- **Lane switch.** Unchanged: no prepend adjustment is made when `laneId`
  changes.

## Focus

- While `hasMore` stays `true`, the button is the same element across renders,
  so a reader who pressed it keeps focus on it and can press it again from the
  keyboard to page further back.
- When the button stops rendering (a page came back with `hasMore === false`)
  while it holds focus, focus moves to the pane's scroll container (the
  `role="log"` element, test id `transcript-scroll-primary` or
  `transcript-scroll-split`, already `tabIndex={0}`), without scrolling it, so
  that focus is neither lost to `document.body` nor moved somewhere that
  changes the reader's place.
- When the button stops rendering while focus is anywhere else, focus is not
  moved.
- The scroll adjustment above never moves focus.
