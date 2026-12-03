// @vitest-environment jsdom
/**
 * `PodsChrome`'s delete path for a Pod with a live process.
 *
 * Delete is offered for every Pod, an open one included, and the confirmation
 * is still the only route to `pods.delete`: activating the tab's Delete control
 * opens the dialog and calls nothing, and only the dialog's confirm reaches
 * main.
 *
 * Everything is real: `PodsChrome`, the Pod bar beneath it, the real
 * `NotificationProvider`, and the real `WorkspaceProvider` over
 * `stubOrcastrateApi`, which lists one `'idle'` Pod.
 *
 * The Pod deleted here is never acted on afterwards: the store tombstones a
 * deleted Pod and refuses later writes to it, so a test that went on would be
 * testing the tombstone.
 */
import { act, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { testId } from '../shell/contract-runtime';
import { NotificationProvider } from '../notifications';
import { WorkspaceProvider } from '../state';
import {
  makeStubPod,
  registerWorkspaceProvider,
  renderWithWorkspace,
  stubOrcastrateApi,
  type StubOrcastrateApi,
} from '../test-utils';
import { DELETE_POD_TEST_IDS } from './DeletePodDialog';
import { POD_TAB_DELETE_TEST_ID } from './PodTab';
import { PodsChrome } from './PodsChrome';

const OPEN_ID = 'pod-open-idle';
const OPEN_TITLE = 'Alpha';

beforeAll(() => {
  registerWorkspaceProvider(WorkspaceProvider);
});

/** Mounts the real chrome over a stub listing exactly one `'idle'` Pod. */
async function mountChrome(): Promise<StubOrcastrateApi> {
  const api = stubOrcastrateApi({
    pods: {
      list: async () => ({
        ok: true,
        value: [makeStubPod({ id: OPEN_ID, title: OPEN_TITLE, status: 'idle' })],
      }),
    },
  });
  renderWithWorkspace(
    <NotificationProvider>
      <PodsChrome dialogOpen={false} onDismissNewPod={() => {}} onRequestNewPod={() => {}} />
    </NotificationProvider>,
    { api },
  );
  await screen.findByTestId(testId(POD_TAB_DELETE_TEST_ID, OPEN_ID));
  return api;
}

describe('PodsChrome delete of an open Pod', () => {
  it('opens the confirmation from the Delete control of an idle Pod and deletes nothing yet', async () => {
    const api = await mountChrome();
    // Present-first: no dialog before the control is activated.
    expect(screen.queryByTestId(DELETE_POD_TEST_IDS.dialog)).toBeNull();

    await act(async () => {
      screen.getByTestId(testId(POD_TAB_DELETE_TEST_ID, OPEN_ID)).click();
    });

    const dialog = await screen.findByTestId(DELETE_POD_TEST_IDS.dialog);
    expect(dialog.textContent).toContain(OPEN_TITLE);
    expect(api.calls.podDelete).toEqual([]);
  });

  it('deletes the idle Pod exactly once, without its session file, when the dialog is confirmed', async () => {
    const api = await mountChrome();

    await act(async () => {
      screen.getByTestId(testId(POD_TAB_DELETE_TEST_ID, OPEN_ID)).click();
    });
    await screen.findByTestId(DELETE_POD_TEST_IDS.dialog);
    expect(api.calls.podDelete).toEqual([]);

    await act(async () => {
      screen.getByTestId(DELETE_POD_TEST_IDS.confirm).click();
    });

    await waitFor(() => {
      expect(api.calls.podDelete).toEqual([[{ podId: OPEN_ID, deleteSession: false }]]);
    });
  });
});
