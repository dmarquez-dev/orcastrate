// @vitest-environment jsdom
/**
 * Start and Resume, driven through the assembled app.
 *
 * The app is mounted as `main.tsx` mounts it — `WorkspaceProvider` over a stub
 * api, `App` inside — so the path under test is the real one: the composer's
 * Start or Resume control, `App`'s `onStart`, `usePodStart`, the `openPod`
 * action, and the IPC the stub records.
 *
 * ONE `pods.list` REPLY HOLDS BOTH CLOSED PODS, so the verb the control shows
 * can only come from each Pod's own row: Alpha has a stored session id and
 * reads Resume, Bravo has none and reads Start. Alpha is leftmost, so it is
 * the Pod the app selects on startup.
 *
 * `pods.open` AND `pods.reconnect` ARE OVERRIDDEN WITH SPIES. An override
 * replaces the stub's own recording, so the tests read the spies' calls. The
 * open spy resolves the listed row with status `'idle'`, so the notice names
 * the listed title and the Pod reads open once the result is applied.
 */

import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { Pod, PodId } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';
import { COMPOSER_START_TEST_ID } from '../composer';
import { TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import {
  ALPHA_ID,
  BRAVO_ID,
  MATRIARCH,
  POD_ALPHA,
  POD_BRAVO,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from '../__tests__/harness';
import { stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

installUnhandledRejectionGuard();

afterEach(() => {
  cleanup();
});

/** Closed, with a stored session id: its control reads Resume. */
const ALPHA_CLOSED: Pod = { ...POD_ALPHA, status: 'closed', ccSessionId: 'cc-session-alpha' };
/** Closed, never run: its control reads Start. */
const BRAVO_CLOSED: Pod = { ...POD_BRAVO, status: 'closed', ccSessionId: null };

type PodCall = (podId: PodId) => Promise<IpcResult<Pod>>;

interface StartHarness {
  readonly api: StubOrcastrateApi;
  readonly open: Mock<PodCall>;
  readonly reconnect: Mock<PodCall>;
}

function startApi(): StartHarness {
  const rows = [ALPHA_CLOSED, BRAVO_CLOSED];
  const rowOf = (podId: PodId): Pod => {
    const row = rows.find((candidate) => candidate.id === podId);
    if (row === undefined) throw new Error(`no listed Pod with id ${podId}`);
    return row;
  };
  const resolveOpen: PodCall = async (podId) => ({
    ok: true,
    value: { ...rowOf(podId), status: 'idle' },
  });
  const open = vi.fn(resolveOpen);
  const reconnect = vi.fn(resolveOpen);
  const api = stubOrcastrateApi({
    pods: {
      list: async () => ({ ok: true, value: rows }),
      open,
      reconnect,
    },
    lanes: { list: async () => ({ ok: true, value: [MATRIARCH] }) },
  });
  return { api, open, reconnect };
}

const textarea = (): HTMLTextAreaElement =>
  screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;

describe('Resume on a closed Pod with a stored session', () => {
  it('reads Resume, issues pods.open once for that Pod and no pods.reconnect, and shows "Pod resumed: Alpha"', async () => {
    const user = userEvent.setup();
    const { api, open, reconnect } = startApi();
    mountWorkspace(api);

    const control = await screen.findByTestId(COMPOSER_START_TEST_ID);
    expect(control.textContent).toBe('Resume');

    await user.click(control);

    expect(await screen.findByText(`Pod resumed: ${ALPHA_CLOSED.title}`)).toBeDefined();
    await flushPendingWork();
    expect(open.mock.calls).toEqual([[ALPHA_ID]]);
    expect(reconnect.mock.calls).toEqual([]);
  });
});

describe('Start on a closed Pod that has never run', () => {
  it('reads Start after a tab click to it, and shows "Pod started: Bravo"', async () => {
    const user = userEvent.setup();
    const { api, open, reconnect } = startApi();
    mountWorkspace(api);
    expect((await screen.findByTestId(COMPOSER_START_TEST_ID)).textContent).toBe('Resume');

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, BRAVO_ID)));
    await flushPendingWork();
    // Selecting the tab opened nothing.
    expect(open.mock.calls).toEqual([]);

    const control = screen.getByTestId(COMPOSER_START_TEST_ID);
    expect(control.textContent).toBe('Start');
    await user.click(control);

    expect(await screen.findByText(`Pod started: ${BRAVO_CLOSED.title}`)).toBeDefined();
    await flushPendingWork();
    expect(open.mock.calls).toEqual([[BRAVO_ID]]);
    expect(reconnect.mock.calls).toEqual([]);
  });
});

describe('the composer after a successful Start', () => {
  it('is enabled, drops the control, and takes typed text with no click', async () => {
    const user = userEvent.setup();
    const { api } = startApi();
    mountWorkspace(api);
    await screen.findByTestId(COMPOSER_START_TEST_ID);

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, BRAVO_ID)));
    await flushPendingWork();
    expect(textarea().readOnly).toBe(true);
    await user.click(screen.getByTestId(COMPOSER_START_TEST_ID));

    await screen.findByText(`Pod started: ${BRAVO_CLOSED.title}`);
    await waitFor(() => {
      expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();
    });
    expect(screen.queryByTestId('composer-disabled-note')).toBeNull();
    expect(textarea().readOnly).toBe(false);

    await user.keyboard('hello');

    expect(textarea().value).toBe('hello');
  });
});
