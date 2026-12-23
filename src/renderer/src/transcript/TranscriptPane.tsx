import { useVirtualizer, type Rect, type Virtualizer } from '@tanstack/react-virtual';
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
import {
  TRANSCRIPT_ROW_ESTIMATE_PX,
  TRANSCRIPT_ROW_GAP_PX,
  TRANSCRIPT_WINDOW_OVERSCAN,
  TRANSCRIPT_WINDOW_THRESHOLD,
  isTranscriptWindowed,
  windowedRowStartToHold,
  windowedScrollAnchor,
  type TranscriptRowBoxAt,
  type TranscriptScrollAnchor,
} from './transcript-window';

/**
 * How close to the bottom still counts as "at the bottom". Sub-pixel scroll
 * positions and fractional device pixels mean an exact equality check reports
 * "not at bottom" for a reader who plainly is.
 */
const BOTTOM_EPSILON_PX = 24;

/**
 * THE UNWINDOWED PATH'S ANCHOR, read from the DOM: the first child of the
 * events `<ol>` whose bottom edge is below the container's top edge. Null when
 * no event row is in view, or none is rendered.
 *
 * It serves only a pane whose rendered events number at or below
 * `TRANSCRIPT_WINDOW_THRESHOLD`. On that path, and only there, the `<ol>`'s
 * children are `events`, one each, in render order, so a row's index among them
 * is its event's index in `events` — and a child or an event missing at an
 * index is a defect, which is why this throws a named error for it. Above the
 * threshold the `<ol>` holds only the window's rows, the premise is false by
 * design, and the pane reads the layout with `windowedScrollAnchor` instead.
 *
 * Found by a BINARY SEARCH over the `<ol>`'s children on their bottom edges,
 * reading the geometry of about log2(n) rows rather than every row above the
 * one in view. That search, too, belongs to the path at or below the
 * threshold, and rests on a layout premise: the rows stack in one column in
 * DOM order, so their bottom edges increase in DOM order and "bottom edge below
 * the container's top" is false for a prefix of the children and true for the
 * rest. A layout that breaks that order (rows side by side, reordered by CSS)
 * would make the search return a wrong row.
 */
function readScrollAnchor(
  container: HTMLElement,
  list: HTMLOListElement | null,
  events: readonly NormalizedEvent[],
): TranscriptScrollAnchor | null {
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
 *
 * It serves the unwindowed path only — rendered events at or below
 * `TRANSCRIPT_WINDOW_THRESHOLD` — where the `<ol>` holds one child per event,
 * so a missing child is a defect and throws a named error. Above the threshold
 * the pane holds the row with `windowedRowStartToHold`, from the layout.
 */
function rowToHold(list: HTMLOListElement, events: readonly NormalizedEvent[], seq: Seq): Element | null {
  const index = events.findIndex((event) => event.seq >= seq);
  if (index === -1) return null;
  const row = list.children.item(index);
  if (row === null) throw new Error(`no transcript row rendered at index ${index} of the rendered events`);
  return row;
}

/** The pane's virtualizer: the scroll container scrolls it, and each `<li>` is a row. */
type TranscriptVirtualizer = Virtualizer<HTMLDivElement, HTMLLIElement>;

/**
 * Never let the virtualizer correct the scroll position when a row is
 * measured at a new size. On the windowed path the pane's own pin and restore
 * are the only writers of `scrollTop`; a library correction on top of them
 * would move the reader twice.
 */
const neverAdjustScrollPosition = (): boolean => false;

/**
 * The windowed layout as a `TranscriptRowBoxAt`: the virtualizer's item at an
 * index, as its `{ start, end }` in list coordinates, or `undefined` where the
 * layout holds no item.
 *
 * `getTotalSize()` is read first because it rebuilds the layout from every
 * measurement made so far; the item cache alone lags a size change until that
 * rebuild. Nothing here reads a row's geometry from the DOM.
 */
function windowedLayout(virtualizer: TranscriptVirtualizer): TranscriptRowBoxAt {
  virtualizer.getTotalSize();
  const items = virtualizer.measurementsCache;
  return (index) => {
    const item = items[index];
    return item === undefined ? undefined : { start: item.start, end: item.end };
  };
}

/**
 * THE WINDOWED PATH'S ANCHOR, read from the layout rather than from the
 * `<ol>`'s children, which hold only the window's rows. `viewTop` is the scroll
 * container's top edge in list coordinates: the container's top minus the
 * list's top. Only those two rects are read; no row's geometry is. Null when no
 * list is rendered — an absence, never a throw, as every absence on this path
 * is.
 */
function readWindowedScrollAnchor(
  container: HTMLElement,
  list: HTMLOListElement | null,
  events: readonly NormalizedEvent[],
  virtualizer: TranscriptVirtualizer,
): TranscriptScrollAnchor | null {
  if (list === null) return null;
  const viewTop = container.getBoundingClientRect().top - list.getBoundingClientRect().top;
  return windowedScrollAnchor(events, windowedLayout(virtualizer), viewTop);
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
 * or below it. When the filter removed that row from the rendered events, the
 * nearest rendered event with a higher `seq` takes its place at that distance
 * instead. A row that is only outside the window (below) is not removed: it is
 * still held, from the layout, exactly as if it were in the DOM. A reader who
 * IS at the bottom stays there, exactly as for an append — stick-to-bottom
 * wins. A lane switch is never adjusted, and the adjustment never moves focus.
 *
 * WINDOWING. A lane whose rendered events number at or below
 * `TRANSCRIPT_WINDOW_THRESHOLD` renders one `<li>` per event, exactly as before
 * windowing existed. Above it, the pane renders only the rows near the viewport
 * (plus `TRANSCRIPT_WINDOW_OVERSCAN` on each side), absolutely positioned in an
 * `<ol>` as tall as the whole lane, and the anchor is recorded and restored
 * from the virtualizer's layout rather than from the DOM. On that path a row
 * absent from the layout or from the rendered events is an ordinary state:
 * nothing is held and nothing throws.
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
   * decides which events are the RENDERED EVENTS, and its output is a
   * subsequence — so an expanded pane restores every hidden event at its
   * original position in `seq` order, interleaved, never appended in a block at
   * the end. The filter alone decides what is in the DOM only at or below
   * `TRANSCRIPT_WINDOW_THRESHOLD`; above it, the window decides which of these
   * rendered events have a row in the DOM right now.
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
   * WHICH PATH THIS RENDER TAKES, decided on every render from the rendered
   * events — what the filter keeps — and never from the lane's stored count.
   * A commit that crosses the threshold either way is an ordinary commit of the
   * same lane: the anchor recorded before it is restored by the rules of the
   * path the new commit takes.
   */
  const windowed = isTranscriptWindowed(events.length);

  /**
   * One row key per index: the event's `seq`, so a row keeps its measured size
   * and its element when a page prepended before it shifts every index. An
   * index with no event gets a string no `seq` can equal. Memoised on `events`
   * because the virtualizer rebuilds its layout whenever this function changes.
   */
  const rowKey = useCallback(
    (index: number) => events[index]?.seq ?? `missing:${index}`,
    [events],
  );

  /**
   * Where the reader was as of the last commit or scroll event: the lane the
   * pane showed, and the anchor found in it — by `readScrollAnchor` on the
   * unwindowed path, by `windowedScrollAnchor` from the layout on the windowed
   * one — the `seq` of the event row topmost in view and that row's distance
   * from the scroll container's top (null when no event row was in view, or the
   * reader was pinned at the bottom, when no row is read at all). The
   * adjustment below puts the row back at this distance after the commit that
   * follows, and the virtualizer's `initialOffset` starts the first windowed
   * render after a crossing from it. Declared before the virtualizer because
   * that render reads it.
   */
  const lastAnchorRef = useRef<{ laneId: LaneId | null; anchor: TranscriptScrollAnchor | null }>({
    laneId,
    anchor: null,
  });

  /**
   * WHERE THE VIRTUALIZER STARTS, for a render in which it holds no viewport
   * of its own, such as the first render it is enabled on: a commit that
   * crosses the threshold from below. Disabled, it drops its viewport and every
   * row size it measured, so that render lays every row out at
   * `TRANSCRIPT_ROW_ESTIMATE_PX`, and enabled again it starts from
   * `initialRect` and `initialOffset`. Their defaults are a 0x0 viewport at
   * offset 0: a 0x0 viewport puts no row in the window, and offset 0 windows
   * the top of the lane, so either would make that commit unmount the rows on
   * screen on both sides of the crossing.
   *
   * `initialRect` is the container's size, read through getters, so the
   * container is measured only when the virtualizer asks, and memoised, so the
   * object is the same on every render. Before the container mounts it reads
   * 0x0, as the default does.
   *
   * `initialOffset` is the reader's place in that estimate layout. The
   * container's `scrollTop` is not it: `scrollTop` counts the real heights of
   * the rows above the reader, and a filter toggle can reveal rows above them.
   * So the offset is, in this order:
   * - 0 before the container mounts, so a pane that mounts above the
   *   threshold starts at the top, as the default does;
   * - for a reader pinned at the bottom, the end of the lane in the estimate
   *   layout: its total height less the container's height, never below 0;
   * - for a reader with an anchor recorded in this lane, the estimate-layout
   *   start of the row `windowedRowStartToHold` finds for the anchor's `seq`,
   *   minus the anchor's recorded distance, never below 0, the top of the
   *   scroll range;
   * - the container's `scrollTop` only where neither applies: no anchor, a
   *   lane switch, or no rendered event at or after the anchor's `seq`.
   * The pin and the restore below then set `scrollTop` from the measured
   * layout, as on every commit.
   *
   * This value places the FIRST windowed render only, which reads it before
   * the virtualizer attaches to the container. On the pane's first windowed
   * phase the virtualizer then keeps that value. On a crossing after an
   * earlier windowed phase it re-attaches to the container it let go of when
   * it was disabled, and where the container's position has moved by more
   * than 1px from the last one the virtualizer saw before letting go, it
   * replaces the value with the container's `scrollTop`. In either case a
   * re-render that follows within the same commit, once the rows are measured
   * at their real heights, computes its window from the offset the
   * virtualizer then holds, which the pin's or the restore's `scrollTop` write
   * may not have reached yet. Where the real heights differ from the estimate,
   * that re-render can move the window off the reader's rows, a pinned
   * reader's as well.
   *
   * Reading the layout here is safe. The virtualizer calls this from its range
   * calculation only after building this render's layout for this render's
   * count and keys, and reading that layout (`getTotalSize()`, the item cache)
   * never asks for the scroll offset, so nothing recurses. The function is
   * rebuilt whenever the rendered events or the lane change, and the
   * virtualizer reads it from its options when it calls it, so it sees this
   * render's events.
   */
  const initialScrollOffset = useCallback(
    (instance: TranscriptVirtualizer): number => {
      const el = scrollRef.current;
      if (el === null) return 0;
      if (atBottomRef.current) return Math.max(instance.getTotalSize() - el.clientHeight, 0);
      const previous = lastAnchorRef.current;
      if (previous.laneId === laneId && previous.anchor !== null) {
        const start = windowedRowStartToHold(events, windowedLayout(instance), previous.anchor.seq);
        if (start !== null) return Math.max(start - previous.anchor.distance, 0);
      }
      return el.scrollTop;
    },
    [events, laneId],
  );
  const initialScrollRect = useMemo<Rect>(
    () => ({
      get width() {
        return scrollRef.current?.clientWidth ?? 0;
      },
      get height() {
        return scrollRef.current?.clientHeight ?? 0;
      },
    }),
    [],
  );

  /**
   * THE VIRTUALIZER IS CALLED ON EVERY RENDER, because a hook cannot be
   * conditional, and is DISABLED at or below the threshold: disabled, it
   * attaches no listener and no observer, reads nothing from the DOM, and holds
   * no layout. `initialRect` is the container's size and `initialOffset` the
   * reader's place in the estimate layout, above. Every option not named here
   * keeps its default on purpose: `anchorTo` stays `'start'`, so the library's own prepend anchoring (which
   * needs `'end'`) never runs; `followOnAppend` stays off, so the pin below is
   * the only thing that follows new events; no `scrollMargin` or
   * `paddingStart`, so every item's `start` is in list coordinates, px from the
   * `<ol>`'s top edge; and no direct DOM updates, so React renders every
   * position.
   */
  const virtualizer = useVirtualizer<HTMLDivElement, HTMLLIElement>({
    count: events.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => TRANSCRIPT_ROW_ESTIMATE_PX,
    overscan: TRANSCRIPT_WINDOW_OVERSCAN,
    gap: TRANSCRIPT_ROW_GAP_PX,
    getItemKey: rowKey,
    initialRect: initialScrollRect,
    initialOffset: initialScrollOffset,
    enabled: windowed,
  });
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = neverAdjustScrollPosition;

  /**
   * The windowed `<ol>`'s height, which is the whole lane's laid-out height, and
   * the rows in the window. Read in render because they are what this commit
   * draws; `null` and empty on the unwindowed path, where the virtualizer holds
   * no layout.
   */
  const windowedListHeight = windowed ? virtualizer.getTotalSize() : null;
  const windowRows = windowed ? virtualizer.getVirtualItems() : [];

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

  /**
   * The events `<ol>`. At or below `TRANSCRIPT_WINDOW_THRESHOLD` it holds one
   * `<li>` per entry of `events`, in the same order. Above it, it holds only
   * the window's rows, in ascending index order, each positioned at its place in
   * the whole lane's layout.
   */
  const eventsListRef = useRef<HTMLOListElement | null>(null);

  /**
   * NO `style` ATTRIBUTE ON THE UNWINDOWED LIST OR ITS ROWS, removed by hand.
   * One `<ol>` serves both paths, so a commit that crosses the threshold from
   * above reuses the windowed list and every row the window held. When an
   * element's `style` prop goes from an object to `undefined`, React clears
   * each property it set and leaves an empty `style` attribute behind, and the
   * unwindowed list and its rows carry no `style` attribute at all. No
   * unwindowed render sets one, so only the first unwindowed commit after a
   * windowed one can find one to remove. The attribute is empty, so removing it
   * changes no layout: neither the scroll position nor focus moves. Declared
   * before the pin and the restore, so both read the list as this commit leaves
   * it.
   */
  const listWasWindowedRef = useRef(false);
  useLayoutEffect(() => {
    const wasWindowed = listWasWindowedRef.current;
    listWasWindowedRef.current = windowed;
    if (windowed || !wasWindowed) return;
    const list = eventsListRef.current;
    if (list === null) return;
    list.removeAttribute('style');
    for (const row of Array.from(list.children)) row.removeAttribute('style');
  });

  // Pinned is decided from the scroll position just read, BEFORE the anchor is
  // recorded, so the scroll event that takes a reader off the bottom records a
  // real anchor rather than the null a pinned reader gets. The path is the one
  // the rendered events this handler was made with take.
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (el === null) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_EPSILON_PX;
    atBottomRef.current = atBottom;
    lastAnchorRef.current = {
      laneId,
      anchor: atBottom
        ? null
        : isTranscriptWindowed(events.length)
          ? readWindowedScrollAnchor(el, eventsListRef.current, events, virtualizer)
          : readScrollAnchor(el, eventsListRef.current, events),
    };
  }, [events, laneId, virtualizer]);

  // Appended events land at the bottom. Follow them only for a reader who is
  // already there. On the windowed path the list's height also changes when a
  // row is measured at a height other than the estimate, so the pin runs on
  // that commit too; on the unwindowed path that height is always `null`, and
  // the pin runs only when the events or the lane change.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el === null) return;
    if (atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [events, laneId, windowedListHeight]);

  // A reader who is NOT at the bottom keeps their place, on every commit of the
  // same lane: whatever the render inserted or removed above or below the row
  // they were reading (older events, rows a filter toggle revealed or hid, the
  // working indicator, a permission card, a row the windowed layout measured or
  // that grew), that row's top goes back to the distance from the container's
  // top recorded before it. Only a row the filter removed from the rendered
  // events hands its place to the nearest rendered event with a higher `seq`;
  // with none, nothing moves. A row that is merely outside the window is still
  // held, where the layout puts it. Stick-to-bottom wins, and a lane switch is
  // never adjusted.
  //
  // On the windowed path the row's top comes from the layout, and every absence
  // (no event at or above the anchor's `seq`, no box for it) moves nothing and
  // throws nothing.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const list = eventsListRef.current;
    if (el === null || list === null || atBottomRef.current) return;
    const previous = lastAnchorRef.current;
    if (previous.laneId !== laneId || previous.anchor === null) return;
    if (windowed) {
      const start = windowedRowStartToHold(events, windowedLayout(virtualizer), previous.anchor.seq);
      if (start === null) return;
      const windowedDrift =
        list.getBoundingClientRect().top +
        start -
        el.getBoundingClientRect().top -
        previous.anchor.distance;
      if (windowedDrift !== 0) el.scrollTop += windowedDrift;
      return;
    }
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
  // scroll event that unpins them records a real one. The windowed path reads
  // the anchor from the layout, never from a row.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    lastAnchorRef.current = {
      laneId,
      anchor:
        el === null || atBottomRef.current
          ? null
          : windowed
            ? readWindowedScrollAnchor(el, eventsListRef.current, events, virtualizer)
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
          /*
            ONE LIST SERVES BOTH PATHS, and every row in it is keyed by `seq`,
            so a commit that crosses the threshold either way reuses the list
            and every row rendered on both sides of it: a row keeps its element,
            its focus and its state (an expanded tool disclosure stays
            expanded). A row on only one side mounts or unmounts, as any row
            entering or leaving the rendered rows does.

            At or below the threshold it holds one `<li>` per entry of
            `events`, with no windowing attribute and no `style` attribute, on
            the list or on a row. A row reused from the windowed path has its
            inline `top` cleared by React, which leaves an empty `style`
            attribute; the layout effect above removes it, and the list's own,
            by hand.

            Above the threshold the list is as tall as the whole lane's layout
            and holds only the window's rows, in ascending index order, each
            placed at its layout `start`. No spacer and no placeholder: the
            list's height is what gives the scroll range its size. An item
            with no event at its index renders nothing — an absence on this
            path, never a throw.
          */
          <ol
            className={
              windowedListHeight === null ? styles.events : `${styles.events} ${styles.eventsWindowed}`
            }
            ref={eventsListRef}
            data-windowed={windowedListHeight === null ? undefined : 'true'}
            style={windowedListHeight === null ? undefined : { height: `${windowedListHeight}px` }}
          >
            {windowedListHeight === null
              ? events.map((event) => (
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
                ))
              : windowRows.map((item) => {
                  const event = events[item.index];
                  if (event === undefined) return null;
                  return (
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
                      windowIndex={item.index}
                      windowStart={item.start}
                      measureElement={virtualizer.measureElement}
                    />
                  );
                })}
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
