/**
 * `selfcheck`: replays the synthetic fixture (`probe/session-load/fixtures/`)
 * and compares its one session's record with values measured by driving the
 * shipped PodManager, PodRunner and store over that fixture. One line per
 * measure: `<measure> expected=<v> observed=<v> ok|MISMATCH`.
 *
 * The fixture's lines, and so what each value below stands for, are listed in
 * `probe/session-load/README.md`.
 */

import { fileURLToPath } from 'node:url';

import { loadCorpusConfig } from './config';
import { replay } from './replay';
import type { Counts, SessionRecord } from './session-record';

export const FIXTURE_CONFIG = fileURLToPath(new URL('../fixtures/corpus-config.json', import.meta.url));
export const FIXTURE_KEY = 'A#1';

type Expected = number | Counts | null;

/** The measures the self-check asserts, in print order. */
const EXPECTED: ReadonlyArray<readonly [keyof SessionRecord, Expected]> = [
  ['eventsStored', 10],
  [
    'eventsByType',
    {
      user_message: 2,
      assistant_text: 1,
      thinking: 1,
      tool_use: 1,
      tool_result: 1,
      lane_opened: 1,
      system: 2,
      malformed: 1,
    },
  ],
  ['matriarchEventsByType', { user_message: 1, thinking: 1, tool_use: 1, tool_result: 1, system: 2, malformed: 1 }],
  ['largestCalfLaneEvents', 3],
  ['largestCalfLaneEventsByType', { lane_opened: 1, user_message: 1, assistant_text: 1 }],
  ['calfLanesOpened', 1],
  ['lanesByStatus', { running: 2 }],
  ['notConvertedByType', { 'queue-operation': 1, attachment: 1 }],
  ['fedByTypeSubtype', { user: 4, assistant: 3, 'system/turn_duration': 1, '<unparseable>': 1 }],
  ['unparseableLines', 1],
  ['syntheticUserLines', 1],
  ['malformedByClass', { 'unparseable-line': 1 }],
  ['noRouteByType', {}],
  ['subagentFiles', 1],
  ['subagentFilesUnlinked', 0],
  ['diskLines', 11],
  ['firstPageEvents', 10],
  ['eventsReadAll', 10],
  ['readPages', 1],
  ['warnings', 1],
  ['errors', 0],
  // Not a count: a fixture session whose replay failed must fail the check
  // even where its zeroed measures happen to match.
  ['error', null],
];

/** Stable rendering: counts with their keys sorted, so equal maps print equally. */
function render(value: unknown): string {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    const sorted = Object.fromEntries(
      Object.entries(value as Counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    );
    return JSON.stringify(sorted);
  }
  return JSON.stringify(value) ?? 'undefined';
}

/** Returns the exit code: 0 when every measure matches, else 1. */
export async function selfcheck(out: string, print: (line: string) => void): Promise<number> {
  const config = loadCorpusConfig(FIXTURE_CONFIG);
  // The replay's own per-session line is not printed: the self-check's output
  // is its measure lines.
  const { records } = await replay({ config, out, labels: [...config.folders.keys()], limit: null }, () => undefined);
  const record = records.find((candidate) => candidate.key === FIXTURE_KEY);

  let mismatches = 0;
  for (const [measure, expected] of EXPECTED) {
    const expectedText = render(expected);
    const observedText = record === undefined ? 'missing' : render(record[measure]);
    const ok = expectedText === observedText;
    if (!ok) mismatches += 1;
    print(`${measure} expected=${expectedText} observed=${observedText} ${ok ? 'ok' : 'MISMATCH'}`);
  }
  print(`selfcheck measures=${EXPECTED.length} mismatches=${mismatches}`);
  return mismatches === 0 ? 0 : 1;
}
