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
 *
 * A STOP HELD OPEN is a `pods.close` override that records its own calls and
 * resolves only when the test settles it (`deferredClose`). An override
 * replaces the stub's own recording, so those tests read the override's calls,
 * never `api.calls.podClose`.
 */

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Pod, PodId } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';
import { TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import {
  ALPHA_ID,
  BRAVO_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_ALPHA,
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

/** A `pods.close` that records each call and resolves only when settled. */
interface DeferredClose {
  readonly close: (podId: PodId) => Promise<IpcResult<void>>;
  /** The Pod ids `close` was invoked with, in call order. */
  readonly calls: readonly PodId[];
  /** Resolves the `index`th call with `result`, then lets pending work drain. */
  settle(index: number, result: IpcResult<void>): Promise<void>;
}

function deferredClose(): DeferredClose {
  const calls: PodId[] = [];
  const resolvers: ((result: IpcResult<void>) => void)[] = [];
  return {
    calls,
    close: (podId) => {
      calls.push(podId);
      return new Promise<IpcResult<void>>((resolve) => {
        resolvers.push(resolve);
      });
    },
    async settle(index, result) {
      const resolve = resolvers[index];
      if (resolve === undefined) throw new Error(`no pods.close call at index ${index} to settle`);
      await act(async () => {
        resolve(result);
        await flushPendingWork();
      });
    },
  };
}

const CLOSE_OK: IpcResult<void> = { ok: true, value: undefined };

/** Types `/exit` into the focused textarea, dismisses the list, and sends. */
async function sendExit(user: UserEvent): Promise<void> {
  await user.keyboard('/exit');
  await user.keyboard('{Escape}');
  expect(textarea().value).toBe('/exit');
  await user.keyboard('{Enter}');
  await flushPendingWork();
}

describe('/exit while that Pod is still stopping', () => {
  it('invokes pods.close once when Enter is pressed again before the first stop resolves', async () => {
    const user = userEvent.setup();
    const held = deferredClose();
    const api = bravoApi('idle', { pods: { close: held.close } });
    await mountActive(api);

    await user.click(textarea());
    await sendExit(user);
    expect(held.calls).toEqual([BRAVO_ID]);

    // The draft still reads `/exit` and the list stays dismissed, so this
    // Enter reaches `onSend` again.
    await user.keyboard('{Enter}');
    await flushPendingWork();
    await held.settle(0, CLOSE_OK);

    expect(held.calls).toEqual([BRAVO_ID]);
  });

  it("keeps a draft replaced with 'keep me' while the stop was pending, after pods.close resolves ok", async () => {
    const user = userEvent.setup();
    const held = deferredClose();
    const api = bravoApi('idle', { pods: { close: held.close } });
    await mountActive(api);

    await user.click(textarea());
    await sendExit(user);
    await user.clear(textarea());
    await user.keyboard('keep me');
    expect(textarea().value).toBe('keep me');

    await held.settle(0, CLOSE_OK);
    expect(await screen.findByText(`Pod stopped: ${POD_BRAVO.title}`)).toBeDefined();
    await flushPendingWork();

    expect(textarea().value).toBe('keep me');
  });

  it('empties a draft that still reads /exit when the held pods.close resolves ok', async () => {
    const user = userEvent.setup();
    const held = deferredClose();
    const api = bravoApi('idle', { pods: { close: held.close } });
    await mountActive(api);

    await user.click(textarea());
    await sendExit(user);
    expect(textarea().value).toBe('/exit');

    await held.settle(0, CLOSE_OK);
    await flushPendingWork();

    expect(textarea().value).toBe('');
  });

  it('invokes pods.close again for a further /exit once the first stop has resolved ok', async () => {
    const user = userEvent.setup();
    const held = deferredClose();
    const api = bravoApi('idle', { pods: { close: held.close } });
    await mountActive(api);

    await user.click(textarea());
    await sendExit(user);
    await held.settle(0, CLOSE_OK);
    expect(textarea().value).toBe('');

    await sendExit(user);

    expect(held.calls).toEqual([BRAVO_ID, BRAVO_ID]);
  });

  it('invokes pods.close again for a further /exit once the first stop has failed, and the draft reads /exit after the failure', async () => {
    const user = userEvent.setup();
    const held = deferredClose();
    const message = 'the held stop failed for exit-command.app.test';
    const api = bravoApi('idle', { pods: { close: held.close } });
    await mountActive(api);

    await user.click(textarea());
    await sendExit(user);
    await held.settle(0, { ok: false, error: ipcError('INTERNAL', message) });
    expect(await screen.findByText(message)).toBeDefined();
    expect(textarea().value).toBe('/exit');

    // The list is still dismissed for this draft, so Enter sends it.
    await user.keyboard('{Enter}');
    await flushPendingWork();

    expect(held.calls).toEqual([BRAVO_ID, BRAVO_ID]);
  });

  it("invokes pods.close for Alpha on /exit while Bravo's stop is still pending", async () => {
    const user = userEvent.setup();
    const held = deferredClose();
    const api = bravoApi('idle', {
      pods: {
        list: async () => ({
          ok: true,
          value: [
            { ...POD_ALPHA, status: 'idle' },
            { ...POD_BRAVO, status: 'idle' },
          ],
        }),
        close: held.close,
      },
    });
    await mountActive(api);

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, BRAVO_ID)));
    await flushPendingWork();
    await user.click(textarea());
    await sendExit(user);
    expect(held.calls).toEqual([BRAVO_ID]);

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, ALPHA_ID)));
    await flushPendingWork();
    await user.click(textarea());
    await sendExit(user);

    expect(held.calls).toEqual([BRAVO_ID, ALPHA_ID]);
    await held.settle(0, CLOSE_OK);
    await held.settle(1, CLOSE_OK);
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
