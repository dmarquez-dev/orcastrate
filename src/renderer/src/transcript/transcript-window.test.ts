import { describe, expect, it } from 'vitest';

import type { NormalizedEvent } from '@shared/contracts/events';

import tokensCss from '../styles/tokens.css#?raw';
import { makeEvent } from './test-fixtures';
import transcriptCss from './Transcript.module.css#?raw';
import {
  TRANSCRIPT_ROW_GAP_PX,
  TRANSCRIPT_WINDOW_THRESHOLD,
  isTranscriptWindowed,
  windowedRowStartToHold,
  windowedScrollAnchor,
  type TranscriptRowBox,
  type TranscriptRowBoxAt,
} from './transcript-window';

/** One rendered event per seq, ascending; the payload does not matter to these functions. */
function eventsWithSeqs(seqs: readonly number[]): NormalizedEvent[] {
  return seqs.map((seq) => makeEvent(seq, { type: 'assistant_text', text: `event ${seq}` }));
}

/**
 * A layout of rows with distinct heights, each followed by a 12px gap, so a
 * function that read the wrong row would return a different number:
 *   0: 0..40   1: 52..112   2: 124..204   3: 216..316   4: 328..348
 *   5: 360..430   6: 442..532   7: 544..594
 */
const BOXES: readonly TranscriptRowBox[] = [
  { start: 0, end: 40 },
  { start: 52, end: 112 },
  { start: 124, end: 204 },
  { start: 216, end: 316 },
  { start: 328, end: 348 },
  { start: 360, end: 430 },
  { start: 442, end: 532 },
  { start: 544, end: 594 },
];

const boxAt: TranscriptRowBoxAt = (index) => BOXES[index];

/** Eight rendered events with gaps in their seqs, so "the next higher seq" is not "seq + 1". */
const EVENTS = eventsWithSeqs([10, 20, 30, 40, 50, 60, 70, 80]);

/** `boxAt`, with no box at `missing`. */
function boxAtWithout(missing: number): TranscriptRowBoxAt {
  return (index) => (index === missing ? undefined : BOXES[index]);
}

describe('isTranscriptWindowed', () => {
  it('isTranscriptWindowed is false at TRANSCRIPT_WINDOW_THRESHOLD and true one above it', () => {
    expect(isTranscriptWindowed(TRANSCRIPT_WINDOW_THRESHOLD)).toBe(false);
    expect(isTranscriptWindowed(TRANSCRIPT_WINDOW_THRESHOLD + 1)).toBe(true);
  });
});

describe('windowedScrollAnchor', () => {
  it('windowedScrollAnchor returns the first row whose box ends below viewTop, with its distance', () => {
    // Row 1 spans 52..112: 18px of it is above viewTop 70.
    expect(windowedScrollAnchor(EVENTS, boxAt, 70)).toEqual({ seq: 20, distance: -18 });
    // Row 3 starts exactly at viewTop 216: flush with the top.
    expect(windowedScrollAnchor(EVENTS, boxAt, 216)).toEqual({ seq: 40, distance: 0 });
  });

  it('windowedScrollAnchor skips a row whose box ends exactly at viewTop', () => {
    // Row 2 ends at 204: none of it is in view, so row 3 is the anchor, 12px down.
    expect(windowedScrollAnchor(EVENTS, boxAt, 204)).toEqual({ seq: 40, distance: 12 });
  });

  it('windowedScrollAnchor returns null for no rendered events', () => {
    expect(() => windowedScrollAnchor([], boxAt, 0)).not.toThrow();
    expect(windowedScrollAnchor([], boxAt, 0)).toBeNull();
  });

  it('windowedScrollAnchor returns null when no row ends below viewTop', () => {
    // The last row ends at 594.
    expect(() => windowedScrollAnchor(EVENTS, boxAt, 594)).not.toThrow();
    expect(windowedScrollAnchor(EVENTS, boxAt, 594)).toBeNull();
    // The positive control: one pixel higher, the last row is the anchor.
    expect(windowedScrollAnchor(EVENTS, boxAt, 593)).toEqual({ seq: 80, distance: -49 });
  });

  it('windowedScrollAnchor returns null without throwing when the layout has no box for the row it would return', () => {
    // At viewTop 400 the anchor is row 5 (360..430); only row 5 has no box.
    expect(windowedScrollAnchor(EVENTS, boxAt, 400)).toEqual({ seq: 60, distance: -40 });
    const layout = boxAtWithout(5);
    expect(() => windowedScrollAnchor(EVENTS, layout, 400)).not.toThrow();
    expect(windowedScrollAnchor(EVENTS, layout, 400)).toBeNull();
  });
});

describe('windowedRowStartToHold', () => {
  it('windowedRowStartToHold returns the start of the row with the anchor seq', () => {
    expect(windowedRowStartToHold(EVENTS, boxAt, 30)).toBe(124);
  });

  it('windowedRowStartToHold returns the start of the next higher seq when the anchor seq is not rendered', () => {
    expect(windowedRowStartToHold(EVENTS, boxAt, 31)).toBe(216);
  });

  it('windowedRowStartToHold returns null when no rendered seq is at or above the anchor', () => {
    expect(() => windowedRowStartToHold(EVENTS, boxAt, 81)).not.toThrow();
    expect(windowedRowStartToHold(EVENTS, boxAt, 81)).toBeNull();
    // The positive control: the last rendered seq itself is held.
    expect(windowedRowStartToHold(EVENTS, boxAt, 80)).toBe(544);
  });

  it('windowedRowStartToHold returns null without throwing when the layout has no box for the held row', () => {
    const layout = boxAtWithout(3);
    expect(() => windowedRowStartToHold(EVENTS, layout, 40)).not.toThrow();
    expect(windowedRowStartToHold(EVENTS, layout, 40)).toBeNull();
    // The positive control: the row after it still has its box.
    expect(windowedRowStartToHold(EVENTS, layout, 50)).toBe(328);
  });
});

// ---------------------------------------------------------------------------
// The stylesheets, read as text
// ---------------------------------------------------------------------------

/**
 * Both sheets are read as TEXT through the `#?raw` import, the spelling that
 * survives the test runner's CSS-disabling plugin (see `../styles/css.d.ts`).
 * A plain `*.module.css` import here is a proxy that answers any class name,
 * so no assertion about a class could fail through it.
 */
function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

const transcriptSheet = stripCssComments(transcriptCss);
const tokensSheet = stripCssComments(tokensCss);

interface CssRule {
  readonly selector: string;
  readonly declarations: readonly string[];
  /** Where the rule's selector starts in the comment-stripped sheet. */
  readonly index: number;
}

/**
 * Every innermost `selector { declarations }` block of a sheet. A block nested
 * in an at-rule is read with the at-rule's header cut off, so its selector is
 * never equal to a top-level one.
 */
function cssRules(sheet: string): CssRule[] {
  const rules: CssRule[] = [];
  for (const match of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const rawSelector = match[1] ?? '';
    const leading = rawSelector.length - rawSelector.trimStart().length;
    rules.push({
      selector: rawSelector.trim(),
      declarations: (match[2] ?? '')
        .split(';')
        .map((declaration) => declaration.trim().replace(/\s+/g, ' '))
        .filter((declaration) => declaration.length > 0),
      index: (match.index ?? 0) + leading,
    });
  }
  return rules;
}

/** The one rule whose selector is exactly `selector`. */
function ruleWithSelector(selector: string): CssRule {
  const found = cssRules(transcriptSheet).filter((rule) => rule.selector === selector);
  expect(found, `rules whose selector is exactly ${selector}`).toHaveLength(1);
  return found[0] as CssRule;
}

describe('the windowed layout and the stylesheets agree', () => {
  it('reads both sheets as text', () => {
    expect(transcriptSheet).toContain('.event');
    expect(tokensSheet).toContain('--oc-space-3');
  });

  it('TRANSCRIPT_ROW_GAP_PX equals the px value of --oc-space-3 in tokens.css', () => {
    const declared = [...tokensSheet.matchAll(/--oc-space-3\s*:\s*([^;]+);/g)].map((m) => (m[1] ?? '').trim());
    expect(declared).toHaveLength(1);
    const match = /^(\d+(?:\.\d+)?)px$/.exec(declared[0] ?? '');
    expect(match, `--oc-space-3 is ${declared[0] ?? ''}, not a px length`).not.toBeNull();
    expect(Number(match?.[1])).toBe(TRANSCRIPT_ROW_GAP_PX);
  });

  it('the events list rule spaces rows with var(--oc-space-3)', () => {
    expect(ruleWithSelector('.events').declarations).toContain('gap: var(--oc-space-3)');
  });

  it('the windowed list rule turns off overflow anchoring', () => {
    expect(ruleWithSelector('.eventsWindowed').declarations).toContain('overflow-anchor: none');
  });

  it('the windowed row rule positions rows absolutely', () => {
    expect(ruleWithSelector('.eventsWindowed > .event').declarations).toContain('position: absolute');
  });

  it('the windowed user row rule frees its leading inset, after the base user rule', () => {
    const windowedUser = ".eventsWindowed > .event[data-turn-role='user']";
    expect(ruleWithSelector(windowedUser).declarations).toContain('inset-inline-start: auto');
    expect(ruleWithSelector('.eventsWindowed > .event').declarations).toContain('inset-inline: 0');
    const baseUser = ruleWithSelector(".event[data-turn-role='user']");
    expect(transcriptSheet.indexOf(windowedUser)).toBeGreaterThan(baseUser.index);
  });
});
