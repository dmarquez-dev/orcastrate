/**
 * `deletePod` on a Pod that is OPEN: the live runner is stopped exactly once
 * before the row goes, and no row is left behind.
 *
 * The lifecycle suite deletes a beached Pod, which has no runner to stop, so
 * it cannot tell a `deletePod` that disposes the session from one that drops
 * the row and leaves the runner live. This file opens the Pod first.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { makeManagerHarness, seedPod, type ManagerHarness } from './helpers';

const harnesses: ManagerHarness[] = [];

function harness(): ManagerHarness {
  const made = makeManagerHarness();
  harnesses.push(made);
  return made;
}

afterEach(async () => {
  while (harnesses.length > 0) await harnesses.pop()?.dispose();
});

describe('deletePod on an open Pod', () => {
  it('stops its runner exactly once and leaves no Pod row', async () => {
    const h = harness();
    const podId = seedPod(h, { status: 'closed' });

    await h.manager.openPod(podId);
    const runner = h.runner(podId);
    expect(runner.startCalls).toBe(1);
    expect(runner.stopCalls).toBe(0);

    await h.manager.deletePod(podId);

    expect(runner.stopCalls).toBe(1);
    expect(h.raw.getPod(podId)).toBeNull();
    expect(h.runners(podId)).toHaveLength(1);
  });
});
