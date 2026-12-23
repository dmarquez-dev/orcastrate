import type { NormalizedEvent, Seq } from '@shared/contracts/events';

/**
 * The most rendered events a transcript pane shows without windowing. What
 * counts is the events the pane's filter keeps, never the lane's stored count.
 * At or below this the pane renders one `<li>` per event, exactly as it did
 * before windowing existed; strictly above it, only the rows near the viewport
 * are in the DOM.
 */
export const TRANSCRIPT_WINDOW_THRESHOLD = 200;

/** How many rows the windowed path renders past each edge of the visible range. */
export const TRANSCRIPT_WINDOW_OVERSCAN = 10;

/**
 * The height, in px, the windowed layout gives a row it has not measured yet.
 * Once the row is measured, its own height takes over.
 */
export const TRANSCRIPT_ROW_ESTIMATE_PX = 64;

/**
 * The space, in px, between consecutive windowed rows. It equals the value of
 * `--oc-space-3`, the token the events list's `gap` uses, so a windowed lane is
 * spaced exactly as an unwindowed one: absolutely positioned rows take no flex
 * gap, so the windowed layout has to supply the same space itself.
 */
export const TRANSCRIPT_ROW_GAP_PX = 12;

/**
 * Whether a pane rendering `renderedEventCount` events takes the windowed path:
 * true exactly when the count is strictly above `TRANSCRIPT_WINDOW_THRESHOLD`.
 * A plain comparison, so it never throws, whatever number it is given.
 */
export function isTranscriptWindowed(renderedEventCount: number): boolean {
  return renderedEventCount > TRANSCRIPT_WINDOW_THRESHOLD;
}

/**
 * Where a reader is: the `seq` of the event row topmost in view, and that row's
 * top minus the scroll container's top edge, in px. The distance is negative
 * when the row is partly scrolled past.
 */
export interface TranscriptScrollAnchor {
  readonly seq: Seq;
  readonly distance: number;
}

/**
 * One row's extent in the events list's own coordinates, in px from the top
 * edge of the events `<ol>`. `end` is `start` plus the row's height, so
 * `end >= start`.
 */
export interface TranscriptRowBox {
  readonly start: number;
  readonly end: number;
}

/**
 * The windowed layout's box for the row at `index` of the rendered events, or
 * `undefined` when the layout holds no box at that index. The boxes form one
 * column in index order: the box at `i + 1` starts at or after the box at `i`
 * ends.
 */
export type TranscriptRowBoxAt = (index: number) => TranscriptRowBox | undefined;

/**
 * The anchor a windowed pane shows right now. It is read from the layout, not
 * from the DOM, so a row outside the window is found as readily as one that is
 * rendered.
 *
 * `events` are the rendered events, in ascending `seq` order; `boxAt` is the
 * layout; `viewTop` is the scroll container's top edge in list coordinates (the
 * container's top minus the `<ol>`'s top, both as `getBoundingClientRect`
 * reports them).
 *
 * The anchor is the row at the LOWEST index whose box ends strictly below
 * `viewTop` (`end > viewTop`): its event's `seq`, and its `start - viewTop` as
 * the distance. A box that ends exactly at `viewTop` is not in view.
 *
 * Because the boxes stack in one column in index order, their ends never
 * decrease, so "ends below `viewTop`" is false for a prefix of the indices and
 * true for the rest, and a binary search finds the first true index by reading
 * about log2(n) boxes.
 *
 * Absence is an ordinary state here, never a throw. The result is `null` when
 * `events` is empty, when no box ends below `viewTop`, and when `boxAt` has no
 * box for an index the search reads, the index it would return included.
 */
export function windowedScrollAnchor(
  events: readonly NormalizedEvent[],
  boxAt: TranscriptRowBoxAt,
  viewTop: number,
): TranscriptScrollAnchor | null {
  // Invariant: every index before `low` has a box ending at or above
  // `viewTop`; `found` is the lowest index seen so far whose box ends below it.
  let low = 0;
  let high = events.length;
  let found: { index: number; box: TranscriptRowBox } | null = null;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const box = boxAt(mid);
    if (box === undefined) return null;
    if (box.end > viewTop) {
      found = { index: mid, box };
      high = mid;
    } else {
      low = mid + 1;
    }
  }
  if (found === null) return null;
  const event = events[found.index];
  if (event === undefined) return null;
  return { seq: event.seq, distance: found.box.start - viewTop };
}

/**
 * The list-coordinate top of the row a windowed pane holds for an anchor: the
 * row whose `seq` is `anchorSeq` while the rendered events still hold it, and
 * otherwise the nearest rendered event with a higher `seq` (`events` are in
 * ascending `seq` order). Whether that row is inside the window does not
 * matter; its box comes from the layout.
 *
 * That is `boxAt(i).start` for the lowest index `i` whose event's `seq` is at
 * or above `anchorSeq`.
 *
 * Absence is an ordinary state here, never a throw. The result is `null` when
 * no rendered event has a `seq` at or above `anchorSeq`, and when `boxAt` has
 * no box for the index found.
 */
export function windowedRowStartToHold(
  events: readonly NormalizedEvent[],
  boxAt: TranscriptRowBoxAt,
  anchorSeq: Seq,
): number | null {
  const index = events.findIndex((event) => event.seq >= anchorSeq);
  if (index === -1) return null;
  const box = boxAt(index);
  if (box === undefined) return null;
  return box.start;
}
