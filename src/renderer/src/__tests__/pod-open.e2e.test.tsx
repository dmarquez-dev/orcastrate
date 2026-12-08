// @vitest-environment jsdom
/**
 * THE RESTART PATH, AND THE POD STATUS AND ACTION INVENTORY.
 *
 * `pods.list` restores Pod ROWS; it does not restore PROCESSES. A Pod that no
 * runner is behind comes back `status: 'closed'`. Such a Pod is started ONLY
 * BY ITS COMPOSER'S START OR RESUME CONTROL: its composer is read-only, with a
 * note saying it is stopped, and the control in Send's slot, where no Send is
 * rendered, issues `pods.open`.
 * A message never opens it, and neither does activating it: the startup
 * auto-select and a tab click open nothing. The control reads `Start` for a
 * Pod with no stored session id and `Resume` for one with a session to resume.
 * There is no play/pause control on the Pod tab, for any status.
 *
 * THERE ARE TWO NOT-OPEN STATES, and telling them apart is this file's second
 * subject. `'closed'` means no process and no recorded cause, so the way back
 * in is Start or Resume (an open); `'beached'` means a process that stopped
 * for a reason worth keeping, so the composer stays read-only and offers
 * Reconnect, which resumes against the stored session id. Sending a beached
 * Pod to `Open` would discard the resume; sending a closed Pod to `Reconnect`
 * would ask main to resume a session that was never lost. The pair is driven
 * from ONE fixture below, so neither verb can be produced by a renderer
 * answering a constant.
 *
 * Every test here mounts the assembled app through the shared harness and
 * drives it as a user would: by `data-testid`, by role, by the keyboard. The
 * assertions are on the IPC the actions issue rather than on a spy threaded
 * into a component, so nothing here passes on a control wired to the wrong
 * action.
 *
 * THE TEXTAREA IS FOCUSED BEFORE TYPING: nothing focuses it on mount when the
 * draft is empty. Activating Start or Resume moves focus to it.
 */

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Pod, PodId, PodStatus } from '@shared/contracts/events';
import { COMPOSER_RECONNECT_TEST_ID, COMPOSER_START_TEST_ID } from '../composer';
import { TEST_IDS } from '../contracts/renderer-view';
import { NOTIFICATION_TEST_IDS } from '../notifications';
import { DELETE_POD_TEST_IDS } from '../pods/DeletePodDialog';
import { POD_TAB_DELETE_TEST_ID } from '../pods/PodTab';
import { testId } from '../shell/contract-runtime';
import { ipcError, makeStubPod, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import {
  ALPHA_ID,
  POD_ALPHA,
  POD_BRAVO,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from './harness';

installUnhandledRejectionGuard();

/** The composer's copy for `disabledReason: 'beached'`, verbatim. */
const BEACHED_NOTE = 'This Pod is beached. Reconnect it before sending a message.';

/** The composer's copy for `disabledReason: 'closed'`, verbatim. */
const CLOSED_NOTE = 'This Pod is stopped. Start or resume it before sending a message.';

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

/** An open Pod: main holds a live runner for it, between turns. */
const IDLE: Pod = makeStubPod({ id: 'pod-idle', title: 'Idle Pod', tabOrder: 0, status: 'idle' });

const composerInput = (): HTMLTextAreaElement =>
  screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;

const isAlphaActive = (): void => {
  expect(screen.getByTestId(testId(TEST_IDS.podTab, ALPHA_ID)).getAttribute('aria-current')).toBe('true');
};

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
  it("shows the active closed Pod's composer read-only with the stopped note, a Start control and no Send, and the startup auto-select opens nothing", async () => {
    const user = userEvent.setup();
    const api = afterRestart();
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    await waitFor(isAlphaActive);
    await flushPendingWork();
    expect(POD_ALPHA.status).toBe('closed');
    expect(POD_ALPHA.ccSessionId).toBeNull();

    expect(composerInput().readOnly).toBe(true);
    expect(composerInput().getAttribute('aria-readonly')).toBe('true');
    // `getByText` with a string matches the note's OWN text nodes in full; the
    // aria-hidden `[!]` marker beside the sentence is an element, not counted.
    const note = screen.getByTestId('composer-disabled-note');
    expect(within(note).getByText(CLOSED_NOTE)).toBe(note);
    const control = screen.getByTestId(COMPOSER_START_TEST_ID);
    expect(control.textContent).toBe('Start');
    // The control stands in Send's slot: no Send is rendered for a closed Pod.
    expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();

    // The startup auto-select made Alpha active and opened nothing.
    expect(api.calls.podOpen).toEqual([]);

    // Positive control for the line above: the same recorder does record an
    // open, once the control is what asks for one.
    await user.click(control);
    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
    });
  });

  it('labels the control Start for a closed Pod with no session id and Resume, after a tab click, for one with a session id, and the tab click opens nothing', async () => {
    const user = userEvent.setup();
    const FRESH: Pod = makeStubPod({ id: 'pod-fresh', title: 'Fresh', tabOrder: 0, status: 'closed', ccSessionId: null });
    const RESUMABLE: Pod = makeStubPod({
      id: 'pod-resumable',
      title: 'Resumable',
      tabOrder: 1,
      status: 'closed',
      ccSessionId: 'cc-session-resumable',
    });
    // ONE reply holding both, so the verb cannot come from a constant.
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [FRESH, RESUMABLE] }) },
    });
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, FRESH.id));
    expect((await screen.findByTestId(COMPOSER_START_TEST_ID)).textContent).toBe('Start');

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, RESUMABLE.id)));
    await waitFor(() => {
      expect(screen.getByTestId(COMPOSER_START_TEST_ID).textContent).toBe('Resume');
    });
    await flushPendingWork();
    // Neither the auto-select nor the tab click opened anything.
    expect(api.calls.podOpen).toEqual([]);

    // Positive control: the recorder records the Resume when it is activated.
    await user.click(screen.getByTestId(COMPOSER_START_TEST_ID));
    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[RESUMABLE.id]]);
    });
  });

  it('starts the active closed Pod from the keyboard alone: Tab from the read-only textarea reaches Start, and Enter issues one pods.open and no pods.reconnect', async () => {
    const user = userEvent.setup();
    const api = afterRestart();
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    const control = await screen.findByTestId(COMPOSER_START_TEST_ID);

    // From the read-only textarea, the next Tab stop is the control.
    act(() => {
      composerInput().focus();
    });
    expect(document.activeElement).toBe(composerInput());
    expect(composerInput().readOnly).toBe(true);
    await user.tab();
    expect(document.activeElement).toBe(control);

    await user.keyboard('{Enter}');

    // The call counts come first, so a control wired to the wrong action fails
    // here rather than on any later assertion.
    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
    });
    expect(api.calls.podReconnect).toEqual([]);
    expect(api.calls.podSend).toEqual([]);
    // Activation hands focus back to the textarea, where the user types next.
    expect(document.activeElement).toBe(composerInput());
  });

  it('calls reconnectPod for the beached Pod through Reconnect and openPod for the closed one through Start, from the same list reply', async () => {
    const user = userEvent.setup();
    const api = afterBeaching();
    mountWorkspace(api);

    // The beached Pod is active first: Reconnect is its way back, and it is
    // offered no Start or Resume.
    const reconnect = await screen.findByTestId(COMPOSER_RECONNECT_TEST_ID);
    expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();
    await user.click(reconnect);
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
    const start = await screen.findByTestId(COMPOSER_START_TEST_ID);
    expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
    await user.click(start);
    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[CLOSED.id]]);
    });
    // No further reconnect: the one above is the beached Pod's.
    expect(api.calls.podReconnect).toEqual([[BEACHED.id]]);
    expect(api.calls.podSend).toEqual([]);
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
    expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();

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

  it('shows the beached note and Reconnect for the beached Pod, and the stopped note and Start for the closed Pod, from one reply', async () => {
    const user = userEvent.setup();
    const api = afterBeaching();
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, BEACHED.id));
    expect(screen.getByTestId('composer-disabled-note').textContent).toContain(BEACHED_NOTE);
    expect(await screen.findByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeDefined();
    expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, CLOSED.id)));
    await waitFor(() => {
      expect(screen.getByTestId('composer-disabled-note').textContent).toContain(CLOSED_NOTE);
    });
    // Two not-open Pods, two different composers, one reply.
    expect(composerInput().readOnly).toBe(true);
    expect(screen.getByTestId(COMPOSER_START_TEST_ID).textContent).toBe('Start');
    expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
    // Showing either opened nothing.
    expect(api.calls.podOpen).toEqual([]);
    expect(api.calls.podReconnect).toEqual([]);
  });

  it('shows an open Pod an enabled Send and neither a Start or Resume control nor Reconnect', async () => {
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [IDLE] }) },
    });
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, IDLE.id));
    // Present first, so the absences below are about the controls.
    const send = screen.getByTestId(TEST_IDS.composerSend);
    expect(send.hasAttribute('disabled')).toBe(false);
    expect(composerInput().readOnly).toBe(false);
    expect(screen.queryByTestId('composer-disabled-note')).toBeNull();
    expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();
    expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
  });

  it('keeps a draft visible in the read-only textarea, under the stopped note, after a podStatus push closes the Pod, and Enter then issues neither pods.send nor pods.open', async () => {
    const user = userEvent.setup();
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [IDLE] }) },
    });
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, IDLE.id));
    await user.click(composerInput());
    await user.keyboard('half');
    expect(composerInput().value).toBe('half');

    act(() => {
      api.emit.podStatus({ podId: IDLE.id, status: 'closed' });
    });

    await waitFor(() => {
      expect(composerInput().readOnly).toBe(true);
    });
    expect(composerInput().value).toBe('half');
    expect(screen.getByTestId('composer-disabled-note').textContent).toContain(CLOSED_NOTE);
    expect(screen.getByTestId(COMPOSER_START_TEST_ID)).toBeDefined();

    await user.click(composerInput());
    await user.keyboard('{Enter}');
    await flushPendingWork();
    expect(api.calls.podSend).toEqual([]);
    expect(api.calls.podOpen).toEqual([]);
    // Still the same draft: the refused Enter did not consume it.
    expect(composerInput().value).toBe('half');

    // Positive control for both recorders above: Start records the open, and
    // once the Pod is open the same Enter sends the kept draft.
    await user.click(screen.getByTestId(COMPOSER_START_TEST_ID));
    await waitFor(() => {
      expect(composerInput().readOnly).toBe(false);
    });
    expect(api.calls.podOpen).toEqual([[IDLE.id]]);
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(api.calls.podSend).toEqual([[IDLE.id, 'half']]);
    });
  });

  it("shows a failed Start's message verbatim in the notification viewport, sends nothing, keeps the Pod listed with its Start offered, and a second Start issues a second pods.open", async () => {
    const user = userEvent.setup();
    const api = afterRestart();
    const message = 'the CLI could not be started';
    api.failInvoke('podOpen', ipcError('SPAWN_FAILED', message));
    mountWorkspace(api);

    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    await user.click(await screen.findByTestId(COMPOSER_START_TEST_ID));

    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
    });
    // Whatever main wrote, word for word: `findByText` with a string matches
    // the notification's message element in full.
    const viewport = screen.getByTestId(NOTIFICATION_TEST_IDS.viewport);
    expect((await within(viewport).findByText(message)).textContent).toBe(message);
    expect(api.calls.podSend).toEqual([]);

    // The row survives and the app is still driveable: the control is still
    // offered, and a second activation reaches IPC.
    expect(screen.getByTestId(testId(TEST_IDS.podTab, ALPHA_ID))).toBeDefined();
    const again = screen.getByTestId(COMPOSER_START_TEST_ID);
    expect(again.textContent).toBe('Start');
    api.clearInvokeFailure('podOpen');
    await user.click(again);
    await waitFor(() => {
      expect(api.calls.podOpen).toEqual([[ALPHA_ID], [ALPHA_ID]]);
    });
    expect(api.calls.podSend).toEqual([]);
  });

  it('drives a restarted workspace from an unopened Pod through Start to a sent message', async () => {
    const user = userEvent.setup();
    const api = afterRestart();
    mountWorkspace(api);

    // The restart state itself: a listed Pod, no process, and nothing opened.
    await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    await flushPendingWork();
    expect(api.calls.podOpen).toEqual([]);

    // Start, and only Start, opens it.
    await user.click(await screen.findByTestId(COMPOSER_START_TEST_ID));
    await waitFor(() => {
      expect(composerInput().readOnly).toBe(false);
    });
    expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
    expect(api.calls.podSend).toEqual([]);

    // End to end: focus is already in the textarea, the composer accepts
    // input, and the message reaches IPC.
    await user.keyboard('hello');
    await user.keyboard('{Enter}');

    await waitFor(() => {
      expect(api.calls.podSend).toEqual([[ALPHA_ID, 'hello']]);
    });
    // The send opened nothing: the one open is the Start's.
    expect(api.calls.podOpen).toEqual([[ALPHA_ID]]);
  });
});

describe('deleting an idle Pod', () => {
  it('opens the confirmation from the Delete control and calls pods.delete only after Confirm', async () => {
    const user = userEvent.setup();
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
