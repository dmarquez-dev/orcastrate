// @vitest-environment jsdom
/**
 * A conversation boundary renders as a divider row, not as a system line.
 *
 * The copy is pinned here as literals on purpose: the component reads it from
 * the shared module, and a test that compared the shared constant with itself
 * would pass whatever the constant said. The MARKERS are read from the shared
 * module and never spelled out in this file.
 */

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
  type ConversationBoundarySubtype,
} from '@shared/conversation-boundary';
import type { NormalizedEvent } from '@shared/contracts/events';

import { TranscriptEventItem } from './TranscriptEventItem';
import { makeConversationBoundaryEvent, makeEvent } from './test-fixtures';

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

const CASES: readonly { marker: ConversationBoundarySubtype; copy: string }[] = [
  { marker: CONVERSATION_CLEARED_SUBTYPE, copy: 'Conversation cleared' },
  { marker: CONVERSATION_COMPACTED_SUBTYPE, copy: 'Conversation compacted' },
];

describe.each(CASES)('the divider for $copy', ({ marker, copy }) => {
  it('reads exactly the copy, and nothing of the generic system row', () => {
    const row = renderRow(makeConversationBoundaryEvent(7, marker));

    expect(row.textContent).toBe(copy);
    expect(row.textContent).not.toContain('System:');
    expect(row.querySelector('pre')).toBeNull();

    // Visible to assistive technology: no ancestor hides it.
    const text = within(row).getByText(copy);
    expect(text.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('carries a separator, and the copy is NOT inside it', () => {
    const row = renderRow(makeConversationBoundaryEvent(7, marker));

    const separator = within(row).getByRole('separator');
    const text = within(row).getByText(copy);
    const textNode = text.firstChild;
    if (textNode === null) throw new Error(`the divider text element for ${copy} has no text node`);

    // ARIA treats a separator's children as presentational, so copy inside it
    // might never be announced.
    expect(separator.contains(text)).toBe(false);
    expect(separator.contains(textNode)).toBe(false);
  });

  it('is decided by the same predicate as the filter: the data carrier alone is enough', () => {
    const row = renderRow(
      makeEvent(9, { type: 'system', subtype: 'something_else', data: { subtypeMarker: marker } }),
    );
    expect(row.textContent).toBe(copy);
    expect(within(row).getByRole('separator')).toBeTruthy();
    expect(row.querySelector('pre')).toBeNull();
  });
});

describe('an unmarked system event', () => {
  it('still renders the generic label and its JSON', () => {
    const row = renderRow(makeEvent(3, { type: 'system', subtype: 'init', data: { cwd: '/x' } }));
    expect(within(row).getByText('System: init')).toBeTruthy();
    const pre = row.querySelector('pre');
    expect(pre).not.toBeNull();
    expect(pre?.textContent).toContain('"cwd"');
    expect(within(row).queryByRole('separator')).toBeNull();
  });
});
