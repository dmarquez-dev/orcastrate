// @vitest-environment jsdom
/**
 * STOP AND STEER A RUNNING CALF FROM ITS RAIL ROW, driven end to end.
 *
 * Everything here mounts `main.tsx`'s tree through the shared harness and
 * drives the REAL `WorkspaceStateStore` against the stub bridge. Each claim is
 * made by activating a rendered control and reading back either the call the
 * bridge recorded (`api.calls.podStopCalf` / `api.calls.podSendToCalf`) or the
 * text the user is shown. Nothing calls an action directly and nothing reads a
 * component's state.
 *
 * WHO GETS THE CONTROLS. A row draws Stop and Steer only for a Calf that is
 * running and carries an `agentId`. The harness's three lanes cover the cases
 * this suite asserts: `CALF_EARLY` qualifies, `CALF_LATE` has no `agentId`, and
 * the Matriarch is not a Calf.
 *
 * THE TEST IDS ARE BARE. `CALF_CONTROL_TEST_IDS` and `TEST_IDS.laneRowSteer`
 * carry no `:<laneId>` suffix, so every lookup below is scoped to one row's
 * `lane-row:<laneId>` element with `within`, never made from `screen`.
 *
 * THE NOTICES ARE READ FROM THE NOTIFICATION VIEWPORT, by role: an error is a
 * `role="alert"` and an info notice a `role="status"`, each holding the message
 * verbatim. Reading the viewport rather than the whole page is what tells a
 * notice apart from the same words drawn anywhere else.
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Lane, LaneId } from '@shared/contracts/events';
import { CALF_CONTROL_TEST_IDS, TEST_IDS } from '../contracts/renderer-view';
import { NOTIFICATION_TEST_IDS } from '../notifications';
import { testId } from '../shell/contract-runtime';
import { ipcError, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import {
  BRAVO_ID,
  CALF_EARLY,
  CALF_EARLY_ID,
  CALF_LATE,
  CALF_LATE_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_BRAVO,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from './harness';

installUnhandledRejectionGuard();

// ---------------------------------------------------------------------------
// Fixtures and mounting
// ---------------------------------------------------------------------------

/**
 * Bravo is RUNNING, as a Pod with a working Calf is, so its composer is live
 * and editable: the steer tests below read that composer back to show the
 * steer never touched it.
 */
const RUNNING_BRAVO = { ...POD_BRAVO, status: 'running' as const };

const BRAVO_LANES: Lane[] = [MATRIARCH, CALF_EARLY, CALF_LATE];

function calfApi(
  lanes: Lane[] = BRAVO_LANES,
  routingMode: 'lanes' | 'inline' = 'lanes',
): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [RUNNING_BRAVO] }) },
    lanes: { list: async () => ({ ok: true, value: lanes }) },
    app: { routingMode: async () => ({ ok: true, value: routingMode }) },
  });
}

/** Mount, and wait until the rail has drawn the Matriarch's row. */
async function mountBravo(api: StubOrcastrateApi): Promise<void> {
  mountWorkspace(api);
  await screen.findByTestId(testId(TEST_IDS.laneRow, MATRIARCH_ID));
  await flushPendingWork();
}

/**
 * Typing is what these tests do most, and `user-event`'s default per-keystroke
 * delay has pushed an e2e test past vitest's timeout under full-suite load.
 * `delay: null` changes no assertion: each step below waits on the DOM it
 * produces.
 */
function fastUser(): UserEvent {
  return userEvent.setup({ delay: null });
}

// ---------------------------------------------------------------------------
// Reading the screen
// ---------------------------------------------------------------------------

function laneRow(laneId: LaneId): HTMLElement {
  return screen.getByTestId(testId(TEST_IDS.laneRow, laneId));
}

function stopButton(laneId: LaneId): HTMLElement {
  return within(laneRow(laneId)).getByTestId(CALF_CONTROL_TEST_IDS.stop);
}

function steerButton(laneId: LaneId): HTMLElement {
  return within(laneRow(laneId)).getByTestId(TEST_IDS.laneRowSteer);
}

function steerInput(laneId: LaneId): HTMLInputElement {
  return within(laneRow(laneId)).getByTestId(CALF_CONTROL_TEST_IDS.steerInput) as HTMLInputElement;
}

function composerValue(): string {
  return (screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement).value;
}

/**
 * Waits for a notice INSIDE the notification viewport whose `textContent` is
 * exactly `message`, under `role` (`alert` for an error, `status` for info).
 * `getByTestId` throws while the viewport is absent, so an app that never
 * mounted it cannot satisfy this.
 */
async function expectNotice(role: 'alert' | 'status', message: string): Promise<void> {
  await waitFor(() => {
    const viewport = screen.getByTestId(NOTIFICATION_TEST_IDS.viewport);
    const texts = within(viewport)
      .queryAllByRole(role)
      .map((notice) => notice.textContent);
    expect(texts).toContain(message);
  });
}

/** Open `laneId`'s Steer form, type `text` into it and press Enter. */
async function steerWithEnter(user: UserEvent, laneId: LaneId, text: string): Promise<void> {
  await user.click(steerButton(laneId));
  await user.type(steerInput(laneId), `${text}{Enter}`);
  await flushPendingWork();
}

// ---------------------------------------------------------------------------
// Stop
// ---------------------------------------------------------------------------

describe("Stop on a running Calf's rail row", () => {
  it("calls pods.stopCalf once with Bravo's id and that Calf's lane id", async () => {
    const user = fastUser();
    const api = calfApi();
    await mountBravo(api);

    await user.click(stopButton(CALF_EARLY_ID));
    await flushPendingWork();

    expect(api.calls.podStopCalf).toEqual([[BRAVO_ID, CALF_EARLY_ID]]);
  });

  it('shows "Stop requested" in the notification viewport when the stop succeeds', async () => {
    const user = fastUser();
    const api = calfApi();
    await mountBravo(api);

    await user.click(stopButton(CALF_EARLY_ID));

    await expectNotice('status', 'Stop requested');
  });

  it("shows main's message verbatim as an alert when pods.stopCalf fails", async () => {
    const user = fastUser();
    const api = calfApi();
    api.failInvoke('podStopCalf', ipcError('INTERNAL', 'the CLI refused the stop'));
    await mountBravo(api);

    await user.click(stopButton(CALF_EARLY_ID));

    await expectNotice('alert', 'the CLI refused the stop');
    // The failure is reported, not mistaken for a success.
    expect(document.body.textContent ?? '').not.toContain('Stop requested');
  });

  it("makes the same pods.stopCalf call in 'inline' routing mode", async () => {
    const user = fastUser();
    const api = calfApi(BRAVO_LANES, 'inline');
    await mountBravo(api);

    // The mode reached the workspace, so the call below is made in INLINE mode
    // and not in a default the stub fell back to.
    expect(screen.getByTestId(TEST_IDS.transcriptPrimary).getAttribute('data-routing-mode')).toBe(
      'inline',
    );

    await user.click(stopButton(CALF_EARLY_ID));
    await flushPendingWork();

    expect(api.calls.podStopCalf).toEqual([[BRAVO_ID, CALF_EARLY_ID]]);
  });
});

// ---------------------------------------------------------------------------
// Steer
// ---------------------------------------------------------------------------

describe("Steer on a running Calf's rail row", () => {
  it('sends the typed text verbatim through pods.sendToCalf when Enter is pressed in the Steer input', async () => {
    const user = fastUser();
    const api = calfApi();
    await mountBravo(api);

    await steerWithEnter(user, CALF_EARLY_ID, 'rerun it');

    expect(api.calls.podSendToCalf).toEqual([[BRAVO_ID, CALF_EARLY_ID, 'rerun it']]);
  });

  it('shows "Sent to the Matriarch to relay" and closes the Steer form when the steer succeeds', async () => {
    const user = fastUser();
    const api = calfApi();
    await mountBravo(api);

    await user.click(steerButton(CALF_EARLY_ID));
    // The form is open before the send, so its absence afterwards is the send
    // closing it and not a form that never opened.
    expect(within(laneRow(CALF_EARLY_ID)).getByTestId(CALF_CONTROL_TEST_IDS.steerForm)).toBeDefined();

    await user.type(steerInput(CALF_EARLY_ID), 'rerun it{Enter}');

    await expectNotice('status', 'Sent to the Matriarch to relay');
    expect(within(laneRow(CALF_EARLY_ID)).queryByTestId(CALF_CONTROL_TEST_IDS.steerForm)).toBeNull();
    expect(within(laneRow(CALF_EARLY_ID)).queryByTestId(CALF_CONTROL_TEST_IDS.steerInput)).toBeNull();
  });

  it("shows main's message verbatim and keeps the form open with the draft when pods.sendToCalf fails", async () => {
    const user = fastUser();
    const api = calfApi();
    api.failInvoke('podSendToCalf', ipcError('INVALID_ARGUMENT', 'lane is not running'));
    await mountBravo(api);

    await steerWithEnter(user, CALF_EARLY_ID, 'rerun it');

    await expectNotice('alert', 'lane is not running');
    // Still open, and the user's words are still there to retry.
    expect(steerInput(CALF_EARLY_ID).value).toBe('rerun it');
    expect(document.body.textContent ?? '').not.toContain('Sent to the Matriarch to relay');
  });

  it("never writes the Pod composer and never sends through pods.send", async () => {
    const user = fastUser();
    const api = calfApi();
    await mountBravo(api);

    // The composer starts empty, so `''` afterwards is the steer leaving it
    // alone rather than a value it happened to share.
    expect(composerValue()).toBe('');

    await steerWithEnter(user, CALF_EARLY_ID, 'rerun it');

    // The steer did go out, so the two negatives below are about WHERE it
    // went and not about a steer that never happened.
    expect(api.calls.podSendToCalf).toEqual([[BRAVO_ID, CALF_EARLY_ID, 'rerun it']]);
    expect(composerValue()).toBe('');
    expect(api.calls.podSend).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Rows that are offered neither control
// ---------------------------------------------------------------------------

describe('rows that offer neither Stop nor Steer', () => {
  it("offers neither on CALF_LATE's row, whose agentId is null, while CALF_EARLY's row offers both", async () => {
    await mountBravo(calfApi());

    // The positive half first: the same rail, one row over, does draw both,
    // so the absence below is about THIS row and not a rail that drew none.
    expect(stopButton(CALF_EARLY_ID)).toBeDefined();
    expect(steerButton(CALF_EARLY_ID)).toBeDefined();

    expect(CALF_LATE.agentId).toBeNull();
    const late = within(laneRow(CALF_LATE_ID));
    expect(late.queryByTestId(CALF_CONTROL_TEST_IDS.stop)).toBeNull();
    expect(late.queryByTestId(TEST_IDS.laneRowSteer)).toBeNull();
    expect(late.queryByTestId(CALF_CONTROL_TEST_IDS.steerForm)).toBeNull();
  });

  it("offers neither on the Matriarch's row, even when its lane carries an agentId", async () => {
    // An `agentId` on the Matriarch's lane removes the one clause the harness
    // fixture would otherwise also fail on, so only "is a Calf" can withhold
    // the controls here.
    const matriarchWithAgent: Lane = { ...MATRIARCH, agentId: 'agent-matriarch' };
    await mountBravo(calfApi([matriarchWithAgent, CALF_EARLY, CALF_LATE]));

    expect(stopButton(CALF_EARLY_ID)).toBeDefined();

    const matriarch = within(laneRow(MATRIARCH_ID));
    expect(matriarch.queryByTestId(CALF_CONTROL_TEST_IDS.stop)).toBeNull();
    expect(matriarch.queryByTestId(TEST_IDS.laneRowSteer)).toBeNull();
    expect(matriarch.queryByTestId(CALF_CONTROL_TEST_IDS.steerForm)).toBeNull();
  });
});
