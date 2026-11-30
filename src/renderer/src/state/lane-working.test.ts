/**
 * `isLaneWorking` over its whole input space.
 *
 * The four inputs are enumerated exhaustively: `isMatriarch` (2) x every
 * `LaneStatus` (4) x every `PodStatus` plus `null` (6) x `awaitingPermission`
 * (2) = 96 rows. The members of each union are RE-TYPED here, not imported, and
 * so is the set of rows expected to be working: a test that derived either from
 * the code under test would pass while both drifted together.
 */

import { describe, expect, it } from 'vitest';

import type { LaneStatus, PodStatus } from '@shared/contracts/events';

import { isLaneWorking } from './lane-working';

const LANE_STATUSES: readonly LaneStatus[] = ['running', 'done', 'orphaned', 'stopped'];
const POD_STATUSES: readonly (PodStatus | null)[] = [
  'closed',
  'idle',
  'running',
  'waiting',
  'beached',
  null,
];

/** `<M|C>/<status>/<podStatus>/<awaitingPermission>`: one row of the table. */
function key(
  isMatriarch: boolean,
  status: LaneStatus,
  podStatus: PodStatus | null,
  awaitingPermission: boolean,
): string {
  return `${isMatriarch ? 'M' : 'C'}/${status}/${String(podStatus)}/${String(awaitingPermission)}`;
}

/**
 * Every combination that must read as working, written out by hand: the
 * Matriarch whose Pod is running, under each of the 4 lane statuses (W1: the
 * lane status is not read), and the running Calf under each of the 6 Pod
 * statuses (W2: the Pod status is not read). None awaits permission (W3).
 */
const EXPECTED_WORKING = [
  'M/running/running/false',
  'M/done/running/false',
  'M/orphaned/running/false',
  'M/stopped/running/false',
  'C/running/closed/false',
  'C/running/idle/false',
  'C/running/running/false',
  'C/running/waiting/false',
  'C/running/beached/false',
  'C/running/null/false',
];

function enumerate(): { key: string; working: boolean }[] {
  const rows: { key: string; working: boolean }[] = [];
  for (const isMatriarch of [true, false]) {
    for (const status of LANE_STATUSES) {
      for (const podStatus of POD_STATUSES) {
        for (const awaitingPermission of [true, false]) {
          rows.push({
            key: key(isMatriarch, status, podStatus, awaitingPermission),
            working: isLaneWorking({ isMatriarch, status, podStatus, awaitingPermission }),
          });
        }
      }
    }
  }
  return rows;
}

describe('isLaneWorking across every combination of its four inputs', () => {
  it('enumerates 96 distinct combinations, so an empty or short loop cannot pass', () => {
    const rows = enumerate();
    expect(rows).toHaveLength(96);
    expect(new Set(rows.map((row) => row.key)).size).toBe(96);
  });

  it('returns true for exactly the 10 hand-listed rows and false for the other 86', () => {
    const working = enumerate()
      .filter((row) => row.working)
      .map((row) => row.key);
    expect(working).toHaveLength(10);
    expect(new Set(working)).toEqual(new Set(EXPECTED_WORKING));
  });
});

describe('isLaneWorking, one rule at a time', () => {
  it('a Matriarch whose lane is running but whose Pod is idle is not working (W1)', () => {
    expect(
      isLaneWorking({ isMatriarch: true, status: 'running', podStatus: 'idle', awaitingPermission: false }),
    ).toBe(false);
  });

  it('a running Calf is working while the Pod is idle (W2)', () => {
    expect(
      isLaneWorking({ isMatriarch: false, status: 'running', podStatus: null, awaitingPermission: false }),
    ).toBe(true);
  });

  it('a running Calf or a Matriarch with a running Pod awaiting permission is not working (W3)', () => {
    expect(
      isLaneWorking({ isMatriarch: false, status: 'running', podStatus: null, awaitingPermission: true }),
    ).toBe(false);
    expect(
      isLaneWorking({ isMatriarch: true, status: 'running', podStatus: 'running', awaitingPermission: true }),
    ).toBe(false);
  });
});
