/**
 * ONE DECLARATION OF EACH CONVERSATION-BOUNDARY MARKER, repository-wide.
 *
 * THE RULE. The two markers the lane router stamps on a conversation boundary
 * (the `/clear` marker and the `/compact` marker) are each declared exactly
 * once, in `src/shared/conversation-boundary.ts`, and every other site reads
 * that binding. No other file in `src`, `tests` or `probe` declares either
 * marker, and no other file carries either one as a quoted literal in code,
 * except the files named in `LITERAL_EXEMPT_FILES` below.
 *
 * WHY A SOURCE SCAN. The router (main program) writes the marker and the
 * transcript filter (renderer program) reads it. A copy of the value on either
 * side agrees with itself, so every test of that side alone stays green while
 * the divider silently stops matching the stored event. Only a scan over the
 * source sees two declarations at once, so the rule is enforced here rather
 * than by a `toBe` pin, which after both sides import the shared binding would
 * compare a value to itself.
 *
 * THE NEEDLES ARE ASSEMBLED FROM FRAGMENTS so this file is not its own
 * violation, the matchers are proved against synthetic samples before they are
 * trusted, and the walk is asserted to be real: a hygiene rule that cannot
 * fire is worse than no rule. Same shape, and same exemption discipline, as
 * `tests/unit/pod-manager/marker-single-definition.test.ts`.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Anchored on this file's own location, not on `process.cwd()`, which is the
 * runner's choice and not the repository's.
 */
const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
  .replace(/\\/g, '/')
  .replace(/\/$/, '');

/** The trees that hold shipped and test source. */
const SCANNED_TREES: readonly string[] = ['src', 'tests', 'probe'];

const PREFIX = 'conversation';

/**
 * Both markers, each assembled from fragments so this guard does not report
 * itself. `name` labels the cases; `value` is the needle.
 */
const MARKERS: readonly { name: string; value: string }[] = [
  { name: 'cleared', value: PREFIX + '_cleared' },
  { name: 'compacted', value: PREFIX + '_compacted' },
];

/**
 * THE ONE MODULE ALLOWED TO DECLARE EITHER MARKER. Named rather than counted,
 * so a failure says which definitions exist as well as how many.
 */
const DECLARING_MODULE = 'src/shared/conversation-boundary.ts';

/**
 * Files permitted to carry a marker as a quoted literal WITHOUT declaring it.
 *
 * THE EXTENSION POINT IS THIS LIST AND NOTHING ELSE: a further exception is
 * added by naming the file and writing the argument down, never by relaxing
 * the rule to a glob, which would exempt every suite written afterwards
 * without anyone deciding to.
 *
 * `transcript-filter.test.ts` is the only entry. It carries the markers as
 * VALUE PINS (`expect(CONVERSATION_CLEARED_SUBTYPE).toBe(...)`, because the
 * marker is written into the durable event record, and reading the const on
 * both sides would compare a value to itself) and as NEAR MISSES (a versioned
 * subtype, the marker as a `data` string, the marker as `thinking` text), each
 * of which has to be spelled out to be a near miss at all.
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

describe.each(MARKERS)('the $name marker-declaration matcher', ({ value: marker }) => {
  it('fires on a declaration in any spelling and on none of the near misses', () => {
    const declares = declarationMatcher(marker);

    // The three spellings a copy would actually arrive in.
    expect(declares.test(`export const X = '${marker}' as const;`)).toBe(true);
    expect(declares.test(`const X = '${marker}';`)).toBe(true);
    expect(declares.test(`const X: string = "${marker}";`)).toBe(true);

    // And on none of the shapes that are NOT a second definition.
    expect(declares.test(`const X = CONVERSATION_CLEARED_SUBTYPE;`)).toBe(false);
    expect(declares.test(`const X = CONVERSATION_COMPACTED_SUBTYPE;`)).toBe(false);
    expect(declares.test(`expect(X).toBe('${marker}');`)).toBe(false);
    expect(declares.test(`{ subtype: '${marker}' }`)).toBe(false);
    // A longer id that merely starts the same way is a different marker.
    expect(declares.test(`const X = '${marker}_v2';`)).toBe(false);
  });

  it('reads code and not prose', () => {
    const declares = declarationMatcher(marker);
    expect(declares.test(stripComments(`/* const X = '${marker}'; */`))).toBe(false);
    expect(declares.test(stripComments(`// const X = '${marker}';`))).toBe(false);
    expect(declares.test(stripComments(`const X = '${marker}';`))).toBe(true);
  });
});

describe('the needles', () => {
  it('are the two boundary markers, assembled rather than written', () => {
    expect(MARKERS.map((m) => m.value)).toEqual([
      'conversation' + '_cleared',
      'conversation' + '_compacted',
    ]);
  });
});

describe('the conversation-boundary scan', () => {
  it('walks trees that exist', () => {
    // Without this the rules below report "clean" for a path that does not
    // exist. The floor sits well under the count `find src tests probe -name
    // node_modules -prune -o ( -name '*.ts' -o -name '*.tsx' ) -print | wc -l`
    // gave when this guard was written.
    expect(scannedFiles().length).toBeGreaterThan(300);
    for (const tree of SCANNED_TREES) {
      expect(filesUnder(`${ROOT}/${tree}`).length, `${tree}/ is empty`).toBeGreaterThan(0);
    }
  });
});

describe.each(MARKERS)('the $name boundary marker has exactly one definition', ({ value: marker }) => {
  it('is declared in exactly one module, and that module is the shared one', () => {
    const declares = declarationMatcher(marker);
    const declaring: string[] = [];
    for (const file of scannedFiles()) {
      if (declares.test(stripComments(readFileSync(file, 'utf-8')))) declaring.push(relative(file));
    }
    expect(declaring.sort(), 'files declaring the marker').toEqual([DECLARING_MODULE]);
  });

  it('is carried as a quoted literal in code nowhere but the declaring module and the exemptions', () => {
    const files = scannedFiles();
    const carries = literalMatcher(marker);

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
