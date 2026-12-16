/**
 * `PodBar.module.css`, read as TEXT.
 *
 * WHY TEXT AND NOT A RENDERED BOX. Under jsdom Vitest resolves
 * `*.module.css` to a blanked module — no stylesheet is ever applied, class
 * names do not survive, and `getComputedStyle` reports the UA defaults for
 * every element in `PodTab.test.tsx`. So NOTHING in a component suite can
 * observe a padding, a hover surface or a glyph box. These are
 * DECLARATION-LEVEL proofs: they assert what the stylesheet says, not what a
 * browser would paint from it.
 *
 * Default `node` environment on purpose, and the `#?raw` spelling is the one
 * that survives the `vitest:css-disable` plugin — see the note on `*.css#?raw`
 * in `../styles/css.d.ts` before touching it.
 *
 * Modelled on `shell/Panels.styles.test.ts`, down to the vacuity guard, which
 * is what stops the whole suite passing against an empty module.
 */

import { describe, expect, it } from 'vitest';

import { POD_TAB_MODE_WORD } from '../contracts/renderer-view';
import podBarCss from './PodBar.module.css#?raw';

const strip = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '');

const css = strip(podBarCss);

/**
 * The declaration body of ONE rule, found by an exact selector-list entry.
 * Returns `null` when no rule carries that selector, so a missing rule fails
 * as a missing rule rather than as a confusing substring miss.
 */
function ruleFor(selector: string): string | null {
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] as string).split(',').map((one) => one.trim());
    if (selectors.includes(selector)) return match[2] as string;
  }
  return null;
}

/** Every selector-list entry that shares one rule body, in source order. */
function selectorsSharingRuleWith(selector: string): string[] {
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] as string).split(',').map((one) => one.trim());
    if (selectors.includes(selector)) return selectors;
  }
  return [];
}

/**
 * Every selector whose rule body declares `property`, deduplicated.
 *
 * The innermost-braces walk `ruleFor` uses reaches INSIDE an `@media` block —
 * the outer `@media (...) { ... }` never matches, because its body contains
 * braces, so the nested rule is what the scan sees. That is exactly what is
 * wanted here: a selector that animates only inside a media query still counts
 * as a selector that animates.
 */
function selectorsDeclaring(property: RegExp): string[] {
  const found = new Set<string>();
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!property.test(match[2] as string)) continue;
    for (const one of (match[1] as string).split(',')) found.add(one.trim());
  }
  return [...found];
}

describe('PodBar.module.css', () => {
  it('was read as text, not as a class-name proxy', () => {
    expect(typeof podBarCss).toBe('string');
    expect(css.length).toBeGreaterThan(0);
    expect(css).toContain('.tabItem');
  });

  it('hardcodes no colour — tokens only', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(/);
    expect(css).not.toMatch(/\bhsla?\(/);
  });

  it('references only tokens that the frozen TOKENS map names', async () => {
    const { TOKENS } = await import('../contracts/renderer-theme');
    const known = new Set<string>(Object.values(TOKENS));
    const used = [...css.matchAll(/var\((--oc-[\w-]+)/g)].map((m) => m[1] as string);
    expect(used.length).toBeGreaterThan(0);
    expect(used.filter((name) => !known.has(name))).toEqual([]);
  });

  it('never fights the cascade and never removes the focus ring', () => {
    expect(css).not.toContain('!important');
    expect(css).not.toMatch(/outline:\s*(none|0)\b/);
  });
});

describe('the tab carries no start/stop control styling', () => {
  it('declares no rule for the retired toggle and keys no colour to a verb', () => {
    // Present-first: the delete rule is here, so the absences below are read
    // from a sheet that was actually parsed.
    expect(ruleFor('.deleteControl')).not.toBeNull();
    expect(css).not.toMatch(/\.runControl\b/);
    expect(css).not.toContain('[data-verb');
    expect(css).not.toMatch(/--oc-action-(run|stop)/);
  });

  it('leaves the delete control on the danger pair, unchanged', () => {
    expect(ruleFor('.deleteControl')).toMatch(/color:\s*var\(--oc-danger\)/);
    expect(ruleFor('.deleteControl:hover')).toMatch(/background:\s*var\(--oc-danger-bg\)/);
  });
});

describe('the delete cross sits in an explicit glyph box', () => {
  /*
   * The cross is a TEXT GLYPH, not SVG, so its metrics depend on the font it
   * resolves to. Its size therefore comes from an explicit square box as well
   * as a font-size, with the glyph centred inside it.
   *
   * The rule is hooked onto `data-icon` — the attribute that already carries
   * the icon SHAPE and that `PodTab.test.tsx` asserts is present inside the
   * control.
   */
  const DELETE_GLYPH = '.deleteControl [data-icon]';

  it('sizes the glyph from a rule that selects the delete glyph alone', () => {
    expect(selectorsSharingRuleWith(DELETE_GLYPH)).toEqual([DELETE_GLYPH]);
  });

  it('declares the small font-size token and an explicit square box', () => {
    const body = ruleFor(DELETE_GLYPH);
    expect(body).toMatch(/font-size:\s*var\(--oc-text-sm\)/);
    expect(body).toMatch(/width:\s*var\(--oc-space-3\)/);
    expect(body).toMatch(/height:\s*var\(--oc-space-3\)/);
    expect(body).toMatch(/line-height:\s*var\(--oc-space-3\)/);
  });

  it('centres the glyph in that box', () => {
    const body = ruleFor(DELETE_GLYPH) ?? '';
    expect(body).toMatch(/align-items:\s*center/);
    expect(body).toMatch(/justify-content:\s*center/);
  });

  it('states the box in tokens, with no bare length', () => {
    expect(ruleFor(DELETE_GLYPH)).not.toMatch(/\b\d+(?:\.\d+)?(px|rem|em|pt)\b/);
  });
});

describe('the trailing edge of the tab is inset by the item', () => {
  it('insets the tab ITEM, not the trailing control', () => {
    // An inset declared on the ITEM belongs to the tab as a whole, whichever
    // control happens to sit last in it.
    expect(ruleFor('.tabItem')).toMatch(/padding-inline-end:\s*var\(--oc-space-1\)/);
  });

  it('separates the delete control from the tab button', () => {
    expect(ruleFor('.deleteControl')).toMatch(/margin-inline-start:\s*var\(--oc-space-1\)/);
  });

  it('spends only spacing tokens on both, with no bare length', () => {
    for (const selector of ['.tabItem', '.deleteControl']) {
      expect(ruleFor(selector)).not.toMatch(/\b\d+(?:\.\d+)?(px|rem|em|pt)\b/);
    }
  });
});

describe('the WHOLE tab highlights on hover, not just the name', () => {
  it('declares the hover highlight on the tab item', () => {
    // `.tabItem` is the `<li>` enclosing the tab button and the delete
    // control, so the gap between them highlights too.
    expect(ruleFor('.tabItem:hover')).toMatch(/background:\s*var\(--oc-bg-hover\)/);
  });

  it('no longer carries the highlight on the tab button alone', () => {
    expect(ruleFor('.tab:hover')).toBeNull();
  });

  it('keeps a selected tab reading as selected while hovered', () => {
    expect(ruleFor('.tabItemActive:hover')).toMatch(/background:\s*var\(--oc-bg-selected\)/);
  });
});

/**
 * The collapsed status dot's motion, pinned by `contracts/status-dot-motion.ts`.
 *
 * WHY THE KEYFRAMES LIVE IN THIS FILE and not in `styles/global.css`: Vite
 * hashes an animation NAME used inside a `*.module.css` even when no local
 * `@keyframes` of that name exists, so a module referencing a global keyframe
 * points at a name that does not exist and the animation SILENTLY NEVER RUNS.
 * The contract therefore mandates per-module keyframes, and T3's drift guard
 * stands in for the shared file that cannot exist.
 *
 * These are DECLARATION-LEVEL proofs, and they are all this suite can be. Under
 * Vitest `*.module.css` resolves to a blanked module and jsdom applies no
 * stylesheet, so no assertion here — and none in `PodTab.test.tsx` — can
 * observe motion. That the emitted animation name RESOLVES is proved by the
 * build, against `out/renderer/assets/`, which is T3's criterion.
 */
describe('the status dot carries the motion itself', () => {
  const RUNNING_DOT = ".statusDot[data-status='running']";

  it('declares the pulse keyframes in THIS module, under the contract name', () => {
    // A `@keyframes` in any other file would emit a hashed name this module
    // cannot reach.
    expect(css).toMatch(/@keyframes\s+ocStatusPulse\b/);
  });

  it('pins the keyframe body to the one the retired indicator used', () => {
    const block = /@keyframes\s+ocStatusPulse\s*\{([\s\S]*?\n\})\s*\n/.exec(css);
    expect(block).not.toBeNull();
    const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim();
    expect(normalise(block?.[1] as string)).toBe(
      normalise(`
        0%,
        100% {
          opacity: 0.35;
        }

        50% {
          opacity: 1;
        }
      }`),
    );
  });

  it('applies the animation to the running dot, at the pinned duration and easing', () => {
    expect(ruleFor(RUNNING_DOT)).toMatch(
      /animation:\s*ocStatusPulse\s+1\.4s\s+ease-in-out\s+infinite/,
    );
  });

  it('animates that selector and no other, so nothing else moves', () => {
    // The reduced-motion copy of the same selector is the only other hit, and
    // `selectorsDeclaring` deduplicates it away.
    expect(selectorsDeclaring(/animation:/)).toEqual([RUNNING_DOT]);
  });

  it('leaves the base dot rule unanimated, so a non-running dot has none to cancel', () => {
    expect(ruleFor('.statusDot')).not.toMatch(/animation/);
  });
});

/**
 * RE-HOMED from `activity/WorkingIndicator.styles.test.ts`, per
 * `contracts/activity-module-retirement.ts` section 4. A stated system
 * preference wins over the MOTION but never over the SIGNAL: a dot that
 * vanished here would take the affordance away from exactly the users most
 * likely to need it.
 */
describe('reduced motion stops the pulse and keeps the dot', () => {
  const RUNNING_DOT = ".statusDot[data-status='running']";
  const at = css.search(/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/);
  const tail = at >= 0 ? css.slice(at) : '';

  it('carries a prefers-reduced-motion: reduce query', () => {
    expect(at).toBeGreaterThanOrEqual(0);
  });

  it('sets animation: none inside that query, on the same selector that animates', () => {
    expect(tail).toMatch(/animation:\s*none/);
    // ...and the `animation: none` belongs to the query, not to some later rule
    // that happens to sit below it.
    const nextQuery = tail.indexOf('@media', 1);
    expect(tail.indexOf('animation: none')).toBeLessThan(
      nextQuery === -1 ? tail.length : nextQuery,
    );
    expect(tail).toContain(RUNNING_DOT);
  });

  it('hides nothing: the dot keeps its size, its shape and its hue', () => {
    expect(tail).not.toMatch(/display:\s*none/);
    expect(tail).not.toMatch(/visibility:\s*hidden/);
    expect(tail).not.toMatch(/opacity:\s*0\s*;/);
  });
});

/**
 * The five dot SHAPES. Colour is never the only carrier, so each status is told
 * apart in greyscale as well as in hue — and the hue itself always arrives as
 * `--pod-status-color`, set inline from `statusToken(status)`, never as a token
 * named in this stylesheet.
 */
describe('each status has its own dot shape', () => {
  it('sharpens idle into a hollow ring, thick enough to read at 8px', () => {
    const body = ruleFor(".statusDot[data-status='idle']");
    expect(body).toMatch(/background:\s*transparent/);
    expect(body).toMatch(/border-width:\s*var\(--oc-border-thick\)/);
  });

  it('takes the idle hue from the inline custom property, naming no status token', () => {
    // `statusToken('idle')` already resolves to `--oc-status-idle`. Naming it
    // here would be a second source of truth for the same hue.
    expect(ruleFor(".statusDot[data-status='idle']")).not.toMatch(/--oc-status-/);
    expect(ruleFor('.statusDot')).toMatch(/background:\s*var\(--pod-status-color\)/);
  });

  it('leaves the waiting halo as it is', () => {
    expect(ruleFor(".statusDot[data-status='waiting']")).toMatch(
      /box-shadow:\s*0 0 0 2px var\(--oc-bg-panel\), 0 0 0 3px var\(--pod-status-color\)/,
    );
  });

  it('leaves the beached square as it is', () => {
    expect(ruleFor(".statusDot[data-status='beached']")).toMatch(/border-radius:\s*0/);
  });

  it('leaves the closed flat bar as it is', () => {
    const body = ruleFor(".statusDot[data-status='closed']");
    expect(body).toMatch(/height:\s*var\(--oc-border-thick\)/);
    expect(body).toMatch(/align-self:\s*center/);
    expect(body).toMatch(/border-radius:\s*0/);
  });
});

/**
 * THE STYLESHEET'S OWN DOCBLOCK, ENFORCED. `PodBar.module.css:1-8` makes three
 * claims — the border widths, `.bypassBadge`'s tracking, and exactly which two
 * declarations still carry a bare length — and each is held below.
 *
 * The walk is per DECLARATION over the comment-stripped sheet, using the same
 * innermost-braces reading as `ruleFor`, so a length in a comment (the
 * docblock's own prose, the tab-height remark above `.bypassBadge`) is never a
 * declaration and never counted.
 */
interface Declaration {
  readonly selector: string;
  readonly property: string;
  readonly value: string;
}

function declarationsOf(text: string): Declaration[] {
  const found: Declaration[] = [];
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] as string).trim().replace(/\s+/g, ' ');
    for (const one of (match[2] as string).split(';')) {
      const colon = one.indexOf(':');
      if (colon < 0) continue;
      found.push({
        selector,
        property: one.slice(0, colon).trim().toLowerCase(),
        value: one.slice(colon + 1).trim(),
      });
    }
  }
  return found;
}

/**
 * A bare `px`, `rem` or `em` length, negative ones included (`margin: -1px` is
 * a form this tree writes). The lookbehind keeps a digit or hyphen that is part
 * of an identifier (`--oc-space-1`) from starting a match, and the optional
 * sign sits AFTER it, so a minus that follows whitespace or `(` is read as a
 * sign; the unit list and its word boundary keep a `1.4s` duration and a
 * unitless `0.5` out.
 */
const BARE_LENGTH = /(?<![\w.-])-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em)\b/;

const bareLengthSites = (text: string): string[] =>
  declarationsOf(text)
    .filter((one) => BARE_LENGTH.test(one.value))
    .map((one) => `${one.selector} { ${one.property} }`);

describe("the docblock's bare-length claim: exactly two box-shadow declarations", () => {
  const DROP_TARGET = '.tabItemDropTarget';
  const WAITING_DOT = ".statusDot[data-status='waiting']";

  it('the matcher takes the drop-target edge and skips a token digit, a duration, a unitless opacity and a commented length', () => {
    // MUST MATCH: the declaration at `.tabItemDropTarget`, read from the sheet.
    const dropTarget = declarationsOf(css).find(
      (one) => one.selector === DROP_TARGET && one.property === 'box-shadow',
    );
    expect(dropTarget).toBeDefined();
    expect(BARE_LENGTH.test(dropTarget?.value ?? '')).toBe(true);
    // And each unit on its own.
    expect(BARE_LENGTH.test('2' + 'px')).toBe(true);
    expect(BARE_LENGTH.test('1' + 'rem')).toBe(true);
    expect(BARE_LENGTH.test('0.5' + 'em')).toBe(true);
    // And a negative length, the form a sign-blind lookbehind would miss.
    expect(BARE_LENGTH.test('-1' + 'px')).toBe(true);
    expect(bareLengthSites('.a { margin: -1' + 'px; }')).toEqual(['.a { margin }']);

    // MUST NOT MATCH. The token digit, the pulse duration, and the drag opacity.
    expect(BARE_LENGTH.test('var(--oc-space-1)')).toBe(false);
    expect(BARE_LENGTH.test(ruleFor(".statusDot[data-status='running']") ?? '')).toBe(false);
    expect(ruleFor(".statusDot[data-status='running']")).toMatch(/\b1\.4s\b/);
    expect(BARE_LENGTH.test(ruleFor('.tabItemDragging') ?? '')).toBe(false);
    expect(ruleFor('.tabItemDragging')).toMatch(/opacity:\s*0\.5/);

    // The comment's length: present in the raw sheet, matched by the bare
    // pattern, and absent from every declaration the walk reads.
    const commented = '38' + 'px';
    expect(podBarCss).toContain(commented);
    expect(BARE_LENGTH.test(commented)).toBe(true);
    expect(declarationsOf(css).filter((one) => one.value.includes(commented))).toEqual([]);
  });

  it('finds a bare length in exactly the two box-shadow declarations the docblock names, and nowhere else', () => {
    expect(bareLengthSites(css)).toEqual([
      `${DROP_TARGET} { box-shadow }`,
      `${WAITING_DOT} { box-shadow }`,
    ]);
  });
});

/**
 * Border-width properties, both physical and logical, and the `-width`
 * longhands of each. `border-radius`, `-color`, `-style` and `-spacing` carry
 * no width and are not listed.
 */
const BORDER_SHORTHANDS = [
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-block',
  'border-block-start',
  'border-block-end',
  'border-inline',
  'border-inline-start',
  'border-inline-end',
];
const BORDER_WIDTH_LONGHANDS = BORDER_SHORTHANDS.map((prop) => `${prop}-width`);

const WIDTH_TOKENS = ['var(--oc-border-hairline)', 'var(--oc-border-thick)'];

/** Whitespace-separated terms of a value, a `var(...)` kept whole. */
const termsOf = (value: string): string[] => value.match(/var\([^()]*\)|[^\s]+/g) ?? [];

/**
 * How many terms each multi-value width longhand takes: `border-width` is
 * per-edge shorthand syntax (1-4 values), and the logical axis longhands set a
 * start and an end (1-2). Every other `-width` longhand names one side and
 * stays single-valued.
 */
const MULTI_VALUE_WIDTH_MAX_TERMS: Readonly<Record<string, number>> = {
  'border-width': 4,
  'border-block-width': 2,
  'border-inline-width': 2,
};

/**
 * True when a border-width-bearing declaration states its width as one of the
 * two width tokens or as a bare `0` reset. A shorthand must carry exactly one
 * width token as a term. A single-side longhand must BE one. A multi-value
 * longhand — `border-width` with 1-4 terms, `border-block-width` or
 * `border-inline-width` with 1-2 — must have every term a width token or a
 * bare `0`, so `var(--oc-border-hairline) 0` passes. Anything else — a raw
 * length, a `thin` keyword, a token of the wrong family, too many terms — is
 * an offender.
 */
function borderWidthIsTokenised(property: string, value: string): boolean {
  if (value === '0') return true;
  const maxTerms = MULTI_VALUE_WIDTH_MAX_TERMS[property];
  if (maxTerms !== undefined) {
    const terms = termsOf(value);
    return (
      terms.length >= 1 &&
      terms.length <= maxTerms &&
      terms.every((term) => term === '0' || WIDTH_TOKENS.includes(term))
    );
  }
  if (BORDER_WIDTH_LONGHANDS.includes(property)) return WIDTH_TOKENS.includes(value);
  return termsOf(value).filter((term) => WIDTH_TOKENS.includes(term)).length === 1;
}

const borderWidthOffenders = (text: string): string[] =>
  declarationsOf(text)
    .filter((one) => [...BORDER_SHORTHANDS, ...BORDER_WIDTH_LONGHANDS].includes(one.property))
    .filter((one) => !borderWidthIsTokenised(one.property, one.value))
    .map((one) => `${one.selector} { ${one.property}: ${one.value} }`);

describe("the docblock's border-width claim: hairline, thick, or a bare 0", () => {
  it('the predicate flags a raw length, a keyword and a wrong-family token, and passes both width tokens and 0', () => {
    expect(borderWidthOffenders('.a { border: 1' + 'px solid var(--oc-border); }')).toHaveLength(1);
    expect(borderWidthOffenders('.a { border: thin solid var(--oc-border); }')).toHaveLength(1);
    expect(borderWidthOffenders('.a { border: var(--oc-space-1) solid red; }')).toHaveLength(1);
    expect(borderWidthOffenders('.a { border-width: 2' + 'px; }')).toHaveLength(1);

    expect(
      borderWidthOffenders('.a { border: var(--oc-border-hairline) solid var(--oc-border); }'),
    ).toEqual([]);
    expect(borderWidthOffenders('.a { border-width: var(--oc-border-thick); }')).toEqual([]);
    expect(borderWidthOffenders('.a { border: 0; }')).toEqual([]);
    expect(borderWidthOffenders('.a { border-radius: 4' + 'px; }')).toEqual([]);
  });

  it('passes a multi-value border-width whose every term is a width token or 0, and flags any other term or count', () => {
    expect(borderWidthOffenders('.a { border-width: var(--oc-border-hairline) 0; }')).toEqual([]);
    expect(
      borderWidthOffenders(
        '.a { border-width: 0 var(--oc-border-thick) 0 var(--oc-border-hairline); }',
      ),
    ).toEqual([]);

    // A raw length term, a wrong-family token, and five terms where 1-4 are allowed.
    expect(
      borderWidthOffenders('.a { border-width: var(--oc-border-hairline) ' + '1' + 'px; }'),
    ).toHaveLength(1);
    expect(borderWidthOffenders('.a { border-width: var(--oc-space-1) 0; }')).toHaveLength(1);
    expect(borderWidthOffenders('.a { border-width: 0 0 0 0 0; }')).toHaveLength(1);
  });

  it('keeps a per-side width longhand single-valued, and lets an axis longhand take 1-2 terms', () => {
    expect(
      borderWidthOffenders('.a { border-top-width: var(--oc-border-hairline) 0; }'),
    ).toHaveLength(1);

    expect(
      borderWidthOffenders('.a { border-inline-width: var(--oc-border-hairline) 0; }'),
    ).toEqual([]);
    expect(
      borderWidthOffenders('.a { border-block-width: var(--oc-border-thick) 0; }'),
    ).toEqual([]);
    expect(
      borderWidthOffenders('.a { border-inline-width: var(--oc-border-hairline) 0 0; }'),
    ).toHaveLength(1);
  });

  it('states every border width in PodBar.module.css as --oc-border-hairline, --oc-border-thick or a bare 0', () => {
    // Non-vacuous: the population holds all three permitted shapes.
    const population = declarationsOf(css).filter((one) =>
      [...BORDER_SHORTHANDS, ...BORDER_WIDTH_LONGHANDS].includes(one.property),
    );
    expect(population.some((one) => one.value.startsWith('var(--oc-border-hairline)'))).toBe(true);
    expect(population.some((one) => one.value === 'var(--oc-border-thick)')).toBe(true);
    expect(population.some((one) => one.value === '0')).toBe(true);

    expect(borderWidthOffenders(css)).toEqual([]);
  });
});

describe("the docblock's tracking claim", () => {
  it('tracks the bypass badge with --oc-tracking-wide and no other token', () => {
    // `hygiene.test.ts`'s tracking census accepts ANY `--oc-tracking-*` token,
    // so it would pass `--oc-tracking-tight` here. This pins the one named.
    const value = declarationsOf(css).find(
      (one) => one.selector === '.bypassBadge' && one.property === 'letter-spacing',
    )?.value;
    expect(value).toBe('var(--oc-tracking-wide)');
  });
});

/**
 * The modes that show a word chip: those whose `POD_TAB_MODE_WORD` entry is not
 * null, in that table's order.
 */
const WORDED_MODES = Object.entries(POD_TAB_MODE_WORD)
  .filter(([, word]) => word !== null)
  .map(([mode]) => mode);

/**
 * The token each worded mode's chip is drawn in. Literal names, so a rule that
 * swapped two tokens fails here; the suite's TOKENS check above holds each one
 * to a name the frozen map carries.
 */
const MODE_TOKEN: Readonly<Record<string, string>> = {
  acceptEdits: '--oc-mode-accept-edits',
  plan: '--oc-mode-plan',
  dontAsk: '--oc-mode-dont-ask',
  auto: '--oc-mode-auto',
};

/** The selector of one mode's colour rule, quoted as the status dot's are. */
const modeSelector = (mode: string): string => `.modeBadge[data-mode='${mode}']`;

/** A selector that names `.modeBadge` itself, not a longer class beginning with it. */
const NAMES_MODE_BADGE = /\.modeBadge(?![\w-])/;

/** Every rule whose selector list has an entry `names` matches: its selectors and its body. */
function rulesNaming(names: RegExp): { selectors: string[]; body: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((match) => ({
      selectors: (match[1] ?? '').split(',').map((one) => one.trim()),
      body: match[2] ?? '',
    }))
    .filter((rule) => rule.selectors.some((one) => names.test(one)));
}

/** The value one rule, found by its exact selector, gives one property. */
const declared = (selector: string, property: string): string | undefined =>
  declarationsOf(css).find((one) => one.selector === selector && one.property === property)?.value;

describe("the mode chip: an outline in the bypass chip's type, coloured per mode by data-mode", () => {
  const TYPE = ['font-size', 'font-weight', 'letter-spacing'] as const;
  const typeOf = (selector: string): Record<string, string | undefined> =>
    Object.fromEntries(TYPE.map((property) => [property, declared(selector, property)]));

  it('outlines the base rule in a hairline solid border on a transparent ground', () => {
    expect(declared('.modeBadge', 'border')).toMatch(/^var\(--oc-border-hairline\) solid(?:\s|$)/);
    expect(declared('.modeBadge', 'background')).toBe('transparent');
  });

  it("sets it in the bypass chip's font size, weight and tracking", () => {
    const bypass = typeOf('.bypassBadge');
    // Control: two undefined values would compare equal, so the bypass chip's
    // three must each be declared.
    expect(TYPE.filter((property) => bypass[property] === undefined)).toEqual([]);

    expect(typeOf('.modeBadge')).toEqual(bypass);
  });

  it.each(WORDED_MODES)(
    "draws the %s chip's border-color and color from that mode's own --oc-mode-* token",
    (mode) => {
      const token = MODE_TOKEN[mode];
      if (token === undefined) {
        throw new Error(`no --oc-mode-* token is expected for the mode ${mode}`);
      }
      expect({
        'border-color': declared(modeSelector(mode), 'border-color'),
        color: declared(modeSelector(mode), 'color'),
      }).toEqual({ 'border-color': `var(${token})`, color: `var(${token})` });
    },
  );

  it('selects each worded mode by data-mode exactly once among the rules naming .modeBadge, and no other mode', () => {
    const selected = rulesNaming(NAMES_MODE_BADGE)
      .flatMap((rule) => rule.selectors)
      .flatMap((selector) =>
        [...selector.matchAll(/\[data-mode=(['"]?)([^'"\]]*)\1\]/g)].map((match) => match[2] ?? ''),
      );
    expect([...selected].sort()).toEqual([...WORDED_MODES].sort());
  });

  it('names four different --oc-mode-* tokens in the color of the four per-mode rules', () => {
    expect(WORDED_MODES).toHaveLength(4);
    const tokens = WORDED_MODES.map(
      (mode) => /^var\((--oc-mode-[\w-]+)\)$/.exec(declared(modeSelector(mode), 'color') ?? '')?.[1],
    );
    expect(tokens.filter((token) => token === undefined)).toEqual([]);
    expect(new Set(tokens).size).toBe(4);
  });

  it('references --oc-danger and --oc-danger-bg in no rule naming .modeBadge, while the same scan finds --oc-danger in .bypassBadge', () => {
    const DANGER = /--oc-danger(?:-bg)?(?![\w-])/;
    const dangerSelectors = (names: RegExp): string[][] =>
      rulesNaming(names)
        .filter((rule) => DANGER.test(rule.body))
        .map((rule) => rule.selectors);
    // Positive control: the scan finds the bypass chip's danger colours.
    expect(dangerSelectors(/\.bypassBadge(?![\w-])/)).toEqual([['.bypassBadge']]);
    expect(dangerSelectors(NAMES_MODE_BADGE)).toEqual([]);
  });

  it.each(WORDED_MODES)(
    "declares border-color and color and no other property in the .modeBadge[data-mode='%s'] rule",
    (mode) => {
      const properties = declarationsOf(css)
        .filter((one) => one.selector === modeSelector(mode))
        .map((one) => one.property);
      expect(properties.sort()).toEqual(['border-color', 'color']);
    },
  );

  it('declares it in a base rule and one single-selector rule per worded mode, and draws no word from the sheet', () => {
    expect(rulesNaming(NAMES_MODE_BADGE).map((rule) => rule.selectors)).toEqual([
      ['.modeBadge'],
      ...WORDED_MODES.map((mode) => [modeSelector(mode)]),
    ]);

    const drawing = selectorsDeclaring(/\bcontent\s*:/);
    // Positive control: the scan does find the bypass chip's drawn word.
    expect(drawing).toContain('.bypassBadge::before');
    expect(drawing.filter((one) => NAMES_MODE_BADGE.test(one))).toEqual([]);
  });
});

describe('the bypass chip keeps its danger colours and its drawn word', () => {
  it('outlines .bypassBadge in a danger hairline on the danger ground with a danger word, and draws BYPASS before it', () => {
    expect({
      border: declared('.bypassBadge', 'border'),
      background: declared('.bypassBadge', 'background'),
      color: declared('.bypassBadge', 'color'),
      content: declared('.bypassBadge::before', 'content'),
    }).toEqual({
      border: 'var(--oc-border-hairline) solid var(--oc-danger)',
      background: 'var(--oc-danger-bg)',
      color: 'var(--oc-danger)',
      content: "'BYPASS'",
    });
  });
});
