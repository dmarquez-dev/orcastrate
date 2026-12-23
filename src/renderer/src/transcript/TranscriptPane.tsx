import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import type { Lane, LaneId, NormalizedEvent, Seq, ToolUseId } from '@shared/contracts/events';

import {
  PANE_TEST_IDS,
  TEST_IDS,
  TRANSCRIPT_WORKING_TEST_IDS,
  type TranscriptPaneProps,
} from '../contracts/renderer-view';
import { dispatchedLaneIdOf } from './DispatchCard';
import { buildLaneIndex, collectDispatchedLanes } from './lane-index';
import styles from './Transcript.module.css';
import { TranscriptEventItem } from './TranscriptEventItem';
import {
  TranscriptFilterToggle,
  systemEventNoun,
  systemEventPronoun,
} from './TranscriptFilterToggle';
import {
  DEFAULT_TRANSCRIPT_FILTER,
  filterTranscriptEvents,
  hiddenEventCount,
  type TranscriptFilterMode,
} from './transcript-filter';

/**
 * How close to the bottom still counts as "at the bottom". Sub-pixel scroll
 * positions and fractional device pixels mean an exact equality check reports
 * "not at bottom" for a reader who plainly is.
 */
const BOTTOM_EPSILON_PX = 24;

/**
 * Where a reader is in the transcript: the `seq` of the event row topmost in
 * view, and that row's top minus the scroll container's top (negative when the
 * row is partly scrolled past).
 */
type ScrollAnchor = { seq: Seq; distance: number };

/**
 * The anchor the scroll container shows right now: the first child of the
 * events `<ol>` whose bottom edge is below the container's top edge. The
 * `<ol>`'s children are `events`, one each, in render order, so a row's index
 * among them is its event's index in `events`. Null when no event row is in
 * view, or none is rendered.
 *
 * Found by a BINARY SEARCH over the `<ol>`'s children on their bottom edges,
 * reading the geometry of about log2(n) rows rather than every row above the
 * one in view. That rests on a layout premise: the rows stack in one column in
 * DOM order, so their bottom edges increase in DOM order and "bottom edge below
 * the container's top" is false for a prefix of the children and true for the
 * rest. A layout that breaks that order (rows side by side, reordered by CSS)
 * would make the search return a wrong row.
 */
function readScrollAnchor(
  container: HTMLElement,
  list: HTMLOListElement | null,
  events: readonly NormalizedEvent[],
): ScrollAnchor | null {
  if (list === null) return null;
  const containerTop = container.getBoundingClientRect().top;
  const rows = list.children;
  // Invariant: every row before `low` ends at or above the container's top;
  // `found` is the lowest-indexed row seen so far that ends below it.
  let low = 0;
  let high = rows.length;
  let found: { index: number; rect: DOMRect } | null = null;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const row = rows.item(mid);
    if (row === null) throw new Error(`no transcript row rendered at index ${mid} of the events list`);
    const rect = row.getBoundingClientRect();
    if (rect.bottom > containerTop) {
      found = { index: mid, rect };
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  if (found === null) return null;
  const event = events[found.index];
  if (event === undefined) {
    throw new Error(`transcript row ${found.index} rendered with no event at that index in the rendered events`);
  }
  return { seq: event.seq, distance: found.rect.top - containerTop };
}

/**
 * The row to hold at an anchor's distance: the row for `seq` when it is still
 * rendered, otherwise the nearest rendered row with a higher `seq` (`events` is
 * in ascending `seq` order). Null when every rendered row is lower.
 */
function rowToHold(list: HTMLOListElement, events: readonly NormalizedEvent[], seq: Seq): Element | null {
  const index = events.findIndex((event) => event.seq >= seq);
  if (index === -1) return null;
  const row = list.children.item(index);
  if (row === null) throw new Error(`no transcript row rendered at index ${index} of the rendered events`);
  return row;
}

/**
 * One lane's transcript (spec 5.2).
 *
 * SCROLL BEHAVIOUR is the part that is easy to get wrong and miserable to use:
 * a new event auto-scrolls the pane ONLY IF the reader was already at the
 * bottom. Someone who has scrolled up to read is never yanked back down. The
 * "at bottom" fact lives in a ref, not in state, because it is an input to an
 * effect and not something the render output depends on — storing it in state
 * would re-render the whole pane on every scroll frame.
 *
 * Older events arrive ABOVE the reader (Load earlier events), and the filter
 * toggle adds or removes rows both above and below them. For a reader who is
 * not at the bottom, no commit of the same lane may move what they are reading.
 * The pane records an anchor on every scroll event and after every commit —
 * the event row topmost in view and its distance from the scroll container's
 * top, or null without reading any row while the reader is pinned at the
 * bottom — and after the next commit of the same lane sets `scrollTop` so that row
 * sits at that distance again, whatever the render inserted or removed above
 * or below it. When that row is no longer rendered (the filter hid it), the
 * nearest rendered row with a higher `seq` is held at that distance instead. A
 * reader who IS at the bottom stays there, exactly as for an append —
 * stick-to-bottom wins. A lane switch is never adjusted, and the adjustment
 * never moves focus.
 *
 * The pane renders `permissionSlot` (T7's cards) inside its own scroll
 * container, at the end of the event stream. It renders nothing about the
 * slot's contents.
 *
 * There is NO COMPOSER here, in either pane. There is one composer per Pod,
 * docked below the center region by the shell (spec 5.2) — a split pane with
 * its own composer would imply Calf lanes are addressable, and they are not.
 */
export function TranscriptPane({
  lane,
  view,
  lanes,
  routingMode,
  isSplit,
  onHide,
  hasMore,
  onLoadMore,
  onJumpToLane,
  permissionSlot,
  working = false,
}: TranscriptPaneProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const atBottomRef = useRef(true);

  const laneId = lane === null ? null : lane.id;

  /**
   * THE FILTER MODE IS THIS PANE'S OWN STATE, and it lives here rather than in
   * the state layer for the reason `panel-provider.tsx` gives from the other
   * side: which rows a user has chosen to see is client interaction state, not
   * server data. Two panes show different lanes for different reasons, so a
   * shared mode would make revealing plumbing in one pane change the other.
   */
  const [filterMode, setFilterMode] = useState<TranscriptFilterMode>(DEFAULT_TRANSCRIPT_FILTER);
  const toggleFilter = useCallback(() => {
    setFilterMode((current) => (current === 'conversation' ? 'everything' : 'conversation'));
  }, []);

  /**
   * `view.events` IS NEVER MUTATED, SLICED IN PLACE, OR RE-SORTED. The filter
   * decides what is RENDERED from it and nothing else, and its output is a
   * subsequence — so an expanded pane restores every hidden event at its
   * original position in `seq` order, interleaved, never appended in a block at
   * the end.
   *
   * Nothing here touches `unreadEventCount` or `highWaterSeq`: the badge
   * reports what ARRIVED, not what is currently on screen, or a user would
   * clear a badge by toggling a filter.
   */
  const events = useMemo(
    () => filterTranscriptEvents(view.events, filterMode),
    [view.events, filterMode],
  );

  /**
   * How many events the 'conversation' mode hides in this stream RIGHT NOW —
   * a property of the stream, not of the current mode, so the toggle can name
   * the count it is about to hide while it is showing everything.
   */
  const hiddenCount = useMemo(
    () => hiddenEventCount(view.events, 'conversation'),
    [view.events],
  );

  /**
   * Dispatch lanes, keyed by `seq`.
   *
   * THE LANE REGISTRY IS THE `lanes` PROP, NEVER `view.events`. `view` is one
   * lane's stream and a Calf's `lane_opened` is stamped with the Calf's own
   * laneId, so it never lands here — deriving the index from events yields an
   * empty map in production and silently strips every card's per-agent rows.
   * See the amendment comment on `TranscriptPaneProps.lanes`.
   *
   * In 'inline' routing mode this stays empty on purpose: every event carries
   * the Matriarch's laneId, and the frozen contract says the card's `lanes` is
   * "permanently empty" there. Neither branch is hardcoded — the mode arrives
   * as a prop and both paths run in the same component.
   */
  const dispatchLanesBySeq = useMemo(() => {
    const bySeq = new Map<Seq, Lane[]>();
    if (routingMode === 'inline') return bySeq;

    const index = buildLaneIndex(lanes);
    for (const event of events) {
      const dispatchedLaneId = dispatchedLaneIdOf(event);
      if (dispatchedLaneId === undefined) continue;
      bySeq.set(event.seq, collectDispatchedLanes(index, dispatchedLaneId));
    }
    return bySeq;
  }, [events, lanes, routingMode]);

  /**
   * Tool names, keyed by `toolUseId` — a `tool_result` carries no name of its
   * own, and `bashExitCode` needs one to tell a Bash exit from another tool's
   * error.
   *
   * DERIVED FROM `view.events`, THE UNFILTERED STREAM, NOT FROM `events`. The
   * call and its result are both conversation types today, but the result's
   * label must not depend on which rows the reader has chosen to see. Computed,
   * never stored: nothing here enters React state or the renderer store.
   */
  const toolNamesById = useMemo(() => {
    const byId = new Map<ToolUseId, string>();
    for (const event of view.events) {
      if (event.payload.type === 'tool_use') byId.set(event.payload.toolUseId, event.payload.name);
    }
    return byId;
  }, [view.events]);

  /** The events `<ol>`: one child per entry of `events`, in the same order. */
  const eventsListRef = useRef<HTMLOListElement | null>(null);

  /**
   * Where the reader was as of the last commit or scroll event: the lane the
   * pane showed, and the anchor `readScrollAnchor` found in it — the `seq` of
   * the event row topmost in view and that row's distance from the scroll
   * container's top (null when no event row was in view, or the reader was
   * pinned at the bottom, when no row is read at all). The adjustment below
   * puts the row back at this distance after the commit that follows.
   */
  const lastAnchorRef = useRef<{ laneId: LaneId | null; anchor: ScrollAnchor | null }>({
    laneId,
    anchor: null,
  });

  // Pinned is decided from the scroll position just read, BEFORE the anchor is
  // recorded, so the scroll event that takes a reader off the bottom records a
  // real anchor rather than the null a pinned reader gets.
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (el === null) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_EPSILON_PX;
    atBottomRef.current = atBottom;
    lastAnchorRef.current = {
      laneId,
      anchor: atBottom ? null : readScrollAnchor(el, eventsListRef.current, events),
    };
  }, [events, laneId]);

  // Appended events land at the bottom. Follow them only for a reader who is
  // already there.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el === null) return;
    if (atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [events, laneId]);

  // A reader who is NOT at the bottom keeps their place, on every commit of the
  // same lane: whatever the render inserted or removed above or below the row
  // they were reading (older events, rows a filter toggle revealed or hid, the
  // working indicator, a permission card), that row's top goes back to the
  // distance from the container's top recorded before it. A row the commit no
  // longer renders hands its place to the nearest rendered row with a higher
  // `seq`; with none, nothing moves. Stick-to-bottom wins, and a lane switch is
  // never adjusted.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const list = eventsListRef.current;
    if (el === null || list === null || atBottomRef.current) return;
    const previous = lastAnchorRef.current;
    if (previous.laneId !== laneId || previous.anchor === null) return;
    const row = rowToHold(list, events, previous.anchor.seq);
    if (row === null) return;
    const drift =
      row.getBoundingClientRect().top - el.getBoundingClientRect().top - previous.anchor.distance;
    if (drift !== 0) el.scrollTop += drift;
  });

  // Record the anchor this commit produced, on EVERY commit and after the
  // adjustment above has read the previous one — except that a reader pinned
  // at the bottom gets a null anchor without any row's geometry being read.
  // The adjustment never uses an anchor while the reader is pinned, and the
  // scroll event that unpins them records a real one.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    lastAnchorRef.current = {
      laneId,
      anchor:
        el === null || atBottomRef.current
          ? null
          : readScrollAnchor(el, eventsListRef.current, events),
    };
  });

  /**
   * FOCUS WHEN LOAD EARLIER GOES AWAY. While `hasMore` stays true the button is
   * the same element, so focus simply stays on it. When it stops rendering
   * while it holds focus, the browser would drop focus to `document.body`; the
   * scroll container (the `role="log"` region, already `tabIndex={0}`) takes it
   * instead, without scrolling. When focus is anywhere else, nothing moves.
   *
   * The check runs in the callback ref's detach, which React makes BEFORE it
   * removes the node from the document — the last moment the button can still
   * be seen holding focus. The move itself waits for the layout effect.
   */
  const loadEarlierRef = useRef<HTMLButtonElement | null>(null);
  const loadEarlierHeldFocusRef = useRef(false);
  const attachLoadEarlier = useCallback((node: HTMLButtonElement | null) => {
    const detached = loadEarlierRef.current;
    loadEarlierRef.current = node;
    if (node === null && detached !== null && detached.ownerDocument.activeElement === detached) {
      loadEarlierHeldFocusRef.current = true;
    }
  }, []);
  useLayoutEffect(() => {
    if (!loadEarlierHeldFocusRef.current) return;
    loadEarlierHeldFocusRef.current = false;
    scrollRef.current?.focus({ preventScroll: true });
  });

  // A pane that swaps to a different lane has changed what is on screen, so
  // focus moves — predictably, to the pane's own heading — rather than being
  // left pointing at a control that no longer means what it did. Deliberately
  // NOT done on first mount: nothing changed for the user there.
  const previousLaneIdRef = useRef(laneId);
  useEffect(() => {
    if (previousLaneIdRef.current === laneId) return;
    previousLaneIdRef.current = laneId;
    headingRef.current?.focus();
  }, [laneId]);

  const title =
    lane === null
      ? 'No lane selected'
      : lane.kind === 'matriarch'
        ? 'Matriarch'
        : (lane.subagentType ?? 'Calf');

  return (
    <section
      className={styles.pane}
      data-testid={isSplit ? TEST_IDS.transcriptSplit : TEST_IDS.transcriptPrimary}
      data-routing-mode={routingMode}
      aria-label={isSplit ? `Pinned transcript: ${title}` : `Transcript: ${title}`}
    >
      <header className={styles.paneHeader}>
        <div className={styles.paneHeaderRow}>
          <h2 className={styles.paneTitle} ref={headingRef} tabIndex={-1}>
            {title}
            {isSplit ? <span className={styles.pinnedTag}> (pinned)</span> : null}
          </h2>
          <div className={styles.paneHeaderActions}>
            <TranscriptFilterToggle
              mode={filterMode}
              hiddenCount={hiddenCount}
              pane={isSplit ? 'split' : 'primary'}
              onToggle={toggleFilter}
            />
            {/*
              THE FOLLOWER PANE'S OWN UNPIN CONTROL, and only the follower's.
              The primary pane never carries it in any state: the Matriarch
              cannot be closed, and a control that closes nothing is worse than
              no control.
            */}
            {isSplit && onHide != null ? (
              <button
                type="button"
                className={styles.unpin}
                data-testid={PANE_TEST_IDS.transcriptUnpin}
                aria-label={`Unpin ${title}`}
                title={`Unpin ${title}`}
                onClick={onHide}
              >
                Unpin
              </button>
            ) : null}
          </div>
        </div>
        {lane !== null && lane.description !== null ? (
          <p className={styles.paneSubtitle}>{lane.description}</p>
        ) : null}
      </header>

      {/*
        Loading, error and empty are all declared. `view.events` renders
        regardless of `phase` (frozen `Loadable` semantics), so a refetch never
        blanks a populated pane.
      */}
      {view.phase === 'loading' ? (
        <p className={styles.paneStatus} role="status">
          Loading transcript…
        </p>
      ) : null}
      {view.phase === 'error' && view.error !== null ? (
        <p className={styles.paneError} role="alert">
          {view.error.message}
        </p>
      ) : null}

      <div
        className={styles.scroll}
        ref={scrollRef}
        onScroll={handleScroll}
        data-testid={isSplit ? 'transcript-scroll-split' : 'transcript-scroll-primary'}
        tabIndex={0}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label={`${title} events`}
      >
        {/*
          Backfill: Load earlier events. It renders ABOVE the events (and above
          the empty-state line when nothing is rendered), because what it loads
          is older than the oldest event on screen. `hasMore === false` alone
          hides it — a page that came back shorter than requested is NOT an
          error and produces no message here. No `key`: it must stay the same
          element from one page to the next, so a keyboard reader can press it
          again without re-finding it.
        */}
        {hasMore ? (
          <button
            type="button"
            ref={attachLoadEarlier}
            className={styles.loadMore}
            data-testid={TEST_IDS.transcriptLoadMore}
            onClick={onLoadMore}
          >
            Load earlier events
          </button>
        ) : null}

        {events.length === 0 && view.phase !== 'loading' ? (
          <p className={styles.paneStatus}>
            {lane === null
              ? 'Select a lane to see its transcript.'
              : view.events.length === 0
                ? 'No events in this lane yet.'
                : // The lane is NOT empty — the filter is hiding all of it. Saying
                  // "no events" here would be a lie the toggle's count contradicts.
                  //
                  // THE SECOND HOME OF THE COUNTED PHRASE, and the reason the
                  // plural lives in `systemEventNoun`: this copy and the
                  // toggle's own name have to agree at n === 1, and they drifted
                  // apart once already.
                  `Nothing but system events in this lane yet. Show ${hiddenCount} hidden ${systemEventNoun(hiddenCount)} to read ${systemEventPronoun(hiddenCount)}.`}
          </p>
        ) : (
          <ol className={styles.events} ref={eventsListRef}>
            {events.map((event) => (
              <TranscriptEventItem
                key={event.seq}
                event={event}
                dispatchLanes={dispatchLanesBySeq.get(event.seq)}
                resultToolName={
                  event.payload.type === 'tool_result'
                    ? toolNamesById.get(event.payload.toolUseId)
                    : undefined
                }
                onJumpToLane={onJumpToLane}
              />
            ))}
          </ol>
        )}

        {/*
          THE WORKING INDICATOR: the next sibling of the events, before the
          permission slot, so it reads as under the lane's latest message.
          ABSENT, not hidden, unless this pane shows a lane and that lane is
          working; `working` arrives as a prop and is never read
          from anywhere else. The marks are decoration and hidden from
          assistive technology; the sentence beside them is what is announced.
          It takes no focus.
        */}
        {lane !== null && working ? (
          <div className={styles.working} data-testid={TRANSCRIPT_WORKING_TEST_IDS.transcriptWorking}>
            <span className={styles.workingMarks} aria-hidden="true">
              <span className={styles.workingMark} />
              <span className={styles.workingMark} />
              <span className={styles.workingMark} />
            </span>
            <span className={styles.srOnly}>{`${title} is working`}</span>
          </div>
        ) : null}

        {/* T7's permission cards: inside this scroll container, at the end of
            the lane's event stream. In document flow — never a modal, never an
            overlay, never a portal. */}
        <div className={styles.permissionSlot} data-testid="transcript-permission-slot">
          {permissionSlot}
        </div>
      </div>
    </section>
  );
}
