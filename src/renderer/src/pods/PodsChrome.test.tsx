// @vitest-environment jsdom
/**
 * `PodsChrome`'s delete path for a Pod with a live process, its Pod settings
 * dialog, and the request its create sends.
 *
 * Delete is offered for every Pod, an open one included, and the confirmation
 * is still the only route to `pods.delete`: activating the tab's Delete control
 * opens the dialog and calls nothing, and only the dialog's confirm reaches
 * main.
 *
 * The settings dialog opens from the tab's settings button, prefilled from
 * the Pod, and its Save is the only route to `pods.update` from it.
 *
 * Everything is real: `PodsChrome`, the Pod bar beneath it, the real
 * `NotificationProvider`, and the real `WorkspaceProvider` over
 * `stubOrcastrateApi`.
 *
 * The Pod deleted here is never acted on afterwards: the store tombstones a
 * deleted Pod and refuses later writes to it, so a test that went on would be
 * testing the tombstone.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';

import type { Pod } from '@shared/contracts/events';
import { TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import { NOTIFICATION_TEST_IDS, NotificationProvider } from '../notifications';
import { WorkspaceProvider } from '../state';
import {
  ipcError,
  makeStubPod,
  registerWorkspaceProvider,
  renderWithWorkspace,
  stubOrcastrateApi,
  type StubOrcastrateApi,
} from '../test-utils';
import { DELETE_POD_TEST_IDS } from './DeletePodDialog';
import { POD_SETTINGS_DIALOG_TEST_ID } from './PodSettingsDialog';
import { POD_TAB_DELETE_TEST_ID, POD_TAB_SETTINGS_TEST_ID } from './PodTab';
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

/**
 * A Pod on the custom base URL backend, with one variable the backend does
 * not claim, a model, and a stored auth token.
 */
const GATEWAY_OVERRIDES = { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9', CI: '1' };
const GATEWAY: Pod = makeStubPod({
  id: 'pod-gateway',
  title: 'Gateway',
  status: 'closed',
  envOverrides: GATEWAY_OVERRIDES,
  model: 'haiku',
  secretNames: ['ANTHROPIC_AUTH_TOKEN'],
});

/** The dialog's accessible name for `GATEWAY`, spelled out. */
const GATEWAY_DIALOG_NAME = 'Pod settings: Gateway';

type User = ReturnType<typeof userEvent.setup>;

/** Typing several characters: no per-key delay. */
const fastUser = (): User => userEvent.setup({ delay: null });

/** Mounts the real chrome over a stub listing exactly `GATEWAY`. */
async function mountGateway(api: StubOrcastrateApi = gatewayApi()): Promise<StubOrcastrateApi> {
  renderWithWorkspace(
    <NotificationProvider>
      <PodsChrome dialogOpen={false} onDismissNewPod={() => {}} onRequestNewPod={() => {}} />
    </NotificationProvider>,
    { api },
  );
  await screen.findByTestId(testId(POD_TAB_SETTINGS_TEST_ID, GATEWAY.id));
  return api;
}

function gatewayApi(): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [GATEWAY] }) },
  });
}

/** Presses Gateway's settings button and returns the dialog it opened. */
async function openGatewaySettings(user: User): Promise<HTMLElement> {
  await user.click(screen.getByTestId(testId(POD_TAB_SETTINGS_TEST_ID, GATEWAY.id)));
  return screen.findByRole('dialog', { name: GATEWAY_DIALOG_NAME });
}

/** The single `pods.update` request sent, after waiting for exactly one. */
async function soleUpdateRequest(api: StubOrcastrateApi): Promise<Record<string, unknown>> {
  await waitFor(() => {
    expect(api.calls.podUpdate).toHaveLength(1);
  });
  const [request] = api.calls.podUpdate[0] ?? [];
  if (request === undefined) throw new Error('pods.update was called with no argument');
  return request as Record<string, unknown>;
}

function inputOf(element: HTMLElement): HTMLInputElement {
  if (!(element instanceof HTMLInputElement)) throw new Error('the labelled control is not an input');
  return element;
}

describe('the Pod settings dialog, opened from the tab', () => {
  it('opens a modal dialog named for the Pod, with the custom base URL backend chosen and its URL filled in', async () => {
    const user = fastUser();
    await mountGateway();
    // Present-first: nothing is open before the button is pressed.
    expect(screen.queryByRole('dialog')).toBeNull();

    const dialog = await openGatewaySettings(user);

    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('data-testid')).toBe(POD_SETTINGS_DIALOG_TEST_ID);
    const custom = inputOf(within(dialog).getByRole('radio', { name: 'Custom base URL' }));
    expect(custom.checked).toBe(true);
    expect(inputOf(within(dialog).getByLabelText('Base URL')).value).toBe('http://127.0.0.1:9');
  });

  it("fills the Model field with the Pod's model", async () => {
    const user = fastUser();
    await mountGateway();
    const dialog = await openGatewaySettings(user);

    expect(inputOf(within(dialog).getByLabelText('Model')).value).toBe('haiku');
  });

  it('fills the first other-variable row with the variable the backend does not claim', async () => {
    const user = fastUser();
    await mountGateway();
    const dialog = await openGatewaySettings(user);

    expect(inputOf(within(dialog).getByLabelText('Variable 1 name')).value).toBe('CI');
    expect(inputOf(within(dialog).getByLabelText('Variable 1 value')).value).toBe('1');
  });

  it('shows a stored auth token as set, with no control holding its value', async () => {
    const user = fastUser();
    await mountGateway();
    const dialog = await openGatewaySettings(user);

    expect(within(dialog).getByText('Set. The value is not shown.')).toBeDefined();
    expect(within(dialog).queryByLabelText('Auth token')).toBeNull();

    // Positive control for the absence: the same query finds the input once
    // the user asks to replace the token.
    await user.click(within(dialog).getByRole('button', { name: 'Replace Auth token' }));
    expect(inputOf(within(dialog).getByLabelText('Auth token')).value).toBe('');
  });
});

describe("the Pod settings dialog's Save", () => {
  it("sends the Pod's overrides and model, and no secrets key, when nothing was edited", async () => {
    const user = fastUser();
    const api = await mountGateway();
    const dialog = await openGatewaySettings(user);

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const request = await soleUpdateRequest(api);
    expect(request).toStrictEqual({
      podId: GATEWAY.id,
      envOverrides: GATEWAY_OVERRIDES,
      model: 'haiku',
    });
    expect('secrets' in request).toBe(false);
  });

  it('sends the auth token as null after Clear', async () => {
    const user = fastUser();
    const api = await mountGateway();
    const dialog = await openGatewaySettings(user);

    await user.click(within(dialog).getByRole('button', { name: 'Clear Auth token' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const request = await soleUpdateRequest(api);
    expect(request['secrets']).toStrictEqual({ ANTHROPIC_AUTH_TOKEN: null });
  });

  it('sends the new auth token after Replace', async () => {
    const user = fastUser();
    const api = await mountGateway();
    const dialog = await openGatewaySettings(user);

    await user.click(within(dialog).getByRole('button', { name: 'Replace Auth token' }));
    await user.type(within(dialog).getByLabelText('Auth token'), 'new-token');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const request = await soleUpdateRequest(api);
    expect(request['secrets']).toStrictEqual({ ANTHROPIC_AUTH_TOKEN: 'new-token' });
  });

  it("sends Amazon Bedrock's variables without the base URL, and clears the stored token, after a backend switch", async () => {
    const user = fastUser();
    const api = await mountGateway();
    const dialog = await openGatewaySettings(user);

    await user.click(within(dialog).getByRole('radio', { name: 'Amazon Bedrock' }));
    await user.type(within(dialog).getByLabelText('AWS region'), 'us-east-1');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    const request = await soleUpdateRequest(api);
    const envOverrides = request['envOverrides'] as Record<string, string>;
    expect(envOverrides['CLAUDE_CODE_USE_BEDROCK']).toBe('1');
    expect(envOverrides['AWS_REGION']).toBe('us-east-1');
    expect(Object.keys(envOverrides)).not.toContain('ANTHROPIC_BASE_URL');
    expect(request['secrets']).toStrictEqual({ ANTHROPIC_AUTH_TOKEN: null });
  });

  it("stays open with main's message in an alert, keeping what was typed, when the save fails", async () => {
    const message = 'Cannot store ANTHROPIC_AUTH_TOKEN: encryption is not available on this system';
    const user = fastUser();
    const api = await mountGateway();
    api.failInvoke('podUpdate', ipcError('UNSUPPORTED', message));
    const dialog = await openGatewaySettings(user);

    const model = inputOf(within(dialog).getByLabelText('Model'));
    await user.clear(model);
    await user.type(model, 'sonnet');
    await user.click(within(dialog).getByRole('button', { name: 'Replace Auth token' }));
    await user.type(within(dialog).getByLabelText('Auth token'), 'new-token');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await soleUpdateRequest(api);

    await waitFor(() => {
      // The dialog stays open: checked first, so a dialog that closed fails
      // here rather than on the alert lookup below.
      expect(screen.queryByTestId(POD_SETTINGS_DIALOG_TEST_ID)).toBe(dialog);
      expect(within(dialog).getByRole('alert').textContent).toBe(message);
    });
    expect(inputOf(within(dialog).getByLabelText('Model')).value).toBe('sonnet');
    expect(inputOf(within(dialog).getByLabelText('Auth token')).value).toBe('new-token');
  });

  it('closes and raises the saved notice when the save succeeds', async () => {
    const user = fastUser();
    const api = await mountGateway();
    const dialog = await openGatewaySettings(user);

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await soleUpdateRequest(api);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      const viewport = screen.getByTestId(NOTIFICATION_TEST_IDS.viewport);
      const saved = [
        ...viewport.querySelectorAll<HTMLElement>(`[data-testid="${NOTIFICATION_TEST_IDS.item}"]`),
      ].filter(
        (item) =>
          item.getAttribute('data-kind') === 'success' &&
          (item.textContent ?? '').includes('Pod settings saved: Gateway'),
      );
      expect(saved).toHaveLength(1);
    });
  });
});

describe("PodsChrome's create request", () => {
  it('carries the model and the auth token the New Pod dialog was given', async () => {
    const user = fastUser();
    const api = stubOrcastrateApi();
    renderWithWorkspace(
      <NotificationProvider>
        <PodsChrome dialogOpen onDismissNewPod={() => {}} onRequestNewPod={() => {}} />
      </NotificationProvider>,
      { api },
    );

    await user.type(await screen.findByTestId(TEST_IDS.newPodTitleInput), 'Fresh');
    await user.click(screen.getByTestId(TEST_IDS.newPodBrowseButton));
    await waitFor(() => {
      expect(screen.getByTestId(TEST_IDS.newPodCwdDisplay).textContent).toBe('/stub/workspace');
    });
    await user.click(screen.getByRole('radio', { name: 'Custom base URL' }));
    await user.type(screen.getByLabelText('Base URL'), 'http://127.0.0.1:9');
    await user.type(screen.getByLabelText('Auth token'), 'create-token');
    await user.type(screen.getByLabelText('Model'), 'opus');
    await user.click(screen.getByTestId(TEST_IDS.newPodSubmit));

    await waitFor(() => {
      expect(api.calls.podCreate).toHaveLength(1);
    });
    expect(api.calls.podCreate[0]).toStrictEqual([
      {
        title: 'Fresh',
        cwd: '/stub/workspace',
        permissionMode: 'default',
        envOverrides: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' },
        model: 'opus',
        secrets: { ANTHROPIC_AUTH_TOKEN: 'create-token' },
      },
    ]);
  });
});
