/**
 * The `--oc-mode-*` family: one colour per permission mode that shows a word
 * chip on a Pod tab, and the figures measured from it, which `tokens.css`
 * records beside it.
 *
 * WHAT IS ASSERTED, and nothing wider:
 *   - the family names exactly the modes whose `POD_TAB_MODE_WORD` entry is
 *     not null, as `--oc-mode-` plus the mode in kebab-case;
 *   - every mode colour clears 4.5:1 against each of the three surfaces a Pod
 *     tab is drawn on (`--oc-bg-raised` resting, `--oc-bg-hover` hovered,
 *     `--oc-bg-selected` active);
 *   - each of those twelve figures, and the three neighbour separations, as
 *     computed from the token values, equal the figure this file's own
 *     `CONTRAST_FIGURES` or `SEPARATION_FIGURES` table gives. Those tables
 *     repeat the record in `tokens.css`, and that record is kept in step with
 *     them by hand: comments are stripped before parsing, so nothing here
 *     reads the record, and a stale one does not fail this file;
 *   - no mode colour repeats another, the danger pair, or any status hue.
 *
 * MEASUREMENT. Contrast is the WCAG 2.x contrast ratio over sRGB relative
 * luminance, `(L1 + 0.05) / (L2 + 0.05)`. Hue difference is the absolute
 * difference of OKLCH hue angles in degrees, folded into [0, 180], with OKLab
 * computed from linear sRGB through Ottosson's linear-sRGB-to-LMS matrix, a
 * cube root, and his LMS-to-OKLab matrix; hue is `atan2(b, a)`. A contrast
 * figure holds to within 0.005, a hue figure to within 0.5 degrees. Both
 * helpers are checked against known values before any figure is trusted.
 *
 * Every colour under test is read from `tokens.css`; none is typed here. The
 * stylesheet is read as TEXT through Vite (`#?raw`, see `tokens.test.ts` and
 * `css.d.ts`), never through a Node builtin, which no file under
 * `src/renderer/**` may import.
 *
 * Default `node` environment — this parses text, it does not render.
 */

import { describe, expect, it } from 'vitest';

import { TOKENS } from '../contracts/renderer-theme';
import { POD_TAB_MODE_WORD } from '../contracts/renderer-view';
import tokensCss from './tokens.css#?raw';

/** Strip `/* … *\/` comments so prose mentioning a token name is not counted. */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Every custom property declared in `tokens.css`, name to trimmed value. The
 * closing `;` is matched by lookahead, not consumed, because it is also the
 * lead of the next declaration; consuming it would skip every other one.
 */
function declarations(css: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of css.matchAll(/(?:^|[;{])\s*(--[\w-]+)\s*:\s*([^;]*)(?=;)/g)) {
    const name = match[1];
    const value = match[2];
    if (name === undefined || value === undefined) {
      throw new Error(`declaration match without a name or value at index ${match.index}`);
    }
    found.set(name, value.trim());
  }
  return found;
}

const declared = declarations(stripComments(tokensCss));

/** The value `tokens.css` declares for `name`; throws naming the token when absent. */
function tokenValue(name: string): string {
  const value = declared.get(name);
  if (value === undefined) throw new Error(`tokens.css declares no ${name}`);
  return value;
}

/** A six-digit hex colour as three channels in [0, 1]; throws naming the input otherwise. */
function hexChannels(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  const r = match?.[1];
  const g = match?.[2];
  const b = match?.[3];
  if (r === undefined || g === undefined || b === undefined) {
    throw new Error(`not a six-digit hex colour: ${hex}`);
  }
  return [parseInt(r, 16) / 255, parseInt(g, 16) / 255, parseInt(b, 16) / 255];
}

/** The sRGB transfer function inverted: an encoded channel to linear light. */
function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearChannels(hex: string): [number, number, number] {
  const [r, g, b] = hexChannels(hex);
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}

/** WCAG 2.x relative luminance. */
function relativeLuminance(hex: string): number {
  const [r, g, b] = linearChannels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.x contrast ratio, lighter over darker, in [1, 21]. */
function contrast(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** OKLCH hue in degrees, in [0, 360), from Ottosson's OKLab. */
function oklchHue(hex: string): number {
  const [r, g, b] = linearChannels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const labA = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const labB = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const degrees = (Math.atan2(labB, labA) * 180) / Math.PI;
  return degrees < 0 ? degrees + 360 : degrees;
}

/** Absolute OKLCH hue difference in degrees, folded into [0, 180]. */
function hueDifference(first: string, second: string): number {
  const raw = Math.abs(oklchHue(first) - oklchHue(second)) % 360;
  return raw > 180 ? 360 - raw : raw;
}

const MODE_PREFIX = '--oc-mode-';
const SURFACES = ['--oc-bg-raised', '--oc-bg-hover', '--oc-bg-selected'] as const;

/** The mode tokens `tokens.css` declares, in declaration order. */
const declaredModeTokens = [...declared.keys()].filter((name) => name.startsWith(MODE_PREFIX));

/**
 * The expected figure for each mode on each surface, three decimals. It
 * repeats the record in `tokens.css`, kept in step with it by hand.
 */
const CONTRAST_FIGURES: Record<string, Record<(typeof SURFACES)[number], number>> = {
  '--oc-mode-accept-edits': {
    '--oc-bg-raised': 7.13,
    '--oc-bg-hover': 6.223,
    '--oc-bg-selected': 5.375,
  },
  '--oc-mode-plan': { '--oc-bg-raised': 8.131, '--oc-bg-hover': 7.096, '--oc-bg-selected': 6.129 },
  '--oc-mode-dont-ask': {
    '--oc-bg-raised': 7.597,
    '--oc-bg-hover': 6.63,
    '--oc-bg-selected': 5.727,
  },
  '--oc-mode-auto': { '--oc-bg-raised': 9.889, '--oc-bg-hover': 8.631, '--oc-bg-selected': 7.454 },
};

/** The neighbours each mode was measured apart from: WCAG ratio, OKLCH hue difference. */
const SEPARATION_FIGURES = [
  { mode: '--oc-mode-dont-ask', status: '--oc-status-running', ratio: 1.315, hue: 24.7 },
  { mode: '--oc-mode-auto', status: '--oc-status-waiting', ratio: 1.416, hue: 11.3 },
  { mode: '--oc-mode-accept-edits', status: '--oc-status-orphaned', ratio: 1.475, hue: 6.9 },
] as const;

describe('the parser and the contrast and hue helpers, before any figure is trusted', () => {
  it('reads a declaration from tokens.css for every name in the frozen TOKENS map, and for no other name', () => {
    expect([...declared.keys()].sort()).toEqual([...Object.values(TOKENS)].sort());
  });

  it('give 21 for black against white', () => {
    expect(contrast('#000000', '#ffffff')).toBe(21);
  });

  it('give 8.82 within 0.005 for --oc-warning on --oc-bg-app, the figure tokens.css records beside --oc-warning', () => {
    expect(contrast(tokenValue('--oc-warning'), tokenValue('--oc-bg-app'))).toBeCloseTo(8.82, 2);
  });

  it('give an OKLCH hue of 29.2 within 0.5 degrees for pure red', () => {
    expect(oklchHue('#ff0000')).toBeCloseTo(29.2, 0);
  });
});

describe('the --oc-mode-* token family', () => {
  it('declares one token per mode with a word chip, named --oc-mode- plus the kebab-case mode, and no other', () => {
    const expected = Object.entries(POD_TAB_MODE_WORD)
      .filter(([, word]) => word !== null)
      .map(([mode]) => `${MODE_PREFIX}${mode.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`)
      .sort();

    expect([...declaredModeTokens].sort()).toEqual(expected);
    expect(expected).toHaveLength(4);
  });

  it('clears 4.5:1 for every mode token on each of the three Pod tab surfaces, over exactly 12 comparisons', () => {
    const belowFloor: string[] = [];
    let comparisons = 0;
    for (const mode of declaredModeTokens) {
      for (const surface of SURFACES) {
        const ratio = contrast(tokenValue(mode), tokenValue(surface));
        comparisons += 1;
        if (ratio < 4.5) belowFloor.push(`${mode} on ${surface}: ${ratio.toFixed(3)}`);
      }
    }

    expect(belowFloor, 'mode tokens below 4.5:1 on a tab surface').toEqual([]);
    expect(comparisons).toBe(12);
  });

  // `expect.soft` so one drifted figure does not hide the next: every figure
  // that no longer matches its table entry is reported in the same run.
  it('measures each mode token on each tab surface at its figure in CONTRAST_FIGURES, within 0.005', () => {
    for (const [mode, figures] of Object.entries(CONTRAST_FIGURES)) {
      for (const surface of SURFACES) {
        expect
          .soft(contrast(tokenValue(mode), tokenValue(surface)), `${mode} on ${surface}`)
          .toBeCloseTo(figures[surface], 2);
      }
    }
  });

  it('measures each neighbour pair in SEPARATION_FIGURES at the WCAG ratio it lists within 0.005 and the OKLCH hue difference it lists within 0.5 degrees', () => {
    for (const { mode, status, ratio, hue } of SEPARATION_FIGURES) {
      const modeHex = tokenValue(mode);
      const statusHex = tokenValue(status);
      expect
        .soft(contrast(modeHex, statusHex), `${mode} vs ${status} WCAG ratio`)
        .toBeCloseTo(ratio, 2);
      expect
        .soft(hueDifference(modeHex, statusHex), `${mode} vs ${status} hue difference`)
        .toBeCloseTo(hue, 0);
    }
  });

  it('gives no two mode tokens the same value, and no mode token the value of --oc-danger, --oc-danger-bg or any --oc-status-*', () => {
    const modeValues = declaredModeTokens.map((name) => ({
      name,
      value: tokenValue(name).toLowerCase(),
    }));
    expect(modeValues, 'mode tokens compared').toHaveLength(4);
    const repeated = modeValues.filter(({ value }, index) =>
      modeValues.some((other, otherIndex) => otherIndex !== index && other.value === value),
    );
    expect(
      repeated.map(({ name, value }) => `${name}: ${value}`),
      'mode tokens sharing a value with another mode token',
    ).toEqual([]);

    const reserved = [...declared.entries()].filter(
      ([name]) =>
        name === '--oc-danger' || name === '--oc-danger-bg' || name.startsWith('--oc-status-'),
    );
    const reservedNames = reserved.map(([name]) => name);
    expect(reservedNames, 'the danger pair compared against').toEqual(
      expect.arrayContaining(['--oc-danger', '--oc-danger-bg']),
    );
    expect(
      reservedNames.some((name) => name.startsWith('--oc-status-')),
      'at least one --oc-status-* compared against',
    ).toBe(true);
    const clashes = modeValues.flatMap(({ name, value }) =>
      reserved
        .filter(([, reservedValue]) => reservedValue.toLowerCase() === value)
        .map(([reservedName]) => `${name} equals ${reservedName}`),
    );
    expect(clashes, 'mode tokens equal to a danger or status value').toEqual([]);
  });
});
