import type { LaneRowVm } from '../contracts/renderer-state';

/**
 * Whether a lane's agent is WORKING right now, decided from the lane's rail
 * row and nothing else:
 *
 *   W1. A Matriarch row is working iff `podStatus === 'running'`. Its lane
 *       `status` is never read: `LaneStatus.running` is a lifetime flag, and
 *       the Matriarch's lane stays `running` for the Pod's whole life, so it
 *       cannot say whether a turn is in flight. `PodStatus.running` can.
 *   W2. A Calf row is working iff `status === 'running'`.
 *   W3. Neither is working while `awaitingPermission` is true: the agent is
 *       waiting on the user, not working.
 *
 * Pure. In production code it is called from exactly one place,
 * `deriveLaneRail`, which carries the answer on `LaneRowVm.working` so the rail
 * and the transcript read one value. Test code calls it too: its own unit
 * tests, and the `makeRow` fixture in `lanes/test-fixtures.ts`.
 */
export function isLaneWorking(
  row: Pick<LaneRowVm, 'isMatriarch' | 'status' | 'podStatus' | 'awaitingPermission'>,
): boolean {
  if (row.awaitingPermission) return false;
  if (row.isMatriarch) return row.podStatus === 'running';
  return row.status === 'running';
}
