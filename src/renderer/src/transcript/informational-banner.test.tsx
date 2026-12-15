// @vitest-environment jsdom
/**
 * An informational banner the lane router marked renders as a labelled row:
 * the level in words, then the content as text, coloured by the level's own
 * class.
 *
 * The LABELS are pinned here as literals on purpose: the component reads them
 * from the shared module, and a test that compared the shared constant with
 * itself would pass whatever the constant said. The STOPPED NOTE is pinned as a
 * literal for the same reason: the component reads it from its own constant.
 * The MARKER is read from the shared module and never spelled out in this file.
 *
 * CLASS CHECKS AND THE CSS-MODULE PROXY. CSS processing is off under vitest, so
 * `styles.<key>` is a Proxy that returns a string for ANY key and can never
 * fail. A check that a class is ABSENT is therefore vacuous on its own; every
 * absence check below is paired, in the same test, with a presence check of
 * the same key on another row.
 */

import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATION_CLEARED_SUBTYPE } from '@shared/conversation-boundary';
import type { NormalizedEvent } from '@shared/contracts/events';
import {
  INFORMATIONAL_BANNER_SUBTYPE,
  type InformationalLevel,
} from '@shared/informational-banner';

import type { TranscriptPaneProps } from '../contracts/renderer-view';
import styles from './Transcript.module.css';
import { TranscriptEventItem } from './TranscriptEventItem';
import { TranscriptPane } from './TranscriptPane';
import { makeEvent, makeInformationalBannerEvent, makeLane, makeView } from './test-fixtures';

// Imported for its `afterEach(cleanup)` side effect.
import '../test-utils';

function renderRow(event: NormalizedEvent): HTMLElement {
  render(
    <ul>
      <TranscriptEventItem event={event} onJumpToLane={vi.fn()} />
    </ul>,
  );
  return screen.getByTestId(`transcript-event:${event.seq}`);
}

/**
 * The class `Transcript.module.css` yields for `key`. The guard narrows the
 * type; under vitest's CSS-module Proxy it cannot fire, which is why every
 * absence check below has a paired presence check.
 */
function classOf(key: string): string {
  const name = styles[key];
  if (name === undefined || name === '') throw new Error(`Transcript.module.css yields no class for "${key}"`);
  return name;
}

/** The one element carrying `styles.eventText` in `row`: the banner's content. */
function contentElementOf(row: HTMLElement, what: string): Element {
  const found = row.getElementsByClassName(classOf('eventText'));
  expect(found.length, `${what}: content elements`).toBe(1);
  const element = found.item(0);
  if (element === null) throw new Error(`${what}: no element carries styles.eventText`);
  return element;
}

/** EXACT TEXT of the line under a banner the CLI stopped after. */
const STOPPED_NOTE = 'Claude Code stopped after this message.';

/**
 * The two elements carrying `styles.eventText` in a stopped banner's `row`, in
 * document order: the content, then the stopped note.
 */
function stoppedParagraphsOf(row: HTMLElement, what: string): { content: Element; note: Element } {
  const found = row.getElementsByClassName(classOf('eventText'));
  expect(found.length, `${what}: elements carrying styles.eventText`).toBe(2);
  const content = found.item(0);
  if (content === null) throw new Error(`${what}: no content element carries styles.eventText`);
  const note = found.item(1);
  if (note === null) throw new Error(`${what}: no stopped-note element carries styles.eventText`);
  return { content, note };
}

const CASES: readonly { level: InformationalLevel; label: string }[] = [
  { level: 'notice', label: 'Notice' },
  { level: 'suggestion', label: 'Suggestion' },
  { level: 'warning', label: 'Warning' },
];

describe.each(CASES)('the $level banner', ({ level, label }) => {
  it('reads exactly the label and the content, with no JSON and no System label', () => {
    const content = `A ${level} from a UserPromptSubmit hook.`;
    const row = renderRow(makeInformationalBannerEvent(7, level, content));

    expect(row.textContent).toBe(`${label}${content}`);
    expect(row.querySelector('pre')).toBeNull();
    expect(row.textContent).not.toContain('System:');
  });

  it('when stopped, reads exactly the label, the content and then the stopped note', () => {
    const content = `A ${level} from a Stop hook.`;
    const row = renderRow(
      makeInformationalBannerEvent(8, level, content, {}, { preventContinuation: true }),
    );

    expect(row.textContent).toBe(`${label}${content}Claude Code stopped after this message.`);
    const { content: contentElement, note } = stoppedParagraphsOf(row, level);
    expect(contentElement.textContent).toBe(content);
    expect(note.textContent).toBe(STOPPED_NOTE);
    expect(note.tagName).toBe('P');
    expect(contentElement.nextElementSibling).toBe(note);
  });

  it('when prevent_continuation is false, reads exactly the label and the content, with no note', () => {
    const content = `A ${level} the CLI did not stop after.`;
    const row = renderRow(
      makeInformationalBannerEvent(9, level, content, {}, { preventContinuation: false }),
    );

    expect(row.textContent).toBe(`${label}${content}`);
    expect(contentElementOf(row, level).textContent).toBe(content);
    expect(within(row).queryByText(STOPPED_NOTE)).toBeNull();
  });
});

describe('the banner row', () => {
  it('renders the content as text: markup is not parsed and newlines are kept', () => {
    const content = '<b>bold</b>\n**not markdown**';
    const row = renderRow(makeInformationalBannerEvent(5, 'suggestion', content));

    expect(contentElementOf(row, 'suggestion').textContent).toBe(content);
    expect(row.querySelector('b, strong, em')).toBeNull();
  });

  it("colours each level's text by its own class", () => {
    const notice = renderRow(makeInformationalBannerEvent(1, 'notice', 'notice text'));
    const suggestion = renderRow(makeInformationalBannerEvent(2, 'suggestion', 'suggestion text'));
    const warning = renderRow(makeInformationalBannerEvent(3, 'warning', 'warning text'));

    const noticeText = within(notice).getByText('notice text');
    const suggestionText = within(suggestion).getByText('suggestion text');
    const warningText = within(warning).getByText('warning text');

    const muted = classOf('muted');
    const eventText = classOf('eventText');
    const warningClass = classOf('bannerWarning');

    // Notice: muted, and not the warning colour.
    expect(noticeText.classList.contains(muted)).toBe(true);
    expect(noticeText.classList.contains(warningClass)).toBe(false);

    // Suggestion: the plain event text, with neither override.
    expect(suggestionText.classList.contains(eventText)).toBe(true);
    expect(suggestionText.classList.contains(muted)).toBe(false);
    expect(suggestionText.classList.contains(warningClass)).toBe(false);

    // Warning: the warning colour, and not muted. The presence check of the
    // warning key here is what makes the absence checks of it above mean
    // something, and the notice row's presence check of `muted` does the same
    // for the absence checks of `muted`.
    expect(warningText.classList.contains(warningClass)).toBe(true);
    expect(warningText.classList.contains(muted)).toBe(false);
  });

  it('no banner row carries role alert, at any level', () => {
    // Positive control: the query does find an alert where the code sets one.
    const errorRow = renderRow(makeEvent(20, { type: 'error', message: 'the process died' }));
    expect(within(errorRow).queryAllByRole('alert')).toHaveLength(1);

    const alerting = CASES.filter(({ level }, index) => {
      const row = renderRow(makeInformationalBannerEvent(21 + index, level, `${level} text`));
      return within(row).queryAllByRole('alert').length > 0;
    }).map(({ level }) => level);
    expect(alerting).toEqual([]);
  });

  it('the stopped note is muted and never the warning colour, at every level', () => {
    const muted = classOf('muted');
    const warningClass = classOf('bannerWarning');

    const notes = CASES.map(({ level }, index) => {
      const row = renderRow(
        makeInformationalBannerEvent(31 + index, level, `${level} text`, {}, { preventContinuation: true }),
      );
      return { level, ...stoppedParagraphsOf(row, level) };
    });

    for (const { level, note } of notes) {
      expect(note.classList.contains(classOf('eventText')), level).toBe(true);
      expect(note.classList.contains(muted), level).toBe(true);
      expect(note.classList.contains(warningClass), level).toBe(false);
    }

    // The presence check of the warning key that makes the absence checks of
    // it above mean something: the stopped warning row's CONTENT does carry it.
    const warning = notes.find(({ level }) => level === 'warning');
    if (warning === undefined) throw new Error('no stopped warning row was rendered');
    expect(warning.content.classList.contains(warningClass)).toBe(true);
  });

  it('no stopped banner row carries role alert, at any level', () => {
    // Positive control: the query does find an alert where the code sets one.
    const errorRow = renderRow(makeEvent(40, { type: 'error', message: 'the process died' }));
    expect(within(errorRow).queryAllByRole('alert')).toHaveLength(1);

    const alerting = CASES.filter(({ level }, index) => {
      const row = renderRow(
        makeInformationalBannerEvent(41 + index, level, `${level} text`, {}, { preventContinuation: true }),
      );
      expect(within(row).getByText(STOPPED_NOTE), level).toBeTruthy();
      return within(row).queryAllByRole('alert').length > 0;
    }).map(({ level }) => level);
    expect(alerting).toEqual([]);
  });

  it('is decided by the same predicate as the filter: the data carrier alone is enough', () => {
    const content = 'carried by data alone';
    const row = renderRow(
      makeEvent(9, {
        type: 'system',
        subtype: 'informational',
        data: { subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE, level: 'notice', content },
      }),
    );

    expect(row.textContent).toBe(`Notice${content}`);
    expect(row.querySelector('pre')).toBeNull();
  });

  it('a banner-marked subtype wins over a boundary marker on the data carrier', () => {
    const content = 'the subtype carrier answers';
    const row = renderRow(
      makeEvent(11, {
        type: 'system',
        subtype: INFORMATIONAL_BANNER_SUBTYPE,
        data: { subtypeMarker: CONVERSATION_CLEARED_SUBTYPE, level: 'warning', content },
      }),
    );

    expect(row.textContent).toBe(`Warning${content}`);
    expect(within(row).queryByRole('separator')).toBeNull();
  });

  it('an unmarked info banner still renders the generic System row and its JSON', () => {
    const row = renderRow(
      makeEvent(13, {
        type: 'system',
        subtype: 'informational',
        data: { type: 'system', subtype: 'informational', level: 'info', content: 'fyi' },
      }),
    );

    expect(within(row).getByText('System: informational')).toBeTruthy();
    const pre = row.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.textContent).toContain('"level": "info"');
  });
});

const PRIMARY_FILTER = 'transcript-filter:primary';

function paneProps(events: NormalizedEvent[]): TranscriptPaneProps {
  return {
    lane: makeLane(),
    view: makeView(events),
    lanes: [],
    routingMode: 'lanes',
    isSplit: false,
    hasMore: false,
    onLoadMore: () => undefined,
    onJumpToLane: () => undefined,
    permissionSlot: null,
  };
}

describe('the banner row in the transcript pane', () => {
  const CONTENT = 'Prompt blocked by a hook.';
  const events = (): NormalizedEvent[] => [
    makeEvent(1, { type: 'system', subtype: 'init', data: null }),
    makeInformationalBannerEvent(2, 'warning', CONTENT),
  ];

  it('renders the labelled row in the default conversation mode', () => {
    render(<TranscriptPane {...paneProps(events())} />);

    // Conversation mode is in force: the `init` line is hidden.
    expect(screen.queryByTestId('transcript-event:1')).toBeNull();

    const row = screen.getByTestId('transcript-event:2');
    expect(within(row).getByText('Warning')).toBeTruthy();
    expect(within(row).getByText(CONTENT)).toBeTruthy();
    expect(row.textContent).not.toContain('System:');
  });

  it('renders the same labelled row in everything mode', () => {
    render(<TranscriptPane {...paneProps(events())} />);
    fireEvent.click(screen.getByTestId(PRIMARY_FILTER));

    // Everything mode is in force: the `init` line is shown.
    expect(screen.getByTestId('transcript-event:1')).toBeTruthy();

    const row = screen.getByTestId('transcript-event:2');
    expect(within(row).getByText('Warning')).toBeTruthy();
    expect(within(row).getByText(CONTENT)).toBeTruthy();
    expect(row.textContent).not.toContain('System:');
  });
});

describe('the stopped banner row in the transcript pane', () => {
  const CONTENT = 'A Stop hook denied continuation.';
  const events = (): NormalizedEvent[] => [
    makeEvent(1, { type: 'system', subtype: 'init', data: null }),
    makeInformationalBannerEvent(2, 'warning', CONTENT, {}, { preventContinuation: true }),
  ];

  it('shows the stopped note in the default conversation mode', () => {
    render(<TranscriptPane {...paneProps(events())} />);

    // Conversation mode is in force: the `init` line is hidden.
    expect(screen.queryByTestId('transcript-event:1')).toBeNull();

    const row = screen.getByTestId('transcript-event:2');
    expect(row.textContent).toBe(`Warning${CONTENT}Claude Code stopped after this message.`);
    expect(within(row).getByText(STOPPED_NOTE)).toBeTruthy();
  });

  it('shows the stopped note in everything mode', () => {
    render(<TranscriptPane {...paneProps(events())} />);
    fireEvent.click(screen.getByTestId(PRIMARY_FILTER));

    // Everything mode is in force: the `init` line is shown.
    expect(screen.getByTestId('transcript-event:1')).toBeTruthy();

    const row = screen.getByTestId('transcript-event:2');
    expect(row.textContent).toBe(`Warning${CONTENT}Claude Code stopped after this message.`);
    expect(within(row).getByText(STOPPED_NOTE)).toBeTruthy();
  });
});
