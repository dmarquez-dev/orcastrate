// @vitest-environment jsdom
/**
 * The transcript's working indicator, rendered in the pane alone.
 *
 * `working` is a PROP here: the pane is handed the answer and decides only
 * whether to draw it. Whether a lane IS working is `isLaneWorking`'s question
 * and has its own suite; that the App hands each pane its rail row's value is
 * the end-to-end suite's.
 *
 * Expected texts are re-typed literals, never built from the component.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import {
  TRANSCRIPT_WORKING_TEST_IDS,
  type TranscriptPaneProps,
} from '../contracts/renderer-view';
import { TranscriptPane } from './TranscriptPane';
import { makeCalf, makeEvent, makeLane, makeView } from './test-fixtures';

afterEach(cleanup);

const noop = () => undefined;

function props(overrides: Partial<TranscriptPaneProps> = {}): TranscriptPaneProps {
  return {
    lane: makeLane(),
    view: makeView([
      makeEvent(1, { type: 'user_message', text: 'first' }),
      makeEvent(2, { type: 'assistant_text', text: 'second' }),
    ]),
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

function indicatorIn(container: HTMLElement): HTMLElement | null {
  return within(container).queryByTestId(TRANSCRIPT_WORKING_TEST_IDS.transcriptWorking);
}

describe('the working indicator is present only for a working lane', () => {
  it('a Matriarch lane with working true shows the indicator reading "Matriarch is working"', () => {
    render(<TranscriptPane {...props({ lane: makeLane(), working: true })} />);
    const indicator = screen.getByTestId('transcript-working');
    expect(within(indicator).getByText('Matriarch is working')).toBeTruthy();
  });

  it('a Calf lane with working true shows the indicator reading "<subagentType> is working"', () => {
    render(
      <TranscriptPane
        {...props({
          lane: makeCalf('lane-calf-7', { subagentType: 'explorer' }),
          isSplit: true,
          working: true,
        })}
      />,
    );
    const indicator = screen.getByTestId('transcript-working');
    expect(within(indicator).getByText('explorer is working')).toBeTruthy();
  });

  it('a lane with working false renders no indicator', () => {
    const { container } = render(<TranscriptPane {...props({ working: false })} />);
    // Not vacuous: the pane did render its events.
    expect(screen.getByText('second')).toBeTruthy();
    expect(indicatorIn(container)).toBeNull();
  });

  it('a lane with working omitted renders no indicator', () => {
    const { container } = render(<TranscriptPane {...props()} />);
    expect(screen.getByText('second')).toBeTruthy();
    expect(indicatorIn(container)).toBeNull();
  });

  it('no lane with working true renders no indicator', () => {
    const { container } = render(
      <TranscriptPane {...props({ lane: null, view: makeView([]), working: true })} />,
    );
    expect(screen.getByText('Select a lane to see its transcript.')).toBeTruthy();
    expect(indicatorIn(container)).toBeNull();
  });
});

describe('where the working indicator sits', () => {
  it('is the next sibling of the events list and precedes the permission slot', () => {
    render(<TranscriptPane {...props({ working: true })} />);
    const indicator = screen.getByTestId('transcript-working');

    const previous = indicator.previousElementSibling;
    if (!(previous instanceof HTMLElement)) throw new Error('the working indicator has no previous sibling');
    expect(previous.tagName).toBe('OL');
    expect(within(previous).getByText('second')).toBeTruthy();

    const slot = screen.getByTestId('transcript-permission-slot');
    expect(indicator.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('what the working indicator says to assistive technology', () => {
  it('hides the marks, exposes the sentence, and takes no focus', () => {
    render(<TranscriptPane {...props({ working: true })} />);
    const indicator = screen.getByTestId('transcript-working');

    const hidden = indicator.querySelectorAll('[aria-hidden="true"]');
    expect(hidden).toHaveLength(1);
    const marks = hidden[0];
    if (marks === undefined) throw new Error('no aria-hidden marks in the working indicator');
    expect(marks.children.length).toBeGreaterThan(0);
    expect(marks.textContent).toBe('');

    const sentence = within(indicator).getByText('Matriarch is working');
    expect(marks.contains(sentence)).toBe(false);
    for (let node: HTMLElement | null = sentence; node !== null; node = node.parentElement) {
      expect(node.hasAttribute('aria-hidden'), node.outerHTML).toBe(false);
      if (node === indicator) break;
    }

    expect(indicator.hasAttribute('tabindex')).toBe(false);
    expect(indicator.querySelector('[tabindex]')).toBeNull();
  });
});
