// @vitest-environment jsdom
/**
 * The Pod settings dialog's own behaviour: its next-start note, when Save is
 * held back, and how Cancel and Escape close it.
 *
 * The note and the required-field rule are the dialog's alone, so those tests
 * render it directly with data and callbacks. Save while in flight, Cancel and
 * Escape are about what reaches main and where focus goes, so those mount the
 * real `PodsChrome` over `stubOrcastrateApi` and press the tab's real settings
 * button.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import type { Pod } from '@shared/contracts/events';
import type { IpcResult, UpdatePodRequest } from '@shared/contracts/ipc';
import { NotificationProvider } from '../notifications';
import { testId } from '../shell/contract-runtime';
import { WorkspaceProvider } from '../state';
import {
  makeStubPod,
  registerWorkspaceProvider,
  renderWithWorkspace,
  stubOrcastrateApi,
  type StubOrcastrateApi,
} from '../test-utils';
import {
  POD_SETTINGS_DIALOG_TEST_ID,
  POD_SETTINGS_NEXT_START_NOTE,
  PodSettingsDialog,
} from './PodSettingsDialog';
import { POD_TAB_SETTINGS_TEST_ID } from './PodTab';
import { PodsChrome } from './PodsChrome';

beforeAll(() => {
  registerWorkspaceProvider(WorkspaceProvider);
});

/** A Pod on the custom base URL backend, whose Base URL is required. */
const GATEWAY: Pod = makeStubPod({
  id: 'pod-gateway',
  title: 'Gateway',
  status: 'closed',
  envOverrides: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' },
  model: null,
  secretNames: [],
});

const NOTE = 'Changes take effect the next time this Pod starts.';

type User = ReturnType<typeof userEvent.setup>;

const fastUser = (): User => userEvent.setup({ delay: null });

function inputOf(element: HTMLElement): HTMLInputElement {
  if (!(element instanceof HTMLInputElement)) throw new Error('the labelled control is not an input');
  return element;
}

function buttonOf(element: HTMLElement): HTMLButtonElement {
  if (!(element instanceof HTMLButtonElement)) throw new Error('the control is not a button');
  return element;
}

/** Renders the dialog alone, for `pod`, with recording callbacks. */
function renderDialog(pod: Pod = GATEWAY) {
  const onCancel = vi.fn();
  const onSave = vi.fn();
  const result = render(
    <PodSettingsDialog
      error={null}
      fallbackFocusRef={{ current: null }}
      onCancel={onCancel}
      onSave={onSave}
      pod={pod}
      submitting={false}
    />,
  );
  return { ...result, onCancel, onSave };
}

/** Mounts the real chrome over `api`, which lists exactly `GATEWAY`. */
async function mountGateway(api: StubOrcastrateApi): Promise<void> {
  renderWithWorkspace(
    <NotificationProvider>
      <PodsChrome dialogOpen={false} onDismissNewPod={() => {}} onRequestNewPod={() => {}} />
    </NotificationProvider>,
    { api },
  );
  await screen.findByTestId(testId(POD_TAB_SETTINGS_TEST_ID, GATEWAY.id));
}

function gatewayApi(overrides: Parameters<typeof stubOrcastrateApi>[0] = {}): StubOrcastrateApi {
  return stubOrcastrateApi({
    ...overrides,
    pods: { list: async () => ({ ok: true, value: [GATEWAY] }), ...overrides.pods },
  });
}

/** Presses Gateway's settings button and returns the button and the dialog. */
async function openGatewaySettings(user: User): Promise<{ opener: HTMLElement; dialog: HTMLElement }> {
  const opener = screen.getByTestId(testId(POD_TAB_SETTINGS_TEST_ID, GATEWAY.id));
  await user.click(opener);
  const dialog = await screen.findByRole('dialog', { name: 'Pod settings: Gateway' });
  return { opener, dialog };
}

describe('the next-start note', () => {
  it('is exported as exactly the fixed sentence', () => {
    expect(POD_SETTINGS_NEXT_START_NOTE).toBe(NOTE);
  });

  it('is shown in the dialog as exactly that sentence', () => {
    renderDialog();
    const dialog = screen.getByTestId(POD_SETTINGS_DIALOG_TEST_ID);

    const note = within(dialog).getByText(NOTE);
    expect(note.textContent).toBe(NOTE);
  });
});

describe('Save is held back', () => {
  it('while a required field of the chosen backend is empty', async () => {
    const user = fastUser();
    const { onSave } = renderDialog();
    const save = buttonOf(screen.getByRole('button', { name: 'Save' }));
    // Positive control: with the Base URL filled in, Save is offered.
    expect(save.disabled).toBe(false);

    await user.clear(screen.getByLabelText('Base URL'));
    expect(save.disabled).toBe(true);

    // Another backend's required field counts the same way.
    await user.click(screen.getByRole('radio', { name: 'Google Vertex AI' }));
    expect(inputOf(screen.getByLabelText('Google Cloud project ID')).value).toBe('');
    expect(save.disabled).toBe(true);

    await user.type(screen.getByLabelText('Google Cloud project ID'), 'my-project');
    expect(save.disabled).toBe(false);

    // A press on the disabled button sent nothing earlier.
    expect(onSave).not.toHaveBeenCalled();
  });

  it('while the update is in flight', async () => {
    const user = fastUser();
    const sent: UpdatePodRequest[] = [];
    let answer: (result: IpcResult<Pod>) => void = () => {};
    const api = gatewayApi({
      pods: {
        update: (req: UpdatePodRequest) => {
          sent.push(req);
          return new Promise<IpcResult<Pod>>((resolve) => {
            answer = resolve;
          });
        },
      },
    });
    await mountGateway(api);
    const { dialog } = await openGatewaySettings(user);

    const save = buttonOf(within(dialog).getByRole('button', { name: 'Save' }));
    expect(save.disabled).toBe(false);
    await user.click(save);

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    const pending = buttonOf(within(dialog).getByRole('button', { name: 'Saving…' }));
    expect(pending.disabled).toBe(true);

    // Answer, so the in-flight state ends and the dialog closes.
    answer({ ok: true, value: GATEWAY });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

describe('closing without saving', () => {
  it('Cancel closes the dialog and sends no pods.update', async () => {
    const user = fastUser();
    const api = gatewayApi();
    await mountGateway(api);
    const { dialog } = await openGatewaySettings(user);

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.calls.podUpdate).toEqual([]);
  });

  it('Escape closes the dialog, sends no pods.update, and returns focus to the settings button', async () => {
    const user = fastUser();
    const api = gatewayApi();
    await mountGateway(api);
    const { opener, dialog } = await openGatewaySettings(user);
    // Focus moved into the dialog when it opened.
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.calls.podUpdate).toEqual([]);
    expect(document.activeElement).toBe(opener);
  });
});
