/**
 * Pod forking is not a product operation. `PodManager` exposes no method that
 * copies a Pod, and the pod module exports no port onto the SDK's session fork,
 * so nothing in main can reach that SDK call.
 *
 * Both claims are asserted on the runtime objects, not on the types: a method
 * left on the class, or a re-export left in `src/main/pod/index.ts`, is
 * reachable from JavaScript whatever a type says.
 */

import { afterEach, describe, expect, it } from 'vitest';

import * as pod from '../../../src/main/pod';
import { makeManagerHarness, type ManagerHarness } from './helpers';

let h: ManagerHarness | undefined;

afterEach(async () => {
  await h?.dispose();
  h = undefined;
});

describe('no Pod fork in main', () => {
  it("PodManager has no 'forkPod' member", () => {
    h = makeManagerHarness();
    expect('forkPod' in h.manager).toBe(false);
  });

  it("the pod module namespace has no 'defaultForkSession' export", () => {
    expect('defaultForkSession' in pod).toBe(false);
  });
});
