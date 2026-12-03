// @vitest-environment jsdom
/**
 * `/exit` and Reconnect, driven through the assembled app.
 *
 * The app is mounted as `main.tsx` mounts it — `WorkspaceProvider` over a stub
 * api, `App` inside — so the path under test is the real one: the composer's
 * keys, `App`'s `onSend` and `onReconnect`, the stop and reconnect hooks, the
 * state layer's actions, and the stub's recorded IPC calls.
 *
 * THE TEXTAREA IS FOCUSED BEFORE TYPING. The suggestion list is shown only
 * while the textarea has focus, and nothing focuses it on mount when the draft
 * is empty.
 *
 * `/exit` IS SENT BY ESC, THEN ENTER, in most tests below. Typing `/exit`
 * opens the suggestion list on its own row, and Enter with the list open
 * accepts that row (writing `/exit `) instead of sending. Esc closes the list
 * without editing, so the draft that reaches `onSend` is exactly `/exit`. The
 * accept-then-send route is covered on its own.
 */

import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Pod, PodId } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';
import { TEST_IDS } from '../contracts/renderer-view';
import {
  BRAVO_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_BRAVO,
  assistantEvent,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from '../__tests__/harness';
import { ipcError, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import { COMPOSER_RECONNECT_TEST_ID } from './Composer';

installUnhandledRejectionGuard();

afterEach(() => {
  cleanup();
});

/** A transcript row on screen before anything is typed. */
const SEEDED_TEXT = 'a row that was here before the exit';

/**
 * One active Pod, `Bravo`, in `status`, with its Matriarch lane, one seeded
 * transcript row, and an empty SDK command list (the stub's default).
 */
function bravoApi(status: Pod['status'], pods: Parameters<typeof stubOrcastrateApi>[0] = {}): StubOrcastrateApi {
  return stubOrcastrateApi({
    ...pods,
    pods: {
      list: async () => ({ ok: true, value: [{ ...POD_BRAVO, status }] }),
      ...pods.pods,
    },
    lanes: { list: async () => ({ ok: true, value: [MATRIARCH] }) },
    events: {
      read: async () => ({
        ok: true,
        value: { events: [assistantEvent(1, MATRIARCH_ID, SEEDED_TEXT)], hasMore: false },
      }),
    },
  });
}

const textarea = (): HTMLTextAreaElement =>
  screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;

/** Mounts the app and waits until the composer is on screen and enabled. */
async function mountActive(api: StubOrcastrateApi): Promise<void> {
  mountWorkspace(api);
  await screen.findByTestId(TEST_IDS.composerInput);
  await screen.findByText(SEEDED_TEXT);
}

describe('the /exit suggestion', () => {
  it("lists /exit when the textarea is focused and '/' is typed, on a Pod whose SDK list is empty", async () => {
    const user = userEvent.setup();
    const api = bravoApi('idle');
    await mountActive(api);
    expect(screen.queryByTestId('composer-disabled-note')).toBeNull();

    await user.click(textarea());
    await user.keyboard('/');

    const listbox = await screen.findByRole('listbox', { name: 'Slash commands' });
    const names = within(listbox)
      .getAllByRole('option')
      .map((option) => option.querySelector('span:not([aria-hidden])')?.textContent);
    expect(names).toContain('/exit');
  });
});

describe('/exit on an idle Pod', () => {
  it('stops the Pod through pods.close, never pods.send, shows "Pod stopped: Bravo", empties the draft and keeps the transcript', async () => {
    const user = userEvent.setup();
    const api = bravoApi('idle');
    await mountActive(api);

    await user.click(textarea());
    await user.keyboard('/exit');
    await user.keyboard('{Escape}');
    expect(textarea().value).toBe('/exit');
    await user.keyboard('{Enter}');
    await flushPendingWork();

    expect(api.calls.podClose).toEqual([[BRAVO_ID]]);
    expect(api.calls.podSend).toEqual([]);
    expect(await screen.findByText(`Pod stopped: ${POD_BRAVO.title}`)).toBeDefined();
    await waitFor(() => {
      expect(textarea().value).toBe('');
    });

    await flushPendingWork();
    expect(screen.getByText(SEEDED_TEXT)).toBeDefined();
  });

  it('stops the Pod when /exit is sent after accepting its suggestion row', async () => {
    const user = userEvent.setup();
    const api = bravoApi('idle');
    await mountActive(api);

    await user.click(textarea());
    await user.keyboard('/exit');
    // Enter with the list open accepts the row; the trailing space closes it.
    await user.keyboard('{Enter}');
    expect(textarea().value).toBe('/exit ');
    await user.keyboard('{Enter}');
    await flushPendingWork();

    expect(api.calls.podClose).toEqual([[BRAVO_ID]]);
    expect(api.calls.podSend).toEqual([]);
    expect(await screen.findByText(`Pod stopped: ${POD_BRAVO.title}`)).toBeDefined();
  });

  it('shows the pods.close failure as a notification and keeps /exit in the composer', async () => {
    const user = userEvent.setup();
    const api = bravoApi('idle');
    const message = 'the Pod would not stop for exit-command.app.test';
    api.failInvoke('podClose', ipcError('INTERNAL', message));
    await mountActive(api);

    await user.click(textarea());
    await user.keyboard('/exit');
    await user.keyboard('{Escape}');
    await user.keyboard('{Enter}');

    expect(await screen.findByText(message)).toBeDefined();
    expect(api.calls.podClose).toEqual([[BRAVO_ID]]);
    expect(api.calls.podSend).toEqual([]);
    await flushPendingWork();
    expect(textarea().value).toBe('/exit');
  });

  it("sends '/exit now' verbatim through pods.send and does not stop the Pod", async () => {
    const user = userEvent.setup();
    const api = bravoApi('idle');
    await mountActive(api);

    await user.click(textarea());
    await user.keyboard('/exit now');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(api.calls.podSend).toEqual([[BRAVO_ID, '/exit now']]);
    });
    await flushPendingWork();
    expect(api.calls.podClose).toEqual([]);
  });
});

describe('Reconnect on a beached Pod', () => {
  it('calls pods.reconnect once, never pods.open, and shows "Pod reconnected: Bravo"', async () => {
    const user = userEvent.setup();
    const reconnect = vi.fn(
      async (podId: PodId): Promise<IpcResult<Pod>> => ({
        ok: true,
        value: { ...POD_BRAVO, id: podId, status: 'running' },
      }),
    );
    const api = bravoApi('beached', { pods: { reconnect } });
    mountWorkspace(api);

    const control = await screen.findByTestId(COMPOSER_RECONNECT_TEST_ID);
    await user.click(control);

    expect(await screen.findByText(`Pod reconnected: ${POD_BRAVO.title}`)).toBeDefined();
    expect(reconnect.mock.calls).toEqual([[BRAVO_ID]]);
    expect(api.calls.podOpen).toEqual([]);
  });
});
