// @vitest-environment jsdom
/**
 * The CLI-reported permission mode, end to end through the workspace store: a
 * `podPermissionMode` push from the stub bridge reaches the Pod tab's bypass
 * badge and its mode chip, with nothing below `App` rendered directly.
 *
 * A push to `bypassPermissions` brings the bypass badge up on a tab that had
 * none, and a push away from it takes the badge down while the tab stays. A
 * push to a mode with a `POD_TAB_MODE_WORD` entry brings the mode chip up with
 * that word, and a push to `default` or `bypassPermissions` takes it down.
 */

import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { PermissionMode } from '@shared/contracts/events';

import { POD_TAB_MODE_WORD, TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import { makeStubPod, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import { installUnhandledRejectionGuard, mountWorkspace } from './harness';

installUnhandledRejectionGuard();

const POD_ID = 'pod-mode';

/** A stub whose `pods.list` answers one Pod, in `permissionMode`. */
function oneListedPod(permissionMode: PermissionMode): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: {
      list: async () => ({
        ok: true,
        value: [makeStubPod({ id: POD_ID, title: 'Mode Pod', permissionMode })],
      }),
    },
  });
}

/** Every element carrying a mode chip's test id, anywhere in the document. */
const modeChips = (): Element[] => [...document.querySelectorAll('[data-testid^="pod-tab-mode:"]')];

describe("the Pod tab's bypass badge and mode chip follow podPermissionMode pushes", () => {
  it("shows the badge after a push to 'bypassPermissions' for a Pod listed in 'default'", async () => {
    const api = oneListedPod('default');
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, POD_ID));
    expect(screen.queryByTestId(testId(TEST_IDS.podTabBypassBadge, POD_ID))).toBeNull();

    await act(async () => {
      api.emit.podPermissionMode({ podId: POD_ID, permissionMode: 'bypassPermissions' });
    });

    expect(await screen.findByTestId(testId(TEST_IDS.podTabBypassBadge, POD_ID))).toBeDefined();
  });

  it("hides the badge and keeps the tab after a push to 'plan' for a Pod listed in 'bypassPermissions'", async () => {
    const api = oneListedPod('bypassPermissions');
    mountWorkspace(api);

    expect(await screen.findByTestId(testId(TEST_IDS.podTabBypassBadge, POD_ID))).toBeDefined();

    await act(async () => {
      api.emit.podPermissionMode({ podId: POD_ID, permissionMode: 'plan' });
    });

    expect(screen.queryByTestId(testId(TEST_IDS.podTabBypassBadge, POD_ID))).toBeNull();
    expect(screen.getByTestId(testId(TEST_IDS.podTab, POD_ID))).toBeDefined();
  });

  it("shows the mode chip with the plan word after a push to 'plan' for a Pod listed in 'default'", async () => {
    const api = oneListedPod('default');
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, POD_ID));
    expect(modeChips()).toHaveLength(0);

    await act(async () => {
      api.emit.podPermissionMode({ podId: POD_ID, permissionMode: 'plan' });
    });

    const chip = await screen.findByTestId(testId(TEST_IDS.podTabModeBadge, POD_ID));
    expect(chip.textContent).toBe(POD_TAB_MODE_WORD.plan);
  });

  it("hides the mode chip and keeps the tab after a push to 'default' for a Pod listed in 'plan'", async () => {
    const api = oneListedPod('plan');
    mountWorkspace(api);

    const chip = await screen.findByTestId(testId(TEST_IDS.podTabModeBadge, POD_ID));
    expect(chip.textContent).toBe(POD_TAB_MODE_WORD.plan);

    await act(async () => {
      api.emit.podPermissionMode({ podId: POD_ID, permissionMode: 'default' });
    });

    expect(modeChips()).toHaveLength(0);
    expect(screen.getByTestId(testId(TEST_IDS.podTab, POD_ID))).toBeDefined();
  });

  it("swaps the mode chip for the bypass badge after a push to 'bypassPermissions' for a Pod listed in 'plan'", async () => {
    const api = oneListedPod('plan');
    mountWorkspace(api);

    expect(await screen.findByTestId(testId(TEST_IDS.podTabModeBadge, POD_ID))).toBeDefined();

    await act(async () => {
      api.emit.podPermissionMode({ podId: POD_ID, permissionMode: 'bypassPermissions' });
    });

    expect(await screen.findByTestId(testId(TEST_IDS.podTabBypassBadge, POD_ID))).toBeDefined();
    expect(modeChips()).toHaveLength(0);
  });
});
