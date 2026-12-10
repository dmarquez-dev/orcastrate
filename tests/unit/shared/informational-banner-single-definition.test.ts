/**
 * ONE DECLARATION OF THE INFORMATIONAL-BANNER MARKER, repository-wide.
 *
 * THE RULE. The marker the lane router stamps on a displayable CLI
 * `informational` banner is declared exactly once, as
 * `INFORMATIONAL_BANNER_SUBTYPE` in `src/shared/informational-banner.ts`, and
 * every other site reads that binding. No other file in `src`, `tests` or
 * `probe` declares the marker, and no other file carries it as a quoted literal
 * in code, except the files named in `LITERAL_EXEMPT_FILES` below. Comments are
 * prose and are not scanned.
 *
 * WHY A SOURCE SCAN. The router (main program) writes the marker and the
 * transcript filter (renderer program) reads it. A copy of the value on either
 * side agrees with itself, so every test of that side alone stays green while
 * the banner silently stops matching the stored event. Only a scan over the
 * source sees two declarations at once, so the rule is enforced here rather
 * than by a `toBe` pin, which after both sides import the shared binding would
 * compare a value to itself.
 *
 * THE NEEDLE IS ASSEMBLED FROM FRAGMENTS so this file is not its own violation
 * (the marker never appears whole anywhere in this file, comments included),
 * the matchers are proved against synthetic samples before they are trusted,
 * and the walk is asserted to be real: a hygiene rule that cannot fire is worse
 * than no rule. Same shape, matchers and exemption discipline as
 * `tests/unit/shared/conversation-boundary-single-definition.test.ts`.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Anchored on this file's own location, not on `process.cwd()`, which is the
 * runner's choice and not the repository's. This needs vitest's default `node`
 * environment: under `jsdom` the same URL is `http:` and `fileURLToPath`
 * rejects it.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
  .replace(/\\/g, '/')
  .replace(/\/$/, '');

/** The trees that hold shipped and test source. */
const SCANNED_TREES: readonly string[] = ['src', 'tests', 'probe'];

/** The marker, assembled from fragments so this guard does not report itself. */
const MARKER = 'informational' + '_banner';

/**
 * The CLI's own subtype word, which is NOT the marker: the router reads it as a
 * value, and the marker merely starts with it. Cut from the needle, so every
 * sample below is built from the one assembled string.
 */
const CLI_SUBTYPE = MARKER.slice(0, MARKER.indexOf('_'));

/**
 * THE ONE MODULE ALLOWED TO DECLARE THE MARKER. Named rather than counted, so
 * a failure says which definitions exist as well as how many.
 */
const DECLARING_MODULE = 'src/shared/informational-banner.ts';

/**
 * Files permitted to carry the marker as a quoted literal WITHOUT declaring it.
 *
 * THE EXTENSION POINT IS THIS LIST AND NOTHING ELSE: a further exception is
 * added by naming the file and writing the argument down, never by relaxing
 * the rule to a glob, which would exempt every suite written afterwards
 * without anyone deciding to.
 *
 * `transcript-filter.test.ts` is the only entry. It carries the marker as a
 * VALUE PIN (`expect(INFORMATIONAL_BANNER_SUBTYPE).toBe(...)`, because the
 * marker is written into the durable event record, and reading the const on
 * both sides would compare a value to itself) and as NEAR MISSES (a versioned
 * subtype, a versioned `subtypeMarker`, the marker as a bare `data` string,
 * the marker as `thinking` text), each of which has to be spelled out to be a
 * near miss at all. Every other test reads the const and builds a near miss
 * from it. Each entry is checked below, not trusted: it must exist and must
 * carry the literal in code.
 */
const LITERAL_EXEMPT_FILES: readonly string[] = [
  'src/renderer/src/transcript/transcript-filter.test.ts',
];

/** Any of the three JavaScript string quotes. */
const QUOTE = `['"\`]`;

/**
 * A DECLARATION of the marker: a binding introduced and assigned the literal,
 * with the closing quote required so a longer string that merely starts the
 * same way is not a declaration of this marker.
 */
function declarationMatcher(marker: string): RegExp {
  return new RegExp(`\\b(?:const|let|var)\\s+\\w+\\s*(?::[^=]*)?=\\s*${QUOTE}${marker}${QUOTE}`);
}

/** The literal itself, anywhere in code: declaration or not. */
function literalMatcher(marker: string): RegExp {
  return new RegExp(`${QUOTE}${marker}`);
}

function filesUnder(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules') continue;
        walk(full);
        continue;
      }
      if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
  };
  walk(root);
  return out;
}

function scannedFiles(): string[] {
  return SCANNED_TREES.flatMap((tree) => filesUnder(`${ROOT}/${tree}`));
}

function relative(file: string): string {
  return file.slice(ROOT.length + 1);
}

/**
 * Comments are prose. A docblock has to be able to NAME the marker it is
 * explaining (only a live declaration or a live literal is the defect), so
 * every rule below reads CODE.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('the needle', () => {
  it('is the informational-banner marker, assembled rather than written', () => {
    expect(MARKER).toBe('informational' + '_banner');
  });

  it("cuts the CLI's own subtype word from the needle, and that word is not the marker", () => {
    expect(CLI_SUBTYPE).toBe('informational');
    expect(CLI_SUBTYPE).not.toBe(MARKER);
  });
});

describe('the informational-banner declaration matcher', () => {
  it('fires on a declaration in any spelling and on none of the near misses', () => {
    const declares = declarationMatcher(MARKER);

    // The three spellings a copy would actually arrive in.
    expect(declares.test(`export const X = '${MARKER}' as const;`)).toBe(true);
    expect(declares.test(`const X = '${MARKER}';`)).toBe(true);
    expect(declares.test(`const X: string = "${MARKER}";`)).toBe(true);

    // And on none of the shapes that are NOT a second definition.
    expect(declares.test(`const X = INFORMATIONAL_BANNER_SUBTYPE;`)).toBe(false);
    expect(declares.test(`expect(X).toBe('${MARKER}');`)).toBe(false);
    expect(declares.test(`{ subtype: '${MARKER}' }`)).toBe(false);
    // A longer id that merely starts the same way is a different marker.
    expect(declares.test(`const X = '${MARKER}_v2';`)).toBe(false);
  });

  it('reads code and not prose', () => {
    const declares = declarationMatcher(MARKER);
    expect(declares.test(stripComments(`/* const X = '${MARKER}'; */`))).toBe(false);
    expect(declares.test(stripComments(`// const X = '${MARKER}';`))).toBe(false);
    expect(declares.test(stripComments(`const X = '${MARKER}';`))).toBe(true);
  });
});

describe('the informational-banner literal matcher', () => {
  it('fires on the marker in each of the three quote characters', () => {
    const carries = literalMatcher(MARKER);
    expect(carries.test(`f('${MARKER}')`)).toBe(true);
    expect(carries.test(`f("${MARKER}")`)).toBe(true);
    expect(carries.test(`f(\`${MARKER}\`)`)).toBe(true);
  });

  it("does not fire on the CLI's own subtype word, which the router reads as a value", () => {
    const carries = literalMatcher(MARKER);
    expect(carries.test(`if (subtype === '${CLI_SUBTYPE}') {}`)).toBe(false);
    expect(carries.test(`if (subtype === "${CLI_SUBTYPE}") {}`)).toBe(false);
    expect(carries.test(`if (subtype === \`${CLI_SUBTYPE}\`) {}`)).toBe(false);
  });
});

describe('the informational-banner scan', () => {
  it('walks trees that exist', () => {
    // Without this the rules below report "clean" for a path that does not
    // exist. Measured from the repository root with
    //   find src tests probe -name node_modules -prune -o \( -name '*.ts' -o -name '*.tsx' \) -print | wc -l
    // which printed 393 when this guard was written (src 292, tests 99,
    // probe 2, each tree counted by the same command alone). The floor sits
    // well under that figure.
    expect(scannedFiles().length).toBeGreaterThan(300);
    for (const tree of SCANNED_TREES) {
      expect(filesUnder(`${ROOT}/${tree}`).length, `${tree}/ is empty`).toBeGreaterThan(0);
    }
  });
});

describe('the informational-banner marker has exactly one definition', () => {
  it('is declared in exactly one module, and that module is the shared one', () => {
    const declares = declarationMatcher(MARKER);
    const declaring: string[] = [];
    for (const file of scannedFiles()) {
      if (declares.test(stripComments(readFileSync(file, 'utf-8')))) declaring.push(relative(file));
    }
    expect(declaring.sort(), 'files declaring the marker').toEqual([DECLARING_MODULE]);
  });

  it('is carried as a quoted literal in code nowhere but the declaring module and the exemptions', () => {
    const files = scannedFiles();
    const carries = literalMatcher(MARKER);

    // Each exemption names a file that EXISTS and that really does carry the
    // literal in code. A stale exemption is how a deny-list quietly stops
    // covering anything, so it is checked rather than trusted.
    for (const exempt of LITERAL_EXEMPT_FILES) {
      const match = files.find((file) => relative(file) === exempt);
      expect(match, `${exempt} is exempted but not present`).toBeDefined();
      const text = stripComments(readFileSync(match as string, 'utf-8'));
      expect(carries.test(text), `${exempt} is exempted but carries no literal in CODE`).toBe(true);
    }

    const offenders: string[] = [];
    for (const file of files) {
      const path = relative(file);
      if (path === DECLARING_MODULE) continue;
      if (LITERAL_EXEMPT_FILES.includes(path)) continue;
      if (carries.test(stripComments(readFileSync(file, 'utf-8')))) offenders.push(path);
    }
    expect(offenders, 'files carrying the marker as a quoted literal').toEqual([]);
  });
});
