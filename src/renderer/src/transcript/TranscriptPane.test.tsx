// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EventPayload, EventType, NormalizedEvent } from '@shared/contracts/events';

import type { TranscriptPaneProps } from '../contracts/renderer-view';
import { TranscriptPane } from './TranscriptPane';
import {
  makeCalf,
  makeDispatchEvent,
  makeEvent,
  makeLane,
  makeView,
  stubRowDerivedScrollGeometry,
  stubScrollGeometry,
} from './test-fixtures';

afterEach(cleanup);

const noop = () => undefined;

/**
 * The pane now DEFAULTS to the conversation (`transcript-filter.ts`), so the
 * suites below that are about "every EventType renders" have to say which mode
 * they mean. Expanding the filter is what "everything renders" means now, and
 * `TranscriptPane.filter.test.tsx` is what proves the default hides the
 * plumbing in the first place.
 */
function showEverything(pane: 'primary' | 'split' = 'primary'): void {
  fireEvent.click(screen.getByTestId(`transcript-filter:${pane}`));
}

const matriarch = makeLane();
const calf1 = makeCalf('lane-calf-1');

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

// ---------------------------------------------------------------------------
// AC4 — every EventType renders, in seq order, one element per event
// ---------------------------------------------------------------------------

describe('TranscriptPane — event stream (AC4)', () => {
  it('renders events in ascending seq order with one testid per event', () => {
    const events = [
      makeEvent(1, { type: 'user_message', text: 'first' }),
      makeEvent(2, { type: 'assistant_text', text: 'second' }),
      makeEvent(3, { type: 'thinking', text: 'third' }),
    ];
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    showEverything();

    const rendered = screen.getAllByTestId(/^transcript-event:/);
    expect(rendered.map((el) => el.getAttribute('data-testid'))).toEqual([
      'transcript-event:1',
      'transcript-event:2',
      'transcript-event:3',
    ]);
  });

  it('has a rendering for every member of the frozen EventType union', () => {
    // One payload per member. If the union grows, this object stops
    // type-checking, which is the point — a new EventType cannot slip through
    // unrendered.
    const payloads: Record<EventType, EventPayload> = {
      user_message: { type: 'user_message', text: 'hello from the user' },
      assistant_text: { type: 'assistant_text', text: 'hello from claude' },
      thinking: { type: 'thinking', text: 'pondering' },
      tool_use: { type: 'tool_use', toolUseId: 'toolu_a', name: 'Read', input: { path: 'x' } },
      tool_result: { type: 'tool_result', toolUseId: 'toolu_a', isError: false, content: 'ok' },
      lane_opened: { type: 'lane_opened', lane: makeCalf('lane-calf-x') },
      lane_closed: { type: 'lane_closed', laneId: 'lane-calf-x', status: 'done' },
      permission_request: {
        type: 'permission_request',
        requestId: 'req-1',
        toolName: 'Bash',
        input: { command: 'ls' },
        toolUseId: 'toolu_b',
      },
      permission_decision: { type: 'permission_decision', requestId: 'req-1', decision: 'allow' },
      system: { type: 'system', subtype: 'task_progress', data: { pct: 50 } },
      error: { type: 'error', message: 'the process died', exitCode: 137 },
      malformed: { type: 'malformed', rawLine: '{not json', parseError: 'Unexpected token' },
    };

    const events = Object.values(payloads).map((payload, i) => makeEvent(i + 1, payload));
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    // Spec 5.2 requires every member to remain RENDERABLE; the toggle is what
    // makes that true, so this suite asserts it in 'everything' mode.
    showEverything();

    // Every event produced exactly one element, and none of them is empty.
    const rendered = screen.getAllByTestId(/^transcript-event:/);
    expect(rendered).toHaveLength(events.length);
    for (const el of rendered) {
      expect(el.textContent?.trim().length ?? 0).toBeGreaterThan(0);
    }

    // The two the spec singles out.
    const malformed = screen.getByTestId(`transcript-event:${events.length}`);
    expect(malformed.getAttribute('data-event-type')).toBe('malformed');
    expect(malformed.textContent).toContain('{not json');

    const errorEl = screen.getByTestId(`transcript-event:${events.length - 1}`);
    expect(errorEl.textContent).toContain('the process died');
    expect(errorEl.textContent).toContain('Exit code 137');
  });

  it('renders a malformed line visibly rather than skipping it', () => {
    const events = [
      makeEvent(1, { type: 'assistant_text', text: 'before' }),
      makeEvent(2, { type: 'malformed', rawLine: '<<<garbage>>>', parseError: 'bad json' }),
      makeEvent(3, { type: 'assistant_text', text: 'after' }),
    ];
    render(<TranscriptPane {...props({ view: makeView(events) })} />);
    expect(screen.getAllByTestId(/^transcript-event:/)).toHaveLength(3);
    expect(screen.getByText('<<<garbage>>>')).toBeTruthy();
  });

  it('omits the exit code when the error carries none', () => {
    render(
      <TranscriptPane
        {...props({
          view: makeView([makeEvent(1, { type: 'error', message: 'boom', exitCode: null })]),
        })}
      />,
    );
    expect(screen.getByTestId('transcript-event:1').textContent).not.toContain('Exit code');
  });
});

// ---------------------------------------------------------------------------
// AC5 — append without re-mount; auto-scroll only when already at the bottom
// ---------------------------------------------------------------------------

describe('TranscriptPane — live append (AC5)', () => {
  function scrollContainer(): HTMLElement {
    return screen.getByTestId('transcript-scroll-primary');
  }

  it('does not re-mount existing event elements when a new one is appended', () => {
    const base: NormalizedEvent[] = [
      makeEvent(1, { type: 'assistant_text', text: 'one' }),
      makeEvent(2, { type: 'assistant_text', text: 'two' }),
    ];
    const { rerender } = render(<TranscriptPane {...props({ view: makeView(base) })} />);

    const firstBefore = screen.getByTestId('transcript-event:1');
    const secondBefore = screen.getByTestId('transcript-event:2');

    const appended = [...base, makeEvent(3, { type: 'assistant_text', text: 'three' })];
    rerender(<TranscriptPane {...props({ view: makeView(appended) })} />);

    // Same DOM nodes — React reused them rather than tearing the list down.
    expect(screen.getByTestId('transcript-event:1')).toBe(firstBefore);
    expect(screen.getByTestId('transcript-event:2')).toBe(secondBefore);
    // And the new one landed at the bottom.
    const ids = screen.getAllByTestId(/^transcript-event:/).map((el) => el.textContent);
    expect(ids.at(-1)).toContain('three');
  });

  it('follows new events for a reader who is already at the bottom', () => {
    const base = [makeEvent(1, { type: 'assistant_text', text: 'one' })];
    const { rerender } = render(<TranscriptPane {...props({ view: makeView(base) })} />);

    const el = scrollContainer();
    stubScrollGeometry(el, { scrollHeight: 1000, clientHeight: 100 });
    el.scrollTop = 900; // pinned to the bottom
    fireEvent.scroll(el);

    rerender(
      <TranscriptPane
        {...props({ view: makeView([...base, makeEvent(2, { type: 'assistant_text', text: 'two' })]) })}
      />,
    );

    expect(el.scrollTop).toBe(1000);
  });

  it('does NOT yank a scrolled-up reader down when an event arrives', () => {
    const base = [makeEvent(1, { type: 'assistant_text', text: 'one' })];
    const { rerender } = render(<TranscriptPane {...props({ view: makeView(base) })} />);

    const el = scrollContainer();
    stubScrollGeometry(el, { scrollHeight: 1000, clientHeight: 100 });
    el.scrollTop = 0; // reading history near the top
    fireEvent.scroll(el);

    rerender(
      <TranscriptPane
        {...props({ view: makeView([...base, makeEvent(2, { type: 'assistant_text', text: 'two' })]) })}
      />,
    );

    expect(el.scrollTop).toBe(0);
    // The event still arrived; it just did not steal the viewport.
    expect(screen.getByTestId('transcript-event:2')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// AC6 — backfill
// ---------------------------------------------------------------------------

describe('TranscriptPane — backfill affordance (AC6)', () => {
  it('is hidden when hasMore is false', () => {
    render(<TranscriptPane {...props({ hasMore: false, view: makeView([]) })} />);
    expect(screen.queryByTestId('transcript-load-more')).toBeNull();
  });

  it('calls onLoadMore when shown and activated', () => {
    const onLoadMore = vi.fn();
    render(<TranscriptPane {...props({ hasMore: true, onLoadMore })} />);
    fireEvent.click(screen.getByTestId('transcript-load-more'));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('shows no error for a page shorter than requested — only hasMore ends paging', () => {
    // A short page: two events back, hasMore still true. Nothing about the page
    // length is rendered, and nothing has role="alert".
    render(
      <TranscriptPane
        {...props({
          hasMore: true,
          view: makeView([
            makeEvent(1, { type: 'assistant_text', text: 'one' }),
            makeEvent(2, { type: 'assistant_text', text: 'two' }),
          ]),
        })}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('transcript-load-more')).toBeTruthy();
  });

  it('renders the control before the first event, above the oldest loaded one', () => {
    render(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 20)) })} />);
    const button = screen.getByTestId('transcript-load-more');
    const rows = screen.getAllByTestId(/^transcript-event:/);
    const firstRow = rows.at(0);
    if (firstRow === undefined) throw new Error('no transcript-event row rendered');
    expect(firstRow.getAttribute('data-testid')).toBe('transcript-event:11');

    expect(button.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('renders the control before the empty-state line when the lane has no rendered events', () => {
    render(<TranscriptPane {...props({ hasMore: true, view: makeView([]) })} />);
    const button = screen.getByTestId('transcript-load-more');
    const empty = screen.getByText('No events in this lane yet.');

    expect(button.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("is a button named 'Load earlier events' when hasMore is true", () => {
    render(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 20)) })} />);
    const button = screen.getByRole('button', { name: 'Load earlier events' });
    expect(button.getAttribute('data-testid')).toBe('transcript-load-more');
  });

  it('surfaces a real transcript error, distinct from a short page', () => {
    render(
      <TranscriptPane
        {...props({
          view: makeView([], { phase: 'error', error: { code: 'INTERNAL', message: 'read failed' } }),
        })}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('read failed');
  });
});

// ---------------------------------------------------------------------------
// Load earlier events — the reader keeps their place
// ---------------------------------------------------------------------------

describe('TranscriptPane — Load earlier events keeps the reader in place', () => {
  const ROW = 50;
  const VIEWPORT = 100;
  /**
   * Where the scroll container's own rect sits in the window. Not 0, so a pane
   * that forgot to subtract the container's top from a row's top would be off
   * by this much.
   */
  const CONTAINER_TOP = 40;

  let rectSpy: { mockRestore(): void } | null = null;
  afterEach(() => {
    rectSpy?.mockRestore();
    rectSpy = null;
  });

  /**
   * How many times `getBoundingClientRect` has been called on a child of the
   * events `<ol>` since `stubRowRects` installed the stub or a test last set it
   * to 0. The test's own probes (`distanceFromTop`, `topmostRowInView`) count
   * too, so a test resets it just before the step it measures.
   */
  let rowRectReads = 0;

  function rectAt(top: number, height: number): DOMRect {
    return {
      x: 0,
      y: top,
      top,
      bottom: top + height,
      left: 0,
      right: 0,
      width: 0,
      height,
      toJSON: () => ({}),
    };
  }

  /**
   * jsdom performs no layout, so `getBoundingClientRect` reports zeros. This
   * gives the scroll container a rect at the fixed `CONTAINER_TOP`, and each
   * child of the events `<ol>` (a direct child of the container) a rect whose
   * top is its index among those children times `ROW`, less the container's
   * LIVE `scrollTop` — so a row's position on screen moves with what the pane
   * rendered and with every `scrollTop` it writes, matching the row-derived
   * `scrollHeight`. Everything else keeps jsdom's own answer.
   */
  function stubRowRects(el: HTMLElement): void {
    const original = Element.prototype.getBoundingClientRect;
    rowRectReads = 0;
    rectSpy = vi
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: Element): DOMRect {
        if (this === el) return rectAt(CONTAINER_TOP, VIEWPORT);
        const list = this.parentElement;
        if (list !== null && list.tagName === 'OL' && list.parentElement === el) {
          const index = Array.prototype.indexOf.call(list.children, this);
          rowRectReads += 1;
          return rectAt(CONTAINER_TOP + index * ROW - el.scrollTop, ROW);
        }
        return original.call(this);
      });
  }

  /**
   * Mount with `events`, then give the scroll container geometry whose
   * `scrollHeight` is the rendered event rows times `ROW`, read live — so the
   * height a prepend inserts comes from what the pane rendered, never from the
   * test — and give each rendered row a position derived the same way.
   * `renderedRows` is how many of `events` the pane's default filter renders.
   */
  function mountWithRowGeometry(events: NormalizedEvent[], renderedRows = events.length) {
    const utils = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(events) })} />,
    );
    const el = screen.getByTestId('transcript-scroll-primary');
    stubRowDerivedScrollGeometry(el, { rowHeight: ROW, clientHeight: VIEWPORT });
    stubRowRects(el);
    // The geometry follows the content: this is what makes the assertions
    // below about the PANE's arithmetic rather than the test's.
    expect(el.scrollHeight).toBe(renderedRows * ROW);
    return { ...utils, el };
  }

  /** The row's top minus the scroll container's top, as the stubbed rects report them. */
  function distanceFromTop(el: HTMLElement, seq: number): number {
    const row = screen.getByTestId(`transcript-event:${seq}`);
    return row.getBoundingClientRect().top - el.getBoundingClientRect().top;
  }

  /** The testid of the first event row whose bottom edge is below the container's top. */
  function topmostRowInView(el: HTMLElement): string | null {
    const containerTop = el.getBoundingClientRect().top;
    for (const row of screen.getAllByTestId(/^transcript-event:/)) {
      if (row.getBoundingClientRect().bottom > containerTop) return row.getAttribute('data-testid');
    }
    return null;
  }

  /** Seq 1..`to`: odd seqs are `thinking` (hidden in 'conversation'), even ones `assistant_text`. */
  function alternatingEvents(to: number): NormalizedEvent[] {
    const events: NormalizedEvent[] = [];
    for (let seq = 1; seq <= to; seq += 1) {
      events.push(
        seq % 2 === 1
          ? makeEvent(seq, { type: 'thinking', text: `thought ${seq}` })
          : makeEvent(seq, { type: 'assistant_text', text: `event ${seq}` }),
      );
    }
    return events;
  }

  it('grows scrollTop by exactly the height of the prepended rows for a reader who is not pinned', () => {
    const { el, rerender } = mountWithRowGeometry(textEvents(11, 20));
    el.scrollTop = 200; // reading in the middle: 500 - 200 - 100 = 200 from the bottom
    fireEvent.scroll(el);
    const before = el.scrollTop;

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(1, 20)) })} />);

    expect(el.scrollHeight).toBe(20 * ROW);
    expect(el.scrollTop - before).toBe(10 * ROW);
  });

  it('leaves scrollTop unchanged when an event is appended for a reader who is not pinned', () => {
    const { el, rerender } = mountWithRowGeometry(textEvents(11, 20));
    el.scrollTop = 200;
    fireEvent.scroll(el);

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 21)) })} />);

    expect(el.scrollHeight).toBe(11 * ROW);
    expect(el.scrollTop).toBe(200);
  });

  it('keeps a pinned reader at the bottom when older events are prepended', () => {
    const { el, rerender } = mountWithRowGeometry(textEvents(11, 20));
    el.scrollTop = 10 * ROW - VIEWPORT; // pinned: nothing left below the viewport
    fireEvent.scroll(el);

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(1, 20)) })} />);

    expect(el.scrollHeight).toBe(20 * ROW);
    expect(el.scrollTop).toBe(el.scrollHeight);
  });

  it('makes no prepend adjustment when the pane switches to a lane whose events start lower', () => {
    const { el, rerender } = mountWithRowGeometry(textEvents(11, 20));
    el.scrollTop = 200;
    fireEvent.scroll(el);

    rerender(
      <TranscriptPane
        {...props({
          hasMore: true,
          lane: makeCalf('lane-calf-1'),
          view: makeView(textEvents(1, 20), { laneId: 'lane-calf-1' }),
        })}
      />,
    );

    expect(el.scrollHeight).toBe(20 * ROW);
    expect(el.scrollTop).toBe(200);
  });

  it('keeps the row topmost in view at its distance from the top when one rerender prepends 10 rows and appends 1, for a reader who is not pinned', () => {
    const { el, rerender } = mountWithRowGeometry(textEvents(11, 20));
    el.scrollTop = 220; // 500 - 220 - 100 = 180 from the bottom
    fireEvent.scroll(el);
    expect(topmostRowInView(el)).toBe('transcript-event:15');
    const before = distanceFromTop(el, 15);
    expect(before).toBe(-20);

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(1, 21)) })} />);

    expect(el.scrollHeight).toBe(21 * ROW);
    expect(distanceFromTop(el, 15)).toBe(before);
  });

  it('keeps the row topmost in view at its distance from the top when the filter toggles from the conversation to everything', () => {
    // 'conversation' (the default) renders only the even seqs: 10 rows.
    const { el } = mountWithRowGeometry(alternatingEvents(20), 10);
    el.scrollTop = 220; // 500 - 220 - 100 = 180 from the bottom
    fireEvent.scroll(el);
    expect(topmostRowInView(el)).toBe('transcript-event:10');
    const before = distanceFromTop(el, 10);
    expect(before).toBe(-20);

    fireEvent.click(screen.getByTestId('transcript-filter:primary'));

    expect(el.scrollHeight).toBe(20 * ROW);
    expect(distanceFromTop(el, 10)).toBe(before);
  });

  it('holds the next rendered row at the recorded distance when the filter toggles back to the conversation and hides the thinking row topmost in view', () => {
    const { el } = mountWithRowGeometry(alternatingEvents(20), 10);
    fireEvent.click(screen.getByTestId('transcript-filter:primary')); // to 'everything'
    expect(el.scrollHeight).toBe(20 * ROW);
    el.scrollTop = 320; // 1000 - 320 - 100 = 580 from the bottom
    fireEvent.scroll(el);
    expect(topmostRowInView(el)).toBe('transcript-event:7');
    expect(screen.getByTestId('transcript-event:7').getAttribute('data-event-type')).toBe('thinking');
    const recorded = distanceFromTop(el, 7);
    expect(recorded).toBe(-20);

    fireEvent.click(screen.getByTestId('transcript-filter:primary')); // back to 'conversation'

    expect(screen.queryByTestId('transcript-event:7')).toBeNull();
    expect(el.scrollHeight).toBe(10 * ROW);
    expect(distanceFromTop(el, 8)).toBe(recorded);
  });

  /**
   * Mount the default 'conversation' over `alternatingEvents(20)` (10 rows: seq
   * 2j at index j - 1), scroll a reader who is not pinned to `scrollTop`, check
   * that row `seq` is topmost in view at `distance`, then toggle to 'everything',
   * which puts a thinking row between every pair of rendered rows, and check
   * `seq` is back at `distance`. Rows above and below `seq` move by different
   * amounts under that toggle, so a neighbouring row recorded in its place would
   * leave `seq` 50px off.
   */
  function expectTopmostRowHeldAcrossRevealingToggle(scrollTop: number, seq: number, distance: number): void {
    const { el } = mountWithRowGeometry(alternatingEvents(20), 10);
    el.scrollTop = scrollTop;
    fireEvent.scroll(el);
    expect(topmostRowInView(el)).toBe(`transcript-event:${seq}`);
    expect(distanceFromTop(el, seq)).toBe(distance);

    fireEvent.click(screen.getByTestId('transcript-filter:primary')); // to 'everything'

    expect(el.scrollHeight).toBe(20 * ROW);
    expect(distanceFromTop(el, seq)).toBe(distance);
  }

  it('holds the first row when the reader is at the very top and the filter reveals rows', () => {
    expectTopmostRowHeldAcrossRevealingToggle(0, 2, 0);
  });

  it('holds a row partly scrolled past when the filter reveals rows', () => {
    // Row 2 (seq 6) spans 100..150 of the content: 30px of it is scrolled past.
    expectTopmostRowHeldAcrossRevealingToggle(130, 6, -30);
  });

  it('holds the next row, not the one whose bottom edge exactly meets the container top, when the filter reveals rows', () => {
    // Row 2 (seq 6) spans 100..150: its bottom sits exactly on the container's
    // top, so nothing of it is in view and row 3 (seq 8) is topmost, flush.
    expectTopmostRowHeldAcrossRevealingToggle(150, 8, 0);
  });

  it('holds the deepest row a reader who is not pinned can have topmost when the filter reveals rows', () => {
    // 500px of rows in a 100px view: pinned once 500 - scrollTop - 100 <= 24,
    // so 375 is the deepest whole-pixel scrollTop that is not pinned. Row 7
    // (seq 16) spans 350..400 and is topmost; row 8 is topmost only from 400.
    expectTopmostRowHeldAcrossRevealingToggle(375, 16, -25);
  });

  it('records the anchor on the scroll event that takes a pinned reader off the bottom', () => {
    const { el } = mountWithRowGeometry(alternatingEvents(20), 10);
    el.scrollTop = 10 * ROW - VIEWPORT; // pinned: nothing left below the viewport
    fireEvent.scroll(el);
    el.scrollTop = 220; // 500 - 220 - 100 = 180 from the bottom
    fireEvent.scroll(el);
    expect(topmostRowInView(el)).toBe('transcript-event:10');
    expect(distanceFromTop(el, 10)).toBe(-20);

    fireEvent.click(screen.getByTestId('transcript-filter:primary')); // to 'everything'

    expect(el.scrollHeight).toBe(20 * ROW);
    expect(distanceFromTop(el, 10)).toBe(-20);
  });

  it('reads the geometry of at most ceil(log2 N) + 2 rows to find the topmost row in view past the middle of a long list', () => {
    const { el } = mountWithRowGeometry(textEvents(1, 128));
    const rendered = screen.getAllByTestId(/^transcript-event:/).length;
    expect(rendered).toBe(128);
    // 6400 - 5020 - 100 = 1280 from the bottom: not pinned. Row 100 (seq 101)
    // spans 5000..5050 of the content, so it is topmost, 20px scrolled past.
    el.scrollTop = 5020;
    rowRectReads = 0;
    fireEvent.scroll(el);
    const reads = rowRectReads;

    expect(topmostRowInView(el)).toBe('transcript-event:101');
    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThanOrEqual(Math.ceil(Math.log2(rendered)) + 2);
  });

  it('reads no row geometry for a pinned reader, on its scroll event or on the commit that appends an event', () => {
    const { el, rerender } = mountWithRowGeometry(textEvents(11, 20));
    el.scrollTop = 10 * ROW - VIEWPORT; // pinned: nothing left below the viewport
    rowRectReads = 0;
    fireEvent.scroll(el);
    const onScroll = rowRectReads;
    rowRectReads = 0;

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 21)) })} />);
    const onCommit = rowRectReads;

    expect({ onScroll, onCommit }).toEqual({ onScroll: 0, onCommit: 0 });
    expect(el.scrollHeight).toBe(11 * ROW);
    expect(el.scrollTop).toBe(el.scrollHeight); // still following the bottom
  });
});

// ---------------------------------------------------------------------------
// Load earlier events — focus
// ---------------------------------------------------------------------------

describe('TranscriptPane — Load earlier events and focus', () => {
  it('moves focus to the scroll container when the focused control stops rendering', () => {
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 20)) })} />,
    );
    const button = screen.getByRole('button', { name: 'Load earlier events' });
    button.focus();
    expect(document.activeElement).toBe(button);

    // The last page came back: older events, and nothing further to load.
    rerender(<TranscriptPane {...props({ hasMore: false, view: makeView(textEvents(1, 20)) })} />);

    expect(screen.queryByTestId('transcript-load-more')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('transcript-scroll-primary'));
  });

  it('leaves focus where it is when the control stops rendering while something else holds it', () => {
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 20)) })} />,
    );
    const heading = screen.getByRole('heading', { name: 'Matriarch' });
    heading.focus();
    expect(document.activeElement).toBe(heading);

    rerender(<TranscriptPane {...props({ hasMore: false, view: makeView(textEvents(1, 20)) })} />);

    expect(screen.queryByTestId('transcript-load-more')).toBeNull();
    expect(document.activeElement).toBe(heading);
  });

  it('keeps focus on the same control element across a page that leaves hasMore true', () => {
    const { rerender } = render(
      <TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(11, 20)) })} />,
    );
    const button = screen.getByRole('button', { name: 'Load earlier events' });
    button.focus();
    expect(document.activeElement).toBe(button);

    rerender(<TranscriptPane {...props({ hasMore: true, view: makeView(textEvents(1, 20)) })} />);

    expect(document.activeElement).toBe(button);
    expect(screen.getByTestId('transcript-load-more')).toBe(button);
  });
});

// ---------------------------------------------------------------------------
// AC7 / AC8 — the dispatch card, in place, detected by the field not the name
// ---------------------------------------------------------------------------

describe('TranscriptPane — inline dispatch card (AC7, AC8)', () => {
  it('renders the card at the position in the transcript where the dispatch fired', () => {
    const events = [
      makeEvent(1, { type: 'assistant_text', text: 'about to dispatch' }),
      makeDispatchEvent(2, 'Agent', 'lane-calf-1'),
      makeEvent(3, { type: 'assistant_text', text: 'dispatched' }),
      makeEvent(4, { type: 'assistant_text', text: 'after' }),
    ];
    render(<TranscriptPane {...props({ view: makeView(events), lanes: [matriarch, calf1] })} />);

    const dispatchEventEl = screen.getByTestId('transcript-event:2');
    expect(within(dispatchEventEl).getByTestId('dispatch-card')).toBeTruthy();

    // Position: it is the second of four event elements, in place, not hoisted.
    const all = screen.getAllByTestId(/^transcript-event:/);
    expect(all[1]).toBe(dispatchEventEl);
    expect(all).toHaveLength(4);
  });

  it("renders a card for name 'Agent' AND for name 'Task' — detection is by dispatchedLaneId", () => {
    // THE SILENT-FAILURE MODE THIS TEST EXISTS FOR. The dispatch tool is
    // `Agent` on CLI 2.1.235 and `Task` on older ones. A renderer that checks
    // the NAME against either one alone renders zero cards on the other CLI,
    // with no error anywhere.
    const events = [
      makeDispatchEvent(1, 'Agent', 'lane-calf-a'),
      makeDispatchEvent(2, 'Task', 'lane-calf-b'),
      // And a tool_use that is NOT a dispatch, even though it exists alongside
      // them: no `dispatchedLaneId`, so no card.
      makeEvent(3, { type: 'tool_use', toolUseId: 'toolu_3', name: 'Agent', input: {} }),
    ];
    render(
      <TranscriptPane
        {...props({
          view: makeView(events),
          lanes: [matriarch, makeCalf('lane-calf-a'), makeCalf('lane-calf-b')],
        })}
      />,
    );

    expect(screen.getAllByTestId('dispatch-card')).toHaveLength(2);
    expect(within(screen.getByTestId('transcript-event:1')).getByTestId('dispatch-card')).toBeTruthy();
    expect(within(screen.getByTestId('transcript-event:2')).getByTestId('dispatch-card')).toBeTruthy();
    expect(within(screen.getByTestId('transcript-event:3')).queryByTestId('dispatch-card')).toBeNull();
  });

  it('lists one row per opened lane and jumps to that lane on click', () => {
    const events = [makeDispatchEvent(1, 'Agent', 'lane-calf-1')];
    const onJumpToLane = vi.fn();
    render(
      <TranscriptPane
        {...props({ view: makeView(events), lanes: [matriarch, calf1], onJumpToLane })}
      />,
    );

    const rows = screen.getAllByTestId('dispatch-card-agent');
    expect(rows).toHaveLength(1);
    fireEvent.click(rows[0]!);
    expect(onJumpToLane).toHaveBeenCalledWith('lane-calf-1');
  });

  /**
   * THE REGRESSION THIS TEST EXISTS FOR - and the one the old fixtures hid.
   *
   * A real Matriarch stream contains the dispatching `tool_use` and NEVER the
   * Calf's `lane_opened`: `store.ts` buckets events by `event.laneId`, and
   * `lane-router.ts` `materialize()` stamps that `lane_opened` with the Calf's
   * OWN laneId. Every event below therefore carries `laneId: 'lane-matriarch'`,
   * asserted outright so the fixture cannot drift back.
   *
   * A pane that derives its lane index from `view.events` renders zero rows
   * here. A pane fed the registry renders the rows, each with its CURRENT
   * status - which no event in this stream could have supplied.
   */
  it('renders per-agent rows from the lane registry when the stream has NO lane_opened', () => {
    const events = [
      makeEvent(1, { type: 'user_message', text: 'review this' }),
      makeDispatchEvent(2, 'Agent', 'lane-calf-1'),
      makeDispatchEvent(3, 'Agent', 'lane-calf-2'),
      makeEvent(4, { type: 'assistant_text', text: 'dispatched two reviewers' }),
    ];

    // The producer's reality: no event here belongs to any lane but the
    // Matriarch, and nothing in the stream mentions a Calf lane opening.
    for (const event of events) expect(event.laneId).toBe('lane-matriarch');
    expect(events.some((event) => event.payload.type === 'lane_opened')).toBe(false);

    const onJumpToLane = vi.fn();
    render(
      <TranscriptPane
        {...props({
          view: makeView(events),
          lanes: [
            matriarch,
            makeCalf('lane-calf-1', { subagentType: 'reviewer', status: 'running' }),
            makeCalf('lane-calf-2', { subagentType: 'tester', status: 'done' }),
          ],
          onJumpToLane,
        })}
      />,
    );

    const firstCard = screen.getByTestId('transcript-event:2');
    const firstRows = within(firstCard).getAllByTestId('dispatch-card-agent');
    expect(firstRows).toHaveLength(1);
    expect(firstRows[0]!.getAttribute('data-lane-id')).toBe('lane-calf-1');
    expect(firstRows[0]!.textContent).toContain('Running');

    const secondCard = screen.getByTestId('transcript-event:3');
    const secondRows = within(secondCard).getAllByTestId('dispatch-card-agent');
    expect(secondRows).toHaveLength(1);
    expect(secondRows[0]!.getAttribute('data-lane-id')).toBe('lane-calf-2');
    expect(secondRows[0]!.textContent).toContain('Done');

    fireEvent.click(secondRows[0]!);
    expect(onJumpToLane).toHaveBeenCalledWith('lane-calf-2');
  });

  it('still degrades to count-only when the registry has not caught up yet', () => {
    const events = [makeDispatchEvent(1, 'Agent', 'lane-calf-1')];
    render(<TranscriptPane {...props({ view: makeView(events), lanes: [matriarch] })} />);
    const card = screen.getByTestId('dispatch-card');
    expect(card).toBeTruthy();
    expect(within(card).queryByTestId('dispatch-card-agent')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AC9 — both routing modes through the same component
// ---------------------------------------------------------------------------

describe('TranscriptPane — routing mode (AC9)', () => {
  const events = [makeDispatchEvent(1, 'Agent', 'lane-calf-1')];
  const registry = [matriarch, calf1];

  it("renders per-agent rows in 'lanes' mode and count-only in 'inline' mode", () => {
    const { unmount } = render(
      <TranscriptPane
        {...props({ view: makeView(events), lanes: registry, routingMode: 'lanes' })}
      />,
    );
    expect(screen.getByTestId('dispatch-card').textContent).toContain('dispatched 1 agents');
    expect(screen.getAllByTestId('dispatch-card-agent')).toHaveLength(1);
    unmount();

    render(
      <TranscriptPane
        {...props({ view: makeView(events), lanes: registry, routingMode: 'inline' })}
      />,
    );
    // Still present — it does not disappear.
    const card = screen.getByTestId('dispatch-card');
    expect(card.textContent).toContain('dispatched 1 agents');
    expect(screen.queryByTestId('dispatch-card-agent')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AC10 — the pinned split pane
// ---------------------------------------------------------------------------

describe('TranscriptPane — split pane (AC10)', () => {
  it('uses the split testid and carries no composer of its own', () => {
    render(
      <TranscriptPane
        {...props({
          isSplit: true,
          lane: makeCalf('lane-calf-1'),
          view: makeView([makeEvent(1, { type: 'assistant_text', text: 'pinned' })]),
        })}
      />,
    );

    const pane = screen.getByTestId('transcript-split');
    expect(screen.queryByTestId('transcript-primary')).toBeNull();
    expect(within(pane).queryByTestId('composer-input')).toBeNull();
    expect(within(pane).queryByTestId('composer')).toBeNull();
    expect(within(pane).queryByTestId('composer-send')).toBeNull();
    expect(within(pane).queryByRole('textbox')).toBeNull();
  });

  it('uses the primary testid when not split, and it too has no composer', () => {
    render(<TranscriptPane {...props({ isSplit: false })} />);
    const pane = screen.getByTestId('transcript-primary');
    expect(screen.queryByTestId('transcript-split')).toBeNull();
    expect(within(pane).queryByTestId('composer-input')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AC11 — permissionSlot
// ---------------------------------------------------------------------------

describe('TranscriptPane — permissionSlot (AC11)', () => {
  it('renders the slot inside the scroll container, after the events, in document flow', () => {
    const sentinel = <div data-testid="permission-sentinel">sentinel</div>;
    render(
      <TranscriptPane
        {...props({
          view: makeView([makeEvent(1, { type: 'assistant_text', text: 'one' })]),
          permissionSlot: sentinel,
        })}
      />,
    );

    const scroll = screen.getByTestId('transcript-scroll-primary');
    const node = screen.getByTestId('permission-sentinel');

    // Inside the pane's own scroll container — not a portal, not an overlay.
    expect(scroll.contains(node)).toBe(true);
    expect(screen.getByTestId('transcript-primary').contains(node)).toBe(true);
    // Nothing was portalled to the body outside the pane.
    expect(document.body.querySelectorAll('[data-testid="permission-sentinel"]')).toHaveLength(1);

    // After the last event in document order.
    const lastEvent = screen.getByTestId('transcript-event:1');
    expect(lastEvent.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders nothing about the slot contents when there is none', () => {
    render(<TranscriptPane {...props({ permissionSlot: null })} />);
    expect(screen.getByTestId('transcript-permission-slot').textContent).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Loading / empty states and focus
// ---------------------------------------------------------------------------

describe('TranscriptPane — declared states and focus', () => {
  it('declares loading, empty and no-lane states', () => {
    const { unmount } = render(
      <TranscriptPane {...props({ view: makeView([], { phase: 'loading' }) })} />,
    );
    expect(screen.getByRole('status').textContent).toContain('Loading transcript');
    unmount();

    const second = render(<TranscriptPane {...props({ view: makeView([], { phase: 'ready' }) })} />);
    expect(screen.getByText('No events in this lane yet.')).toBeTruthy();
    second.unmount();

    render(<TranscriptPane {...props({ lane: null, view: makeView([], { phase: 'ready' }) })} />);
    expect(screen.getByText('Select a lane to see its transcript.')).toBeTruthy();
  });

  it('moves focus to the pane heading when the lane changes, but not on first mount', () => {
    const { rerender } = render(<TranscriptPane {...props({ lane: makeLane() })} />);
    expect(document.activeElement).toBe(document.body);

    rerender(<TranscriptPane {...props({ lane: makeCalf('lane-calf-1') })} />);
    expect(document.activeElement?.textContent).toContain('reviewer');
  });

  it('keeps the scroll region keyboard reachable', () => {
    render(<TranscriptPane {...props()} />);
    expect(screen.getByTestId('transcript-scroll-primary').getAttribute('tabindex')).toBe('0');
    expect(screen.getByRole('log')).toBeTruthy();
  });
});
