// @vitest-environment jsdom
/**
 * THE RESTART PATH, AND THE POD STATUS AND ACTION INVENTORY.
 *
 * `pods.list` restores Pod ROWS; it does not restore PROCESSES. A Pod that no
 * runner is behind comes back `status: 'closed'`. Such a Pod is started by
 * SENDING IT A MESSAGE: its composer is enabled, and a send on a closed Pod
 * issues `pods.open` first and `pods.send` only once the open succeeded. There
 * is no play/pause control on the Pod tab, for any status.
 *
 * THERE ARE TWO NOT-OPEN STATES, and telling them apart is this file's second
 * subject. `'closed'` means no process and no recorded cause, so the way back
 * in is a message (an open); `'beached'` means a process that stopped for a
 * reason worth keeping, so the composer stays read-only and offers Reconnect,
 * which resumes against the stored session id. Sending a beached Pod to `Open`
 * would discard the resume; sending a closed Pod to `Reconnect` would ask main
 * to resume a session that was never lost. The pair is driven from ONE fixture
 * below, so neither verb can be produced by a renderer answering a constant.
 *
 * Every test here mounts the assembled app through the shared harness and
 * drives it as a user would: by `data-testid`, by role, by the keyboard. The
 * assertions are on the IPC the actions issue rather than on a spy threaded
 * into a component, so nothing here passes on a control wired to the wrong
 * action.
 *
 * THE TEXTAREA IS FOCUSED BEFORE TYPING: nothing focuses it on mount when the
 * draft is empty.
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Pod, PodId, PodStatus } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';
import { COMPOSER_RECONNECT_TEST_ID } from '../composer';
import { TEST_IDS } from '../contracts/renderer-view';
import { DELETE_POD_TEST_IDS } from '../pods/DeletePodDialog';
import { POD_TAB_DELETE_TEST_ID } from '../pods/PodTab';
import { testId } from '../shell/contract-runtime';
import { ipcError, makeStubPod, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import { ALPHA_ID, POD_ALPHA, POD_BRAVO, installUnhandledRejectionGuard, mountWorkspace } from './harness';

installUnhandledRejectionGuard();

/** The composer's copy for `disabledReason: 'beached'`, verbatim. */
const BEACHED_NOTE = 'This Pod is beached. Reconnect it before sending a message.';

/**
 * A restart: two rows come back from `pods.list`, and NOTHING has opened a
 * process for either. Alpha is leftmost and therefore active.
 */
function afterRestart(): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [POD_ALPHA, POD_BRAVO] }) },
  });
}

const BEACHED: Pod = makeStubPod({
  id: 'pod-beached',
  title: 'Beached',
  tabOrder: 0,
  status: 'beached',
});

/**
 * The OTHER not-open state, listed beside the beached one so the two are
 * distinguished within a single reply rather than across two fixtures.
 */
const CLOSED: Pod = makeStubPod({
  id: 'pod-closed',
  title: 'Closed',
  tabOrder: 1,
  status: 'closed',
});

/**
 * One `pods.list` carrying both not-open states, the beached one leftmost and
 * therefore active first.
 */
function afterBeaching(): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [BEACHED, CLOSED] }) },
  });
}

const composerInput = (): HTMLTextAreaElement =>
  screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;

/** Focuses the composer, types `text` and presses Enter. */
async function sendFromComposer(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
  await user.click(composerInput());
  await user.keyboard(text);
  await user.keyboard('{Enter}');
}

/**
 * Every member of the `PodStatus` union, one Pod each, in tab order. Typed
 * against the union so a member added to it, or a member removed, is a type
 * error here rather than a silent gap in the inventory below.
 */
const EVERY_STATUS = {
  closed: 0,
  idle: 1,
  running: 2,
  waiting: 3,
  beached: 4,
} as const satisfies Record<PodStatus, number>;

const ONE_OF_EACH: Pod[] = (Object.entries(EVERY_STATUS) as [PodStatus, number][]).map(
  ([status, tabOrder]) =>
    makeStubPod({ id: `pod-${status}`, title: `Pod ${status}`, tabOrder, status }),
);

describe('the Pod tab carries no run control', () => {
  it('renders no pod-tab-open or pod-tab-stop element for a Pod of any of the five statuses, and offers Delete on each', async () => {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: ONE_OF_EACH }) },
    });
    mountWorkspace(api);

    // Present first: every tab is on screen, so the absence below is about
    // the controls and not about an unrendered bar.
    for (const pod of ONE_OF_EACH) {
      const tab = await screen.findByTestId(testId(TEST_IDS.podTab, pod.id));
      expect(tab.querySelector('[data-status]')?.getAttribute('data-status')).toBe(pod.status);
      expect(screen.getByTestId(testId(POD_TAB_DELETE_TEST_ID, pod.id))).toBeDefined();
    }
    expect(ONE_OF_EACH).toHaveLength(5);

    expect(document.querySelectorAll('[data-testid^="pod-tab-open:"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-testid^="pod-tab-stop:"]')).toHaveLength(0);
  });
});

describe('starting a listed Pod that has no process', () => {
  it("shows the active closed Pod's composer writable, with no disabled note", async () => {
    const api = afterRestart();
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    await waitFor(() => {
      expect(screen.getByTestId(testId(TEST_IDS.podTab, ALPHA_ID)).getAttribute('aria-current')).toBe('true');
    });
    expect(POD_ALPHA.status).toBe('closed');
    expect(composerInput().readOnly).toBe(false);
    expect(composerInput().getAttribute('aria-readonly')).toBe('false');
    expect(screen.queryByTestId('composer-disabled-note')).toBeNull();
    expect(screen.getByTestId(TEST_IDS.composerSend).hasAttribute('disabled')).toBe(false);
  });

  it("starts a closed Pod from the keyboard alone: Enter on 'hello' calls pods.open and then pods.send(podId, 'hello')", async () => {
    const user = userEvent.setup();
    // One log across both channels, so the ORDER is asserted and not only
    // that each call happened.
    const order: string[] = [];
    const api = stubOrcastrateApi({
      pods: {
        list: async () => ({ ok: true, value: [POD_ALPHA, POD_BRAVO] }),
        open: async (podId: PodId): Promise<IpcResult<Pod>> => {
          order.push(`open ${podId}`);
          return { ok: true, value: { ...POD_ALPHA, id: podId, status: 'idle' } };
        },
        send: async (podId: PodId, text: string): Promise<IpcResult<void>> => {
          order.push(`send ${podId} ${text}`);
          return { ok: true, value: undefined };
        },
      },
    });
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    await sendFromComposer(user, 'hello');

    await waitFor(() => {
      expect(order).toEqual([`open ${ALPHA_ID}`, `send ${ALPHA_ID} hello`]);
    });
    expect(api.calls.podReconnect).toEqual([]);
    // A successful send empties the draft.
    await waitFor(() => {
      expect(composerInput().value).toBe('');
    });
  });

  it('calls reconnectPod for the beached Pod and openPod for the closed one, from the same list reply', async () => {
    const user = userEvent.setup();
    const api = afterBeaching();
    mountWorkspace(api);

    // The beached Pod is active first: Reconnect is its way back.
    await user.click(await screen.findByTestId(COMPOSER_RECONNECT_TEST_ID));
    await waitFor(() => {
      expect(api.calls.podReconnect).toEqual([[BEACHED.id]]);
    });
    // `reconnectPod` disposes before starting; `openPod` returns an already
    // live Pod untouched. Routing beached to the verb that disposes first is
    // the reason the split survives.
    expect(api.calls.podOpen).toEqual([]);

    // ...and the closed Pod takes the other branch, in the same mount, so the
    // routing cannot have come from a single constant.
    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, CLOSED.id)));
    await waitFor(() => {
      expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
    });
    await sendFromComposer(user, 'hello');
    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[CLOSED.id]]);
    });
    expect(api.calls.podSend).toEqual([[CLOSED.id, 'hello']]);
    expect(api.calls.podReconnect).toEqual([[BEACHED.id]]);
  });

  it("shows the beached Pod's composer read-only with its note and Reconnect, and activating Reconnect calls pods.reconnect", async () => {
    const user = userEvent.setup();
    const api = afterBeaching();
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, BEACHED.id));
    const control = await screen.findByTestId(COMPOSER_RECONNECT_TEST_ID);
    expect(composerInput().readOnly).toBe(true);
    expect(screen.getByTestId('composer-disabled-note').textContent).toContain(BEACHED_NOTE);
    expect(control.tagName).toBe('BUTTON');

    // Operated by keyboard: focus it and press Enter.
    control.focus();
    expect(document.activeElement).toBe(control);
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(api.calls.podReconnect).toEqual([[BEACHED.id]]);
    });
    expect(api.calls.podOpen).toEqual([]);
    expect(api.calls.podSend).toEqual([]);
  });

  it('shows the beached note for the beached Pod and an enabled composer for the closed Pod', async () => {
    const user = userEvent.setup();
    const api = afterBeaching();
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, BEACHED.id));
    expect(screen.getByTestId('composer-disabled-note').textContent).toContain(BEACHED_NOTE);

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, CLOSED.id)));
    await waitFor(() => {
      expect(screen.queryByTestId('composer-disabled-note')).toBeNull();
    });
    // Two not-open Pods, two different composers, one reply.
    expect(composerInput().readOnly).toBe(false);
    expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
  });

  it("keeps the Pod listed, keeps the text, sends nothing and shows the open's failure verbatim when the send's open fails", async () => {
    const user = userEvent.setup();
    const api = afterRestart();
    const message = 'the CLI could not be started';
    api.failInvoke('podOpen', ipcError('SPAWN_FAILED', message));
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    await sendFromComposer(user, 'hello');

    // Whatever main wrote, word for word, in the composer's error.
    const error = await screen.findByTestId('composer-error');
    expect(error.textContent).toContain(message);
    expect(within(error).getByText(message, { exact: false })).toBeDefined();
    expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
    expect(api.calls.podSend).toEqual([]);
    expect(composerInput().value).toBe('hello');

    // The row survives and the app is still driveable: a second attempt
    // reaches IPC, and this time the message goes out.
    expect(screen.getByTestId(testId(TEST_IDS.podTab, ALPHA_ID))).toBeDefined();
    api.clearInvokeFailure('podOpen');
    await user.click(composerInput());
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(api.calls.podSend).toEqual([[ALPHA_ID, 'hello']]);
    });
    expect(api.calls.podOpen).toEqual([[ALPHA_ID], [ALPHA_ID]]);
  });

  it('drives a restarted workspace from an unopened Pod to a sent message', async () => {
    const user = userEvent.setup();
    const api = afterRestart();
    mountWorkspace(api);

    // The restart state itself: a listed Pod, no process, and nothing opened.
    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    expect(screen.queryByTestId('composer-disabled-note')).toBeNull();
    expect(api.calls.podOpen).toEqual([]);

    // End to end: the composer accepts input and the message reaches IPC,
    // through the Send button this time.
    await user.type(composerInput(), 'hello');
    await user.click(screen.getByTestId(TEST_IDS.composerSend));

    await waitFor(() => {
      expect(api.calls.podSend).toEqual([[ALPHA_ID, 'hello']]);
    });
    expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
  });
});

describe('deleting an idle Pod', () => {
  it('opens the confirmation from the Delete control and calls pods.delete only after Confirm', async () => {
    const user = userEvent.setup();
    const IDLE = makeStubPod({ id: 'pod-idle', title: 'Idle Pod', tabOrder: 0, status: 'idle' });
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [IDLE] }) },
    });
    mountWorkspace(api);

    await user.click(await screen.findByTestId(testId(POD_TAB_DELETE_TEST_ID, IDLE.id)));
    const dialog = await screen.findByTestId(DELETE_POD_TEST_IDS.dialog);
    expect(within(dialog).getByText(IDLE.title)).toBeDefined();
    expect(api.calls.podDelete).toEqual([]);

    await user.click(within(dialog).getByTestId(DELETE_POD_TEST_IDS.confirm));
    await waitFor(() => {
      expect(api.calls.podDelete).toHaveLength(1);
    });
    expect((api.calls.podDelete[0]?.[0] as { podId: PodId }).podId).toBe(IDLE.id);
  });
});
