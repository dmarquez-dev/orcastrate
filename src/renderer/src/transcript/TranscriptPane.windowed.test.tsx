// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { NormalizedEvent } from '@shared/contracts/events';

import type { TranscriptPaneProps } from '../contracts/renderer-view';
import { TranscriptPane } from './TranscriptPane';
import { makeEvent, makeLane, makeView } from './test-fixtures';
import {
  TRANSCRIPT_ROW_ESTIMATE_PX,
  TRANSCRIPT_ROW_GAP_PX,
  TRANSCRIPT_WINDOW_OVERSCAN,
  TRANSCRIPT_WINDOW_THRESHOLD,
} from './transcript-window';
import {
  installWindowedGeometry,
  rowSeq,
  type WindowedGeometry,
  type WindowedGeometryOptions,
} from './windowed-geometry';

/**
 * THE WINDOWED PANE, driven through stubbed layout. jsdom lays nothing out, so
 * `windowed-geometry.ts` stands in for every DOM read the pane and its
 * virtualizer make, and its `flush` is the only thing that advances a frame:
 * no test here waits on a timer.
 *
 * Every test is synchronous. The virtualizer clears its "is scrolling" flag on
 * a timer of its own after the last `scroll` event; a synchronous test never
 * yields to it, so while a test runs, a row mounted after a `scroll` event is
 * measured only by the fake `ResizeObserver`, on the next `flush`.
 */

/** Read before any test installs anything, so the restore test compares against jsdom's own. */
const ORIGINAL_GET_BOUNDING_CLIENT_RECT = Element.prototype.getBoundingClientRect;

const VIEWPORT = 400;

/** Every row's stride on a lane whose rows are all at the estimate: the row and the gap after it. */
const STRIDE = TRANSCRIPT_ROW_ESTIMATE_PX + TRANSCRIPT_ROW_GAP_PX;

/** A thinking row's stubbed height where a test gives the two row kinds different heights. */
const THINKING_HEIGHT = 100;

const noop = () => undefined;

function props(overrides: Partial<TranscriptPaneProps> = {}): TranscriptPaneProps {
  return {
    lane: makeLane(),
    view: makeView([]),
    lanes: [],
    routingMode: 'lanes',
    isSplit: false,
    hasMore: false,
    onLoadMore: noop,
    onJumpToLane: noop,
    permissionSlot: null,
    ...overrides,
  };
}

/** One `assistant_text` event per seq in `from..to`, inclusive, ascending. */
function textEvents(from: number, to: number): NormalizedEvent[] {
  const events: NormalizedEvent[] = [];
  for (let seq = from; seq <= to; seq += 1) {
    events.push(makeEvent(seq, { type: 'assistant_text', text: `event ${seq}` }));
  }
  return events;
}

/** Seq `from..to`: odd seqs `thinking` (hidden in 'conversation'), even ones `assistant_text`. */
function alternatingEvents(from: number, to: number): NormalizedEvent[] {
  const events: NormalizedEvent[] = [];
  for (let seq = from; seq <= to; seq += 1) {
    events.push(
      seq % 2 === 1
        ? makeEvent(seq, { type: 'thinking', text: `thought ${seq}` })
        : makeEvent(seq, { type: 'assistant_text', text: `event ${seq}` }),
    );
  }
  return events;
}

/** One `thinking` event per seq in `from..to`, inclusive, ascending. */
function thinkingEvents(from: number, to: number): NormalizedEvent[] {
  const events: NormalizedEvent[] = [];
  for (let seq = from; seq <= to; seq += 1) {
    events.push(makeEvent(seq, { type: 'thinking', text: `thought ${seq}` }));
  }
  return events;
}

/** Thinking rows `THINKING_HEIGHT` tall, every other row at the estimate. */
function heightByType(row: HTMLElement): number {
  return row.getAttribute('data-event-type') === 'thinking' ? THINKING_HEIGHT : TRANSCRIPT_ROW_ESTIMATE_PX;
}

let geometry: WindowedGeometry | null = null;

/** Install the stubbed layout for this test, before the pane mounts. Restored after the test unmounts. */
function useGeometry(options: Partial<WindowedGeometryOptions> = {}): WindowedGeometry {
  geometry = installWindowedGeometry({ clientHeight: VIEWPORT, ...options });
  return geometry;
}

afterEach(() => {
  cleanup();
  geometry?.restore();
  geometry = null;
});

function container(): HTMLElement {
  return screen.getByTestId('transcript-scroll-primary');
}

function eventsList(): HTMLOListElement {
  const list = container().querySelector(':scope > ol');
  if (!(list instanceof HTMLOListElement)) throw new Error('no events list rendered');
  return list;
}

function renderedRows(): HTMLElement[] {
  return Array.from(eventsList().children) as HTMLElement[];
}

/** The row's top minus the scroll container's top, as the stubbed rects report them; `null` when it is not rendered. */
function distanceFromTop(seq: number): number | null {
  const row = screen.queryByTestId(`transcript-event:${seq}`);
  if (row === null) return null;
  return row.getBoundingClientRect().top - container().getBoundingClientRect().top;
}

/** The seq of the rendered row topmost in view: the highest-placed one whose bottom is below the container's top. */
function topmostRowInView(): number | null {
  const containerTop = container().getBoundingClientRect().top;
  let best: { seq: number; top: number } | null = null;
  for (const row of renderedRows()) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom <= containerTop) continue;
    if (best === null || rect.top < best.top) best = { seq: rowSeq(row), top: rect.top };
  }
  return best === null ? null : best.seq;
}

function toggleFilter(): void {
  fireEvent.click(screen.getByTestId('transcript-filter:primary'));
}

/** Put the reader at `scrollTop` and let the frame that follows run. */
function scrollReaderTo(g: WindowedGeometry, scrollTop: number): void {
  container().scrollTop = scrollTop;
  g.flush();
}

// ---------------------------------------------------------------------------
// The stubbed layout itself
// ---------------------------------------------------------------------------

describe('windowed-geometry', () => {
  it('restores every stub it installed', () => {
    const element = HTMLElement.prototype;
    const descriptors = (): Record<string, PropertyDescriptor | undefined> => ({
      clientHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight'),
      clientWidth: Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'),
      scrollHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight'),
      scrollTop: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop'),
      offsetHeight: Object.getOwnPropertyDescriptor(element, 'offsetHeight'),
      scrollTo: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo'),
    });
    const before = descriptors();
    expect(window.ResizeObserver).toBeUndefined();

    const installed = installWindowedGeometry({ clientHeight: VIEWPORT });
    // The positive control: each stub is really in place while installed.
    expect(window.ResizeObserver).toBeTypeOf('function');
    expect(Element.prototype.getBoundingClientRect).not.toBe(ORIGINAL_GET_BOUNDING_CLIENT_RECT);
    expect(descriptors()).not.toEqual(before);
    installed.restore();

    expect(window.ResizeObserver).toBeUndefined();
    expect(Element.prototype.getBoundingClientRect).toBe(ORIGINAL_GET_BOUNDING_CLIENT_RECT);
    expect(descriptors()).toEqual(before);
  });

  it('derives the stubbed scroll height and row positions from what the pane rendered', () => {
    const g = useGeometry();
    render(<TranscriptPane {...props({ view: makeView(textEvents(1, 300)) })} />);
    g.flush();
    const el = container();

    // 300 rows of 64 and the 299 gaps between them, with a list offset of 0.
    expect(el.scrollHeight).toBe(22788);
    const rows = renderedRows();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const index = Number(row.getAttribute('data-index'));
      expect(row.style.top).toBe(`${index * STRIDE}px`);
    }
    for (const row of rows) {
      const index = Number(row.getAttribute('data-index'));
      expect(row.getBoundingClientRect().top - el.getBoundingClientRect().top).toBe(
        index * STRIDE - el.scrollTop,
      );
    }
  });
});

// ---------------------------------------------------------------------------
// Which path a render takes, and the DOM each path renders
// ---------------------------------------------------------------------------

describe('TranscriptPane windowing — the threshold and the DOM', () => {
  it('renders one row per event and no windowing attributes at exactly TRANSCRIPT_WINDOW_THRESHOLD rendered events', () => {
    const g = useGeometry();
    render(<TranscriptPane {...props({ view: makeView(textEvents(1, TRANSCRIPT_WINDOW_THRESHOLD)) })} />);
    g.flush();
    const list = eventsList();

    expect(list.hasAttribute('data-windowed')).toBe(false);
    expect(list.hasAttribute('style')).toBe(false);
    const rows = renderedRows();
    expect(rows).toHaveLength(TRANSCRIPT_WINDOW_THRESHOLD);
    expect(rows.map(rowSeq)).toEqual(textEvents(1, TRANSCRIPT_WINDOW_THRESHOLD).map((e) => e.seq));
    expect(rows.filter((row) => row.hasAttribute('data-index'))).toEqual([]);
    expect(rows.filter((row) => row.hasAttribute('style'))).toEqual([]);
  });

  it('windows the list at one rendered event above TRANSCRIPT_WINDOW_THRESHOLD', () => {
    const g = useGeometry();
    render(
      <TranscriptPane {...props({ view: makeView(textEvents(1, TRANSCRIPT_WINDOW_THRESHOLD + 1)) })} />,
    );
    g.flush();
    const list = eventsList();

    expect(list.getAttribute('data-windowed')).toBe('true');
    expect(list.style.height).toMatch(/^\d+(\.\d+)?px$/);
    const rows = renderedRows();
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.getAttribute('data-index')).toMatch(/^\d+$/);
      expect(row.style.top).toMatch(/^\d+(\.\d+)?px$/);
    }
  });

  it('renders only the rows in view plus the overscan on each side, far fewer than the rendered events', () => {
    const g = useGeometry();
    render(<TranscriptPane {...props({ view: makeView(textEvents(1, 1000)) })} />);
    g.flush();
    // Mid-lane: row 500 partly scrolled past, hundreds of rows above and below.
    scrollReaderTo(g, 500 * STRIDE + 20);
    const el = container();

    const rendered = renderedRows().length;
    expect(rendered).toBeLessThanOrEqual(
      Math.ceil(el.clientHeight / TRANSCRIPT_ROW_ESTIMATE_PX) + 1 + 2 * TRANSCRIPT_WINDOW_OVERSCAN,
    );
    expect(rendered).toBeLessThan(1000);
    // With rows on both sides of the window, both overscans are filled.
    expect(rendered).toBeGreaterThan(2 * TRANSCRIPT_WINDOW_OVERSCAN);
  });

  it('renders the windowed rows in ascending seq order, contiguous in the rendered events', () => {
    const g = useGeometry();
    // The default filter renders only the even seqs: 500 rendered events.
    const all = alternatingEvents(1, 1000);
    render(<TranscriptPane {...props({ view: makeView(all) })} />);
    g.flush();
    const renderedEventSeqs = all.filter((event) => event.payload.type === 'assistant_text').map((e) => e.seq);
    // Rendered event 250 (seq 502) spans 250 * STRIDE ..; 20px of it is scrolled past.
    scrollReaderTo(g, 250 * STRIDE + 20);

    const seqs = renderedRows().map(rowSeq);
    expect(seqs.length).toBeGreaterThan(1);
    for (let i = 1; i < seqs.length; i += 1) {
      expect(seqs[i]).toBeGreaterThan(seqs[i - 1] as number);
    }
    const first = renderedEventSeqs.indexOf(seqs[0] as number);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(seqs).toEqual(renderedEventSeqs.slice(first, first + seqs.length));
    expect(topmostRowInView()).toBe(502);
    expect(seqs).toContain(502);
  });
});

// ---------------------------------------------------------------------------
// Row identity, the pin, and the anchor on the windowed path
// ---------------------------------------------------------------------------

describe('TranscriptPane windowing — rows, the pin and the anchor', () => {
  it('keeps the same row element for a seq across a Load earlier page on the windowed path', () => {
    const g = useGeometry();
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(301, 600)) })} />,
    );
    g.flush();
    // Seq 451 is rendered event 150, 20px scrolled past.
    scrollReaderTo(g, 150 * STRIDE + 20);
    const before = screen.getByTestId('transcript-event:451');

    // A page of 10: every index shifts by 10, and seq 451 stays in the window
    // throughout, so a row keyed by anything but its seq is a different node.
    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(291, 600)) })} />);
    g.flush();

    expect(screen.getByTestId('transcript-event:451')).toBe(before);
  });

  it('keeps a pinned reader at the bottom when a pushed row measures taller than the estimate', () => {
    const TALL = TRANSCRIPT_ROW_ESTIMATE_PX + 136;
    const g = useGeometry({
      rowHeight: (row) => (rowSeq(row) === 301 ? TALL : TRANSCRIPT_ROW_ESTIMATE_PX),
    });
    const { rerender } = render(<TranscriptPane {...props({ view: makeView(textEvents(1, 300)) })} />);
    g.flush();
    const el = container();

    rerender(<TranscriptPane {...props({ view: makeView(textEvents(1, 301)) })} />);
    // Followed on the push itself, at the estimate.
    expect(el.scrollTop).toBe(el.scrollHeight);

    g.flush();

    expect(el.scrollTop).toBe(el.scrollHeight);
    expect(screen.getByTestId('transcript-event:301')).toBeTruthy();
    // The measured height really did reach the layout.
    expect(el.scrollHeight).toBe(300 * STRIDE + TALL);
  });

  it('keeps a pinned reader at the bottom when Load earlier prepends a page on the windowed path', () => {
    const g = useGeometry();
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(301, 600)) })} />,
    );
    g.flush();
    const el = container();

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(201, 600)) })} />);
    g.flush();

    expect(el.scrollTop).toBe(el.scrollHeight);
    expect(el.scrollHeight).toBe(400 * STRIDE - TRANSCRIPT_ROW_GAP_PX);
  });

  it('leaves a scrolled-up reader where they are when an event is pushed on the windowed path', () => {
    const g = useGeometry();
    const { rerender } = render(<TranscriptPane {...props({ view: makeView(textEvents(1, 300)) })} />);
    g.flush();
    scrollReaderTo(g, 150 * STRIDE + 20);
    expect(topmostRowInView()).toBe(151);
    const recorded = distanceFromTop(151);
    expect(recorded).toBe(-20);

    rerender(<TranscriptPane {...props({ view: makeView(textEvents(1, 301)) })} />);
    g.flush();

    expect(distanceFromTop(151)).toBe(recorded);
  });

  it('holds the row topmost in view at its distance when Load earlier prepends a page on the windowed path', () => {
    const g = useGeometry();
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(301, 600)) })} />,
    );
    g.flush();
    scrollReaderTo(g, 150 * STRIDE + 20);
    expect(topmostRowInView()).toBe(451);
    const recorded = distanceFromTop(451);
    expect(recorded).toBe(-20);

    // 100 rows prepended: at the unchanged scrollTop the window is 100 rows
    // above seq 451, so its row is not in the DOM when the commit holds it.
    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(201, 600)) })} />);
    expect(screen.queryByTestId('transcript-event:451')).toBeNull();
    g.flush();

    expect(distanceFromTop(451)).toBe(recorded);
  });

  it('holds the row topmost in view at its distance when the filter reveals rows on the windowed path', () => {
    const g = useGeometry({ rowHeight: heightByType });
    // Conversation: 200 even seqs and a tail of 6 (206 rows). Everything: 406.
    const events = [...alternatingEvents(1, 400), ...textEvents(401, 406)];
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    g.flush();
    const el = container();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');

    // 30px above the bottom: not pinned, and still inside seq 401's row, the
    // one holding the bottom-pinned position, so the window does not move and
    // nothing commits before the toggle.
    scrollReaderTo(g, el.scrollHeight - el.clientHeight - 30);
    expect(topmostRowInView()).toBe(401);
    const recorded = distanceFromTop(401);
    expect(recorded).toBe(-14);

    toggleFilter(); // to 'everything': 200 thinking rows, 100px tall, appear above seq 401
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    expect(distanceFromTop(401)).toBe(recorded);
  });

  it('holds the next rendered row at the recorded distance when the filter hides the thinking row topmost in view on the windowed path', () => {
    const g = useGeometry();
    // Everything: 600 rows. Conversation: the 300 even seqs.
    render(<TranscriptPane {...props({ view: makeView(alternatingEvents(1, 600)) })} />);
    toggleFilter(); // to 'everything'
    g.flush();
    // Row 300 (seq 301, thinking) spans 300 * STRIDE ..; 20px of it is scrolled past.
    scrollReaderTo(g, 300 * STRIDE + 20);
    expect(topmostRowInView()).toBe(301);
    expect(screen.getByTestId('transcript-event:301').getAttribute('data-event-type')).toBe('thinking');
    const recorded = distanceFromTop(301);
    expect(recorded).toBe(-20);

    toggleFilter(); // back to 'conversation'
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    expect(screen.queryByTestId('transcript-event:301')).toBeNull();
    expect(distanceFromTop(302)).toBe(recorded);
  });

  it('holds the row topmost in view when a filter toggle takes the lane from unwindowed to windowed', () => {
    const g = useGeometry({ rowHeight: heightByType });
    // Conversation: 150 rows, unwindowed. Everything: 300, windowed.
    render(<TranscriptPane {...props({ view: makeView(alternatingEvents(1, 300)) })} />);
    g.flush();
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    // Rendered row 75 (seq 152) spans 75 * STRIDE ..; 20px of it is scrolled past.
    scrollReaderTo(g, 75 * STRIDE + 20);
    expect(topmostRowInView()).toBe(152);
    const recorded = distanceFromTop(152);
    expect(recorded).toBe(-20);

    toggleFilter(); // to 'everything'
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    expect(distanceFromTop(152)).toBe(recorded);
  });

  it('holds the row topmost in view when a filter toggle takes the lane from windowed to unwindowed', () => {
    const g = useGeometry({ rowHeight: heightByType });
    // Everything: 240 alternating and a tail of 6 (246 rows), windowed.
    // Conversation: 120 even seqs and the tail (126 rows), unwindowed.
    const events = [...alternatingEvents(1, 240), ...textEvents(241, 246)];
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    toggleFilter(); // to 'everything'
    g.flush();
    const el = container();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');

    // As above: 30px above the bottom, inside the bottom-pinned row (seq 241),
    // so nothing commits before the toggle.
    scrollReaderTo(g, el.scrollHeight - el.clientHeight - 30);
    expect(topmostRowInView()).toBe(241);
    const recorded = distanceFromTop(241);
    expect(recorded).toBe(-14);

    toggleFilter(); // back to 'conversation'
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    g.flush();

    expect(distanceFromTop(241)).toBe(recorded);
  });

  it('holds the row topmost in view when a row above it grows', () => {
    const heights = new Map<number, number>();
    const g = useGeometry({ rowHeight: (row) => heights.get(rowSeq(row)) ?? TRANSCRIPT_ROW_ESTIMATE_PX });
    render(<TranscriptPane {...props({ view: makeView(textEvents(1, 300)) })} />);
    g.flush();
    scrollReaderTo(g, 150 * STRIDE + 20);
    expect(topmostRowInView()).toBe(151);
    const recorded = distanceFromTop(151);
    expect(recorded).toBe(-20);
    // Seq 149 is rendered, wholly above the viewport.
    const above = distanceFromTop(149);
    expect(above).not.toBeNull();
    expect((above as number) + TRANSCRIPT_ROW_ESTIMATE_PX).toBeLessThanOrEqual(0);

    heights.set(149, TRANSCRIPT_ROW_ESTIMATE_PX + 100);
    g.flush();

    expect(distanceFromTop(151)).toBe(recorded);
  });

  it('keeps the top of the row topmost in view still when that row grows', () => {
    const heights = new Map<number, number>();
    const g = useGeometry({ rowHeight: (row) => heights.get(rowSeq(row)) ?? TRANSCRIPT_ROW_ESTIMATE_PX });
    render(<TranscriptPane {...props({ view: makeView(textEvents(1, 300)) })} />);
    g.flush();
    scrollReaderTo(g, 150 * STRIDE + 20);
    expect(topmostRowInView()).toBe(151);
    const recorded = distanceFromTop(151);
    expect(recorded).toBe(-20);

    heights.set(151, TRANSCRIPT_ROW_ESTIMATE_PX + 100);
    g.flush();

    expect(distanceFromTop(151)).toBe(recorded);
  });

  it('makes no scroll write that moves the position from the library when rows are measured or grow', () => {
    const heights = new Map<number, number>();
    const g = useGeometry({ rowHeight: (row) => heights.get(rowSeq(row)) ?? TRANSCRIPT_ROW_ESTIMATE_PX });
    render(<TranscriptPane {...props({ view: makeView(textEvents(1, 300)) })} />);
    g.flush();
    scrollReaderTo(g, 150 * STRIDE + 20);
    // Forward: the library skips its size-change compensation on a backward scroll.
    scrollReaderTo(g, 150 * STRIDE + 120);
    const above = distanceFromTop(149);
    expect(above).not.toBeNull();
    expect((above as number) + TRANSCRIPT_ROW_ESTIMATE_PX).toBeLessThanOrEqual(0);

    heights.set(149, TRANSCRIPT_ROW_ESTIMATE_PX + 100);
    g.flush();

    const calls = g.scrollToCalls();
    // The library's attach-time write is recorded: the recorder sees its writes.
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((call) => call.top !== call.before)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Row state and markup across a crossing of the threshold
// ---------------------------------------------------------------------------

/** The tool call whose disclosure the crossing tests expand. A conversation type, so both filter modes render it. */
const TOOL_SEQ = 2;

/** The disclosure's accessible name in either state, so a re-query finds it whether or not it kept its expansion. */
const TOOL_INPUT_DISCLOSURE = /^(Show|Hide) tool input$/;

/**
 * Seq 1 thinking, seq `TOOL_SEQ` a tool call, then seqs 3..300 alternating.
 * Conversation: the tool call and the 149 even seqs from 4 (150 rows,
 * unwindowed). Everything: 300 rows, windowed. The tool call is the first row
 * in one mode and the second in the other, so it is in the window whenever the
 * reader is at the top.
 */
function laneWithToolCallAtTop(): NormalizedEvent[] {
  return [
    makeEvent(1, { type: 'thinking', text: 'thought 1' }),
    makeEvent(TOOL_SEQ, {
      type: 'tool_use',
      toolUseId: 'toolu_read',
      name: 'Read',
      input: { file_path: 'notes.md' },
    }),
    ...alternatingEvents(3, 300),
  ];
}

describe('TranscriptPane windowing — row state and markup across a crossing', () => {
  it('keeps a tool disclosure expanded, focused and in the same row when a filter toggle takes the lane from unwindowed to windowed', () => {
    const g = useGeometry();
    render(<TranscriptPane {...props({ view: makeView(laneWithToolCallAtTop()) })} />);
    g.flush();
    // The reader at the top: not pinned, with the tool row in view.
    scrollReaderTo(g, 0);
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    const row = screen.getByTestId(`transcript-event:${TOOL_SEQ}`);
    const disclosure = screen.getByRole('button', { name: 'Show tool input' });
    fireEvent.click(disclosure);
    // A click event moves no focus on its own.
    disclosure.focus();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(disclosure);

    toggleFilter(); // to 'everything': 300 rows, windowed
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    const after = screen.getByRole('button', { name: TOOL_INPUT_DISCLOSURE });
    expect(after.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(after);
    expect(screen.getByTestId(`transcript-event:${TOOL_SEQ}`)).toBe(row);
  });

  it('keeps a tool disclosure expanded, focused and in the same row when a filter toggle takes the lane from windowed to unwindowed', () => {
    const g = useGeometry();
    render(<TranscriptPane {...props({ view: makeView(laneWithToolCallAtTop()) })} />);
    toggleFilter(); // to 'everything': 300 rows, windowed
    g.flush();
    // The reader at the top: not pinned, with the tool row in the window.
    scrollReaderTo(g, 0);
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    const row = screen.getByTestId(`transcript-event:${TOOL_SEQ}`);
    const disclosure = screen.getByRole('button', { name: 'Show tool input' });
    fireEvent.click(disclosure);
    // A click event moves no focus on its own.
    disclosure.focus();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(disclosure);

    toggleFilter(); // back to 'conversation': 150 rows, unwindowed
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    g.flush();

    const after = screen.getByRole('button', { name: TOOL_INPUT_DISCLOSURE });
    expect(after.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(after);
    expect(screen.getByTestId(`transcript-event:${TOOL_SEQ}`)).toBe(row);
  });

  it('leaves no style attribute on the events list or on any row when a filter toggle takes the lane from windowed to unwindowed', () => {
    const g = useGeometry();
    render(<TranscriptPane {...props({ view: makeView(laneWithToolCallAtTop()) })} />);
    toggleFilter(); // to 'everything': 300 rows, windowed, the reader pinned at the bottom
    g.flush();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    // The positive control: the windowed list and its rows carry inline styles.
    expect(eventsList().hasAttribute('style')).toBe(true);
    const windowedRows = renderedRows();
    expect(windowedRows.length).toBeGreaterThan(0);
    expect(windowedRows.filter((row) => !row.hasAttribute('style'))).toEqual([]);
    // A row the window holds that 'conversation' keeps, so the crossing reuses it.
    const kept = windowedRows.find((row) => row.getAttribute('data-event-type') === 'assistant_text');
    if (kept === undefined) throw new Error('no assistant_text row in the window before the toggle');

    toggleFilter(); // back to 'conversation': 150 rows, unwindowed
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    expect(screen.getByTestId(`transcript-event:${rowSeq(kept)}`)).toBe(kept);

    expect(eventsList().hasAttribute('style')).toBe(false);
    expect(renderedRows().filter((row) => row.hasAttribute('style'))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The reader's position on the first windowed render after a crossing
// ---------------------------------------------------------------------------

/** `count` events, seqs 1..count: `assistant_text` except a tool call at `toolSeq`. */
function textLaneWithToolCallAt(count: number, toolSeq: number): NormalizedEvent[] {
  return textEvents(1, count).map((event) =>
    event.seq === toolSeq
      ? makeEvent(toolSeq, {
          type: 'tool_use',
          toolUseId: 'toolu_read',
          name: 'Read',
          input: { file_path: 'notes.md' },
        })
      : event,
  );
}

/**
 * Seqs `1..count` as `alternatingEvents` gives them, odd seqs `thinking`, except
 * a tool call at the even `toolSeq`. 'conversation' renders the even seqs, so
 * the tool call is rendered row `toolSeq / 2 - 1` there; 'everything' renders
 * every seq, revealing a thinking row before each even one, and the tool call
 * is row `toolSeq - 1`.
 */
function alternatingLaneWithToolCallAt(count: number, toolSeq: number): NormalizedEvent[] {
  if (toolSeq % 2 !== 0) throw new Error(`the tool call's seq must be even to be rendered in 'conversation': ${toolSeq}`);
  return alternatingEvents(1, count).map((event) =>
    event.seq === toolSeq
      ? makeEvent(toolSeq, {
          type: 'tool_use',
          toolUseId: 'toolu_read',
          name: 'Read',
          input: { file_path: 'notes.md' },
        })
      : event,
  );
}

/** A row height below the estimate, for the crossing tests whose rows are all shorter than it. */
const SHORT_ROW = 40;

/**
 * The rows a window at offset 0 renders, all at the estimate: the rows a
 * `VIEWPORT` holds (any row starting above its bottom edge, so
 * `ceil(400 / 76)` = 6, indices 0..5) and `TRANSCRIPT_WINDOW_OVERSCAN` (10)
 * below them, so indices 0..15. A row at index 16 or later is outside it.
 */
const OFFSET_ZERO_WINDOW_ROWS = Math.ceil(VIEWPORT / STRIDE) + TRANSCRIPT_WINDOW_OVERSCAN;

describe('TranscriptPane windowing — the window at the reader on a crossing', () => {
  it('keeps a pinned reader at the bottom, with a tool disclosure in the last rows expanded, focused and in the same row, when a pushed event takes the lane past the threshold', () => {
    const g = useGeometry();
    // Seq 198 is a tool call: in the last viewport of a lane of 200, three rows from the end.
    const toolSeq = TRANSCRIPT_WINDOW_THRESHOLD - 2;
    const { rerender } = render(
      <TranscriptPane
        {...props({ view: makeView(textLaneWithToolCallAt(TRANSCRIPT_WINDOW_THRESHOLD, toolSeq)) })}
      />,
    );
    g.flush();
    const el = container();
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    // The reader pinned at the bottom.
    expect(el.scrollTop).toBe(el.scrollHeight);
    const row = screen.getByTestId(`transcript-event:${toolSeq}`);
    const disclosure = screen.getByRole('button', { name: 'Show tool input' });
    fireEvent.click(disclosure);
    // A click event moves no focus on its own.
    disclosure.focus();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(disclosure);

    // One pushed event: 201 rendered events, windowed.
    rerender(
      <TranscriptPane
        {...props({
          view: makeView([
            ...textLaneWithToolCallAt(TRANSCRIPT_WINDOW_THRESHOLD, toolSeq),
            ...textEvents(TRANSCRIPT_WINDOW_THRESHOLD + 1, TRANSCRIPT_WINDOW_THRESHOLD + 1),
          ]),
        })}
      />,
    );
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    const after = screen.getByRole('button', { name: TOOL_INPUT_DISCLOSURE });
    expect(after.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(after);
    expect(screen.getByTestId(`transcript-event:${toolSeq}`)).toBe(row);
    expect(el.scrollTop).toBe(el.scrollHeight);
  });

  it('keeps a tool disclosure in view expanded, focused and in the same row, and the row topmost in view at its distance, when a filter toggle takes the lane from unwindowed to windowed below the rows an offset-0 window renders', () => {
    const g = useGeometry();
    // The row topmost in view at index 24, 20px of it scrolled past, and the
    // tool call at index 25, fully in view below it: 24 >= 16, so both are
    // outside an offset-0 window.
    const topIndex = OFFSET_ZERO_WINDOW_ROWS + 8;
    const topSeq = topIndex + 1;
    const toolSeq = topSeq + 1;
    // Conversation: seqs 1..150, unwindowed. Everything: 150 thinking rows
    // after them too, 300 rows, windowed. The toggle adds no row above the
    // reader and every row is at the estimate, so the reader's row has the
    // same layout position on both paths.
    const events = [...textLaneWithToolCallAt(150, toolSeq), ...thinkingEvents(151, 300)];
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    g.flush();
    scrollReaderTo(g, topIndex * STRIDE + 20);
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    expect(topmostRowInView()).toBe(topSeq);
    const recorded = distanceFromTop(topSeq);
    expect(recorded).toBe(-20);
    const row = screen.getByTestId(`transcript-event:${toolSeq}`);
    const disclosure = screen.getByRole('button', { name: 'Show tool input' });
    fireEvent.click(disclosure);
    // A click event moves no focus on its own.
    disclosure.focus();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(disclosure);

    toggleFilter(); // to 'everything': 300 rows, windowed
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    const after = screen.getByRole('button', { name: TOOL_INPUT_DISCLOSURE });
    expect(after.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(after);
    expect(screen.getByTestId(`transcript-event:${toolSeq}`)).toBe(row);
    expect(distanceFromTop(topSeq)).toBe(recorded);
  });

  it('keeps a pinned reader at the bottom, with a tool disclosure in the last rows expanded, focused and in the same row, when a pushed event takes a lane of rows shorter than the estimate past the threshold', () => {
    const g = useGeometry({ rowHeight: () => SHORT_ROW });
    // Seq 198 is a tool call: in the last viewport of a lane of 200, three rows from the end.
    const toolSeq = TRANSCRIPT_WINDOW_THRESHOLD - 2;
    const { rerender } = render(
      <TranscriptPane
        {...props({ view: makeView(textLaneWithToolCallAt(TRANSCRIPT_WINDOW_THRESHOLD, toolSeq)) })}
      />,
    );
    g.flush();
    const el = container();
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    // The reader pinned at the bottom of 200 rows of 40 and the 199 gaps between them.
    expect(el.scrollHeight).toBe(TRANSCRIPT_WINDOW_THRESHOLD * (SHORT_ROW + TRANSCRIPT_ROW_GAP_PX) - TRANSCRIPT_ROW_GAP_PX);
    expect(el.scrollTop).toBe(el.scrollHeight);
    const row = screen.getByTestId(`transcript-event:${toolSeq}`);
    const disclosure = screen.getByRole('button', { name: 'Show tool input' });
    fireEvent.click(disclosure);
    // A click event moves no focus on its own.
    disclosure.focus();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(disclosure);

    // One pushed event: 201 rendered events, windowed. The pinned reader's
    // `scrollTop`, 10388, is row 136 of a layout at the estimate, far above
    // the tool call's row 197.
    rerender(
      <TranscriptPane
        {...props({
          view: makeView([
            ...textLaneWithToolCallAt(TRANSCRIPT_WINDOW_THRESHOLD, toolSeq),
            ...textEvents(TRANSCRIPT_WINDOW_THRESHOLD + 1, TRANSCRIPT_WINDOW_THRESHOLD + 1),
          ]),
        })}
      />,
    );
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    const after = screen.getByRole('button', { name: TOOL_INPUT_DISCLOSURE });
    expect(after.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(after);
    expect(screen.getByTestId(`transcript-event:${toolSeq}`)).toBe(row);
    expect(el.scrollTop).toBe(el.scrollHeight);
  });

  it('keeps a tool disclosure in view expanded, focused and in the same row, and the row topmost in view at its distance, when a filter toggle from unwindowed to windowed reveals rows above the reader', () => {
    const g = useGeometry();
    // Conversation: the 150 even seqs, unwindowed, with the tool call at seq
    // 60 as rendered row 29. Everything: 300 rows, windowed, revealing a
    // thinking row before every even seq: 29 above seq 58 and seq 59 between
    // it and the tool call.
    const toolSeq = 60;
    const topSeq = toolSeq - 2;
    render(<TranscriptPane {...props({ view: makeView(alternatingLaneWithToolCallAt(300, toolSeq)) })} />);
    g.flush();
    // Rendered row 28 (seq 58) spans 28 * STRIDE ..; 20px of it is scrolled
    // past, and the tool call below it is fully in view (56..120).
    scrollReaderTo(g, 28 * STRIDE + 20);
    expect(eventsList().hasAttribute('data-windowed')).toBe(false);
    expect(topmostRowInView()).toBe(topSeq);
    const recorded = distanceFromTop(topSeq);
    expect(recorded).toBe(-20);
    expect(distanceFromTop(toolSeq)).toBe(STRIDE - 20);
    const row = screen.getByTestId(`transcript-event:${toolSeq}`);
    const disclosure = screen.getByRole('button', { name: 'Show tool input' });
    fireEvent.click(disclosure);
    // A click event moves no focus on its own.
    disclosure.focus();
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(disclosure);

    // To 'everything': seq 58 becomes row 57 and the tool call row 59, while
    // the reader's `scrollTop`, 28 * 76 + 20 = 2148, is still row 28 of the new
    // layout, whose window ends well above row 57.
    toggleFilter();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    g.flush();

    const after = screen.getByRole('button', { name: TOOL_INPUT_DISCLOSURE });
    expect(after.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(after);
    expect(screen.getByTestId(`transcript-event:${toolSeq}`)).toBe(row);
    expect(distanceFromTop(topSeq)).toBe(recorded);
  });
});

// ---------------------------------------------------------------------------
// Load earlier focus on the windowed path
// ---------------------------------------------------------------------------

describe('TranscriptPane windowing — Load earlier and focus', () => {
  it('moves focus to the scroll container when the focused Load earlier control stops rendering on the windowed path', () => {
    const g = useGeometry();
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(301, 600)) })} />,
    );
    g.flush();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    const button = screen.getByRole('button', { name: 'Load earlier events' });
    button.focus();
    expect(document.activeElement).toBe(button);

    // The last page: older events, and nothing further to load.
    rerender(<TranscriptPane {...props({ hasMore: false, view: makeView(textEvents(201, 600)) })} />);
    g.flush();

    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    expect(screen.queryByTestId('transcript-load-more')).toBeNull();
    expect(document.activeElement).toBe(container());
  });

  it('keeps focus on the same Load earlier element across a page that leaves hasMore true on the windowed path', () => {
    const g = useGeometry();
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(301, 600)) })} />,
    );
    g.flush();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    const button = screen.getByRole('button', { name: 'Load earlier events' });
    button.focus();
    expect(document.activeElement).toBe(button);

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(201, 600)) })} />);
    g.flush();

    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    expect(screen.getByTestId('transcript-load-more')).toBe(button);
    expect(document.activeElement).toBe(button);
  });
});

// ---------------------------------------------------------------------------
// Absence on the windowed path
// ---------------------------------------------------------------------------

describe('TranscriptPane windowing — absence is a state', () => {
  it('holds nothing and does not throw when the filter hides the anchor row and every row after it on the windowed path', () => {
    const g = useGeometry();
    // Everything: 300 rows, the last 50 thinking. Conversation: the first 250.
    const events = [...textEvents(1, 250), ...thinkingEvents(251, 300)];
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    toggleFilter(); // to 'everything'
    g.flush();
    // Row 270 (seq 271, thinking) spans 270 * STRIDE ..; 20px of it is scrolled past.
    scrollReaderTo(g, 270 * STRIDE + 20);
    expect(topmostRowInView()).toBe(271);
    const el = container();
    const before = el.scrollTop;

    toggleFilter(); // back to 'conversation': no rendered event at or after seq 271

    expect(el.scrollTop).toBe(before);
    expect(screen.getByTestId('transcript-primary')).toBeTruthy();
    expect(eventsList().getAttribute('data-windowed')).toBe('true');
    expect(renderedRows().length).toBeGreaterThan(0);
  });
});
