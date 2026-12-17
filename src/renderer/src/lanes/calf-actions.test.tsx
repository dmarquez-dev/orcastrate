// @vitest-environment jsdom
/**
 * `useCalfStop` and `useCalfSteer`: the notice each raises, under which key,
 * and what each resolves.
 *
 * NOTHING IS MOCKED. The hooks run below the real `WorkspaceProvider` over
 * `stubOrcastrateApi` and the real `NotificationProvider`, and the notices are
 * read from the rendered region. The KEY is not in the DOM, so it is read by
 * behaviour: `dismiss(<expected key>)` on the region's own `Notifier` must
 * remove the notice, and a notice raised under one lane's key must survive an
 * outcome on another lane.
 *
 * THE WORDINGS ARE LOCAL LITERALS, so a wording change in the product fails
 * here rather than being agreed with.
 */
import { act, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import type { IpcResult } from '@shared/contracts/ipc';
import {
  NOTIFICATION_TEST_IDS,
  NotificationProvider,
  useNotify,
  type Notifier,
} from '../notifications';
import { WorkspaceProvider } from '../state';
import {
  ipcError,
  registerWorkspaceProvider,
  renderWithWorkspace,
  type StubOrcastrateApi,
} from '../test-utils';

import {
  CALF_STEER_NOTICE,
  CALF_STOP_NOTICE,
  calfSteerKey,
  calfStopKey,
  useCalfSteer,
  useCalfStop,
} from './calf-actions';

const POD = 'pod-1';
const LANE_A = 'lane-a';
const LANE_B = 'lane-b';

beforeAll(() => {
  registerWorkspaceProvider(WorkspaceProvider);
});

interface Hooks {
  stop: (podId: string, laneId: string) => Promise<boolean>;
  steer: (podId: string, laneId: string, text: string) => Promise<boolean>;
  notifier: Notifier;
}

interface Notice {
  kind: string | null;
  message: string | null;
}

function mountHooks(): { api: StubOrcastrateApi; hooks: () => Hooks } {
  let latest: Hooks | null = null;
  function Harness(): null {
    latest = { stop: useCalfStop(), steer: useCalfSteer(), notifier: useNotify() };
    return null;
  }
  const { api } = renderWithWorkspace(
    <NotificationProvider>
      <Harness />
    </NotificationProvider>,
  );
  const hooks = (): Hooks => {
    if (latest === null) throw new Error('the hook harness never rendered');
    return latest;
  };
  return { api, hooks };
}

/** Every live notice, in the region's order, as kind and visible message. */
function notices(): Notice[] {
  return screen.queryAllByTestId(NOTIFICATION_TEST_IDS.item).map((item) => ({
    kind: item.getAttribute('data-kind'),
    message: item.querySelector('p')?.textContent ?? null,
  }));
}

async function run(call: () => Promise<boolean>): Promise<boolean> {
  let resolved: boolean | undefined;
  await act(async () => {
    resolved = await call();
  });
  if (resolved === undefined) throw new Error('the hook function never resolved');
  return resolved;
}

/** Removes a notice through the region's own notifier, by key. */
function dismissByKey(hooks: () => Hooks, key: string): void {
  act(() => {
    hooks().notifier.dismiss(key);
  });
}

describe('notice wordings and keys', () => {
  it('declares the two info wordings and the per-lane keys', () => {
    expect(CALF_STOP_NOTICE).toBe('Stop requested');
    expect(CALF_STEER_NOTICE).toBe('Sent to the Matriarch to relay');
    expect(calfStopKey(LANE_A)).toBe('calf-stop:lane-a');
    expect(calfSteerKey(LANE_A)).toBe('calf-steer:lane-a');
  });
});

describe('useCalfStop', () => {
  it("raises main's message verbatim as an error keyed calf-stop:<laneId>, and resolves false, when the stop fails", async () => {
    const { api, hooks } = mountHooks();
    const message = 'pods.stopCalf refused the lane in calf-actions.test';
    api.failInvoke('podStopCalf', ipcError('NOT_RUNNING', message));

    const ok = await run(() => hooks().stop(POD, LANE_A));

    expect(ok).toBe(false);
    expect(api.calls.podStopCalf).toEqual([[POD, LANE_A]]);
    expect(notices()).toEqual([{ kind: 'error', message }]);
    // The key, read by behaviour: dismissing the lane's stop key removes it.
    dismissByKey(hooks, 'calf-stop:lane-a');
    expect(notices()).toEqual([]);
  });

  it('raises the info notice "Stop requested" keyed calf-stop:<laneId>, and resolves true, when the stop succeeds', async () => {
    const { api, hooks } = mountHooks();

    const ok = await run(() => hooks().stop(POD, LANE_A));

    expect(ok).toBe(true);
    expect(api.calls.podStopCalf).toEqual([[POD, LANE_A]]);
    expect(notices()).toEqual([{ kind: 'info', message: 'Stop requested' }]);
    dismissByKey(hooks, 'calf-stop:lane-a');
    expect(notices()).toEqual([]);
  });

  it("removes a lane's standing stop error as the retry starts, while the retry's stopCalf is still pending", async () => {
    const { api, hooks } = mountHooks();
    const message = 'pods.stopCalf refused the first stop in calf-actions.test';
    api.failInvoke('podStopCalf', ipcError('INTERNAL', message));
    await run(() => hooks().stop(POD, LANE_A));
    // Not vacuous: the standing error really is on screen before the retry.
    expect(notices()).toEqual([{ kind: 'error', message }]);

    // The retry's invoke is held open, so no outcome of the retry can be
    // what removed the standing error.
    api.clearInvokeFailure('podStopCalf');
    let release: () => void = () => {
      throw new Error('the gate was never armed');
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let pendingCalls = 0;
    const issueStop = api.pods.stopCalf;
    api.pods.stopCalf = async (podId, laneId): Promise<IpcResult<void>> => {
      pendingCalls += 1;
      await gate;
      return issueStop(podId, laneId);
    };

    const inFlight: { retry?: Promise<boolean> } = {};
    act(() => {
      inFlight.retry = hooks().stop(POD, LANE_A);
    });

    await waitFor(() => {
      expect(pendingCalls).toBe(1);
    });
    // The retry is in flight and has raised nothing yet: the error is gone.
    expect(notices()).toEqual([]);

    let resolved: boolean | undefined;
    await act(async () => {
      release();
      resolved = await inFlight.retry;
    });
    expect(resolved).toBe(true);
    expect(notices()).toEqual([{ kind: 'info', message: 'Stop requested' }]);
  });

  it('keeps a stop error on one lane after a stop on a different lane succeeds', async () => {
    const { api, hooks } = mountHooks();
    const message = 'pods.stopCalf refused lane-a in calf-actions.test';
    api.failInvoke('podStopCalf', ipcError('NOT_RUNNING', message));
    await run(() => hooks().stop(POD, LANE_A));
    api.clearInvokeFailure('podStopCalf');

    const ok = await run(() => hooks().stop(POD, LANE_B));

    expect(ok).toBe(true);
    expect(api.calls.podStopCalf).toEqual([
      [POD, LANE_A],
      [POD, LANE_B],
    ]);
    expect(notices()).toEqual([
      { kind: 'error', message },
      { kind: 'info', message: 'Stop requested' },
    ]);
  });
});

describe('useCalfSteer', () => {
  it("raises main's message verbatim as an error keyed calf-steer:<laneId>, and resolves false, when the steer fails", async () => {
    const { api, hooks } = mountHooks();
    const message = 'pods.sendToCalf refused the lane in calf-actions.test';
    api.failInvoke('podSendToCalf', ipcError('NOT_RUNNING', message));

    const ok = await run(() => hooks().steer(POD, LANE_A, 'rerun it'));

    expect(ok).toBe(false);
    expect(api.calls.podSendToCalf).toEqual([[POD, LANE_A, 'rerun it']]);
    expect(notices()).toEqual([{ kind: 'error', message }]);
    dismissByKey(hooks, 'calf-steer:lane-a');
    expect(notices()).toEqual([]);
  });

  it('raises the info notice "Sent to the Matriarch to relay" keyed calf-steer:<laneId>, and resolves true, when the steer succeeds', async () => {
    const { api, hooks } = mountHooks();

    const ok = await run(() => hooks().steer(POD, LANE_A, '  rerun it  '));

    expect(ok).toBe(true);
    // The draft reaches the bridge verbatim, whitespace and all.
    expect(api.calls.podSendToCalf).toEqual([[POD, LANE_A, '  rerun it  ']]);
    expect(notices()).toEqual([{ kind: 'info', message: 'Sent to the Matriarch to relay' }]);
    dismissByKey(hooks, 'calf-steer:lane-a');
    expect(notices()).toEqual([]);
  });

  it("replaces a lane's standing steer error when a retry on that lane succeeds", async () => {
    const { api, hooks } = mountHooks();
    const message = 'pods.sendToCalf refused the first steer in calf-actions.test';
    api.failInvoke('podSendToCalf', ipcError('INTERNAL', message));
    await run(() => hooks().steer(POD, LANE_A, 'rerun it'));
    expect(notices()).toEqual([{ kind: 'error', message }]);
    api.clearInvokeFailure('podSendToCalf');

    const ok = await run(() => hooks().steer(POD, LANE_A, 'rerun it'));

    expect(ok).toBe(true);
    expect(notices()).toEqual([{ kind: 'info', message: 'Sent to the Matriarch to relay' }]);
  });
});
