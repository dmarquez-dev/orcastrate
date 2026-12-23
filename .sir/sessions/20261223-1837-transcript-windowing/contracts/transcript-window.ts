// frozen: 20261223-1837-transcript-windowing, Gate 2
//
// The declarations the source file `src/renderer/src/transcript/transcript-window.ts`
// ships. That file is their only home: the pane and every test import them from
// it, and no other file declares a copy. The shipped file restates these rules
// in its own docblocks and carries no provenance header of its own.

import type { NormalizedEvent, Seq } from '@shared/contracts/events';

/**
 * The most rendered events a pane shows without windowing. A pane whose
 * rendered event count (the events its filter keeps, not the lane's stored
 * count) is AT OR BELOW this renders one `<li>` per event, exactly as before
 * windowing existed. Strictly above it, only the rows near the viewport are in
 * the DOM.
 */
export declare const TRANSCRIPT_WINDOW_THRESHOLD: 200;

/** Rows rendered beyond each edge of the visible range on the windowed path. */
export declare const TRANSCRIPT_WINDOW_OVERSCAN: 10;

/**
 * The height, in px, the windowed layout assumes for a row it has not measured
 * yet. A measured row's own height replaces it.
 */
export declare const TRANSCRIPT_ROW_ESTIMATE_PX: 64;

/**
 * The space, in px, between consecutive windowed rows. Equal to the value of
 * `--oc-space-3`, the token the events list's `gap` uses, so that a windowed
 * lane is spaced as an unwindowed one is.
 */
export declare const TRANSCRIPT_ROW_GAP_PX: 12;

/**
 * True exactly when `renderedEventCount > TRANSCRIPT_WINDOW_THRESHOLD`.
 * Never throws, for any number.
 */
export declare function isTranscriptWindowed(renderedEventCount: number): boolean;

/**
 * Where a reader is: the `seq` of the event row topmost in view, and that
 * row's top minus the scroll container's top edge, in px (negative when the
 * row is partly scrolled past).
 */
export interface TranscriptScrollAnchor {
  readonly seq: Seq;
  readonly distance: number;
}

/**
 * One row's extent in the events list's own coordinates: px from the top edge
 * of the events `<ol>`. `end` is `start` plus the row's height; `end >= start`.
 */
export interface TranscriptRowBox {
  readonly start: number;
  readonly end: number;
}

/**
 * The windowed layout's box for the row at `index` of the rendered events, or
 * `undefined` when the layout holds no box at that index. Boxes are in one
 * column in index order: for every `i`, the box at `i + 1` starts at or after
 * the box at `i` ends.
 */
export type TranscriptRowBoxAt = (index: number) => TranscriptRowBox | undefined;

/**
 * The anchor a windowed pane shows right now, read from the layout rather than
 * from the DOM, so a row outside the window is found as readily as a rendered
 * one.
 *
 * `events` are the rendered events, ascending by `seq`; `boxAt` is the layout;
 * `viewTop` is the scroll container's top edge in list coordinates (the
 * container's top minus the `<ol>`'s top, both as `getBoundingClientRect`
 * reports them).
 *
 * Returns, for the LOWEST index `i` in `0 .. events.length - 1` whose box ends
 * strictly below `viewTop` (`end > viewTop`), `{ seq: events[i].seq, distance:
 * box.start - viewTop }`. A box ending exactly at `viewTop` is not in view.
 *
 * Returns `null`, and never throws, when:
 * - `events` is empty;
 * - no index's box ends below `viewTop`;
 * - `boxAt` returns `undefined` for an index this function reads, including the
 *   index it would otherwise return.
 */
export declare function windowedScrollAnchor(
  events: readonly NormalizedEvent[],
  boxAt: TranscriptRowBoxAt,
  viewTop: number,
): TranscriptScrollAnchor | null;

/**
 * The list-coordinate top of the row a windowed pane holds for an anchor: the
 * row whose `seq` equals `anchorSeq` when the rendered events still hold it,
 * otherwise the nearest rendered event with a higher `seq`. Whether that row
 * is inside the window does not matter.
 *
 * Returns `boxAt(i).start` for the lowest index `i` with
 * `events[i].seq >= anchorSeq` (`events` ascending by `seq`).
 *
 * Returns `null`, and never throws, when:
 * - no rendered event has a `seq` at or above `anchorSeq`;
 * - `boxAt` returns `undefined` for that index.
 */
export declare function windowedRowStartToHold(
  events: readonly NormalizedEvent[],
  boxAt: TranscriptRowBoxAt,
  anchorSeq: Seq,
): number | null;
