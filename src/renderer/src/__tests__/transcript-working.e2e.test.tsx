// @vitest-environment jsdom
/**
 * THE JOINED SUITE - the transcript's working indicator and the lane rail
 * agree about whether a lane is working right now.
 *
 * WHAT IS UNDER TEST. A transcript pane shows a `transcript-working` element
 * while, and only while, the lane it shows is working. "Working" is the rail's
 * own reading of that lane: for the Matriarch it is the Pod's ACTIVITY status
 * (`podStatus` running), never the lane's lifetime `status`, which stays
 * `running` for the Pod's whole life; for a Calf it is the lane's own `status`;
 * and for either, a pending permission request means NOT working, because the
 * lane is waiting on the user rather than on Claude.
 *
 * WHY BOTH SURFACES ARE READ FROM ONE TREE, IN ONE ASSERTION. Agreement is the
 * subject, and two separate mounts cannot show it: an indicator asserted in one
 * render and a rail row asserted in another would both pass while the two
 * disagreed on screen. Every status assertion below goes through `readout`,
 * which reads the pane's indicator and the lane's rail row out of the SAME
 * rendered document and returns them as one object compared in one `toEqual`.
 *
 * THE SURFACE THIS DRIVES. The stub IPC bridge and rail clicks, nothing else:
 * `pods.list`, `lanes.list`, and the `laneChanged`, `podStatus`,
 * `permissionRequested` and `permissionResolved` pushes. Nothing here renders a
 * pane or a row in isolation, or calls the derivation that decides "working".
 *
 * EVERY ABSENCE IS ANCHORED. "No indicator in this pane" holds just as well for
 * a pane that never rendered, so each absence is read only after the pane
 * itself has been found, and each absence test first sees the indicator
 * PRESENT in the same mount before the push that should remove it.
 *
 * THE LITERALS. The indicator texts, the rail's status attribute values and
 * the `Awaiting permission` word are typed here by hand rather than built from
 * source imports, so a change to any of them in the app is a failure here and
 * not a silent agreement with itself. The test ids are imported from the view
 * contract and never re-declared.
 *
 * DETERMINISM AND ISOLATION. Nothing sleeps: every wait is `waitFor` or
 * `findBy*` on a condition. No assertion reads the wall clock. Each test
 * builds its own stub API and lanes, and `afterEach` unmounts.
 */

import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import type { Lane, LaneId, Pod, PodId, PodStatus } from '@shared/contracts/events';

import { TEST_IDS, TRANSCRIPT_WORKING_TEST_IDS } from '../contracts/renderer-view';
import { LANE_ROW_SELECT_TEST_ID } from '../lanes';
import { testId } from '../shell/contract-runtime';
import { makeStubLane, makeStubPod, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import { installUnhandledRejectionGuard, mountWorkspace } from './harness';

installUnhandledRejectionGuard();

// ---------------------------------------------------------------------------
// Re-typed literals
// ---------------------------------------------------------------------------

/** The Calf's subagent type, which is also its pane title. */
const CALF_TYPE = 'explorer';

const MATRIARCH_WORKING_TEXT = 'Matriarch is working';
const CALF_WORKING_TEXT = 'explorer is working';
const AWAITING_PERMISSION_WORD = 'Awaiting permission';

// ---------------------------------------------------------------------------
// The fixture
// ---------------------------------------------------------------------------

const STARTED_AT = '2026-11-30T09:00:00.000Z';
const CALF_ENDED_AT = '2026-11-30T09:02:00.000Z';

const POD_ID: PodId = 'pod-working';
const MATRIARCH_ID: LaneId = 'lane-matriarch';
const CALF_ID: LaneId = 'lane-calf';

const MATRIARCH_REQUEST_ID = 'req-matriarch';
const CALF_REQUEST_ID = 'req-calf';

/** Born `'closed'`, so every Pod status asserted below arrives by a push. */
function makePod(): Pod {
  return makeStubPod({
    id: POD_ID,
    title: 'Working Pod',
    tabOrder: 0,
    status: 'closed',
    createdAt: STARTED_AT,
  });
}

/**
 * The Matriarch, open: lane `status: 'running'` with `endedAt: null`, which is
 * the lifetime flag and stays so for the Pod's whole life. It must NOT decide
 * the indicator.
 */
function openMatriarch(): Lane {
  return makeStubLane({
    id: MATRIARCH_ID,
    podId: POD_ID,
    kind: 'matriarch',
    status: 'running',
    startedAt: STARTED_AT,
    endedAt: null,
  });
}

function calf(status: 'running' | 'done'): Lane {
  return makeStubLane({
    id: CALF_ID,
    podId: POD_ID,
    kind: 'calf',
    toolUseId: 'toolu-calf',
    agentId: null,
    parentLaneId: MATRIARCH_ID,
    depth: 1,
    subagentType: CALF_TYPE,
    description: 'Read the lane router',
    status,
    startedAt: STARTED_AT,
    endedAt: status === 'running' ? null : CALF_ENDED_AT,
  });
}

// ---------------------------------------------------------------------------
// Driving the bridge
// ---------------------------------------------------------------------------

/**
 * Mounts the assembled app against a stub listing exactly one Pod and NO
 * lanes, so every lane on screen arrives by a `laneChanged` push.
 */
async function mountPod(): Promise<StubOrcastrateApi> {
  const api = stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [makePod()] }) },
    lanes: { list: async () => ({ ok: true, value: [] }) },
  });
  mountWorkspace(api);
  await waitFor(() => {
    expect(screen.getByTestId(testId(TEST_IDS.podTab, POD_ID)).getAttribute('aria-current')).toBe(
      'true',
    );
  });
  await screen.findByTestId(TEST_IDS.laneRail);
  expect(screen.queryAllByTestId(/^lane-row:/)).toEqual([]);
  return api;
}

async function deliverLanes(api: StubOrcastrateApi, lanes: readonly Lane[]): Promise<void> {
  act(() => {
    api.emit.laneChanged({ podId: POD_ID, lanes: [...lanes] });
  });
  await waitFor(() => {
    expect(screen.queryAllByTestId(/^lane-row:/).length).toBe(lanes.length);
  });
}

function deliverPodStatus(api: StubOrcastrateApi, status: PodStatus): void {
  act(() => {
    api.emit.podStatus({ podId: POD_ID, status });
  });
}

function requestPermission(api: StubOrcastrateApi, laneId: LaneId, requestId: string): void {
  act(() => {
    api.emit.permissionRequested({
      podId: POD_ID,
      laneId,
      requestId,
      toolName: 'Bash',
      input: { command: 'ls' },
    });
  });
}

function resolvePermission(api: StubOrcastrateApi, requestId: string): void {
  act(() => {
    api.emit.permissionResolved({ podId: POD_ID, requestId, outcome: 'allow' });
  });
}

/** Opens the Calf in the follower pane with a click on its rail row. */
async function openCalfInSplit(): Promise<void> {
  const user = userEvent.setup();
  await user.click(within(laneRow(CALF_ID)).getByTestId(testId(LANE_ROW_SELECT_TEST_ID, CALF_ID)));
  await screen.findByTestId(TEST_IDS.transcriptSplit);
}

/** Lanes delivered, Pod idle, Calf open in the split pane. */
async function mountWithCalfInSplit(): Promise<StubOrcastrateApi> {
  const api = await mountPod();
  await deliverLanes(api, [openMatriarch(), calf('running')]);
  deliverPodStatus(api, 'idle');
  await openCalfInSplit();
  return api;
}

// ---------------------------------------------------------------------------
// Reading the screen
// ---------------------------------------------------------------------------

function laneRow(laneId: LaneId): HTMLElement {
  return screen.getByTestId(testId(TEST_IDS.laneRow, laneId));
}

type PaneId = typeof TEST_IDS.transcriptPrimary | typeof TEST_IDS.transcriptSplit;

interface Readout {
  /** The indicator's text alternative, or null when no indicator is in the pane. */
  indicator: string | null;
  /** The rail row's `data-pod-status`, or null when it carries none. */
  railPodStatus: string | null;
  /** The rail row's `data-status`, or null when it carries none. */
  railLaneStatus: string | null;
}

/**
 * The pane's indicator and the lane's rail row, read out of ONE rendered
 * document and returned together for a single `toEqual`.
 *
 * `pane` is found with `getByTestId`, which throws when the pane is not
 * rendered, so an absent indicator is only ever reported for a pane that is
 * really on screen. The indicator's text is looked for by the exact expected
 * label; an indicator present without it reads as `<no text alternative>`.
 */
function readout(paneId: PaneId, laneId: LaneId, label: string): Readout {
  const pane = screen.getByTestId(paneId);
  const found = within(pane).queryAllByTestId(TRANSCRIPT_WORKING_TEST_IDS.transcriptWorking);
  expect(found.length, `pane ${paneId} renders ${found.length} indicators`).toBeLessThanOrEqual(1);
  const indicator = found[0];
  const row = laneRow(laneId);
  const podSpan = row.querySelector('[data-pod-status]');
  const laneSpan = row.querySelector('[data-status]');
  return {
    indicator:
      indicator === undefined
        ? null
        : within(indicator).queryByText(label) === null
          ? '<no text alternative>'
          : label,
    railPodStatus: podSpan === null ? null : podSpan.getAttribute('data-pod-status'),
    railLaneStatus: laneSpan === null ? null : laneSpan.getAttribute('data-status'),
  };
}

function matriarchReadout(): Readout {
  return readout(TEST_IDS.transcriptPrimary, MATRIARCH_ID, MATRIARCH_WORKING_TEXT);
}

function calfReadout(): Readout {
  return readout(TEST_IDS.transcriptSplit, CALF_ID, CALF_WORKING_TEXT);
}

afterEach(() => {
  cleanup();
});

// ---------------------------------------------------------------------------
// The Matriarch: decided by the Pod's activity, not the lane's lifetime
// ---------------------------------------------------------------------------

describe('the Matriarch in the primary pane and on the rail, read from one rendered tree', () => {
  it('shows "Matriarch is working" in the primary pane while the Pod reports running, and the rail row reads data-pod-status running', async () => {
    const api = await mountPod();
    await deliverLanes(api, [openMatriarch()]);

    deliverPodStatus(api, 'running');
    await waitFor(() => {
      expect(matriarchReadout()).toEqual({
        indicator: MATRIARCH_WORKING_TEXT,
        railPodStatus: 'running',
        railLaneStatus: null,
      });
    });
  });

  it('removes the primary pane indicator once the Pod reports idle while the lane itself stays running, and the rail row reads data-pod-status idle', async () => {
    const api = await mountPod();
    await deliverLanes(api, [openMatriarch()]);

    deliverPodStatus(api, 'running');
    await waitFor(() => {
      expect(matriarchReadout().indicator).toBe(MATRIARCH_WORKING_TEXT);
    });

    // The lane is NOT re-delivered: it is still `running` with `endedAt: null`.
    deliverPodStatus(api, 'idle');
    await waitFor(() => {
      expect(matriarchReadout()).toEqual({
        indicator: null,
        railPodStatus: 'idle',
        railLaneStatus: null,
      });
    });
  });

  it('removes the primary pane indicator when a permission request arrives for the Matriarch with no further Pod status push, while the rail row still reads data-pod-status running', async () => {
    const api = await mountPod();
    await deliverLanes(api, [openMatriarch()]);

    deliverPodStatus(api, 'running');
    await waitFor(() => {
      expect(matriarchReadout()).toEqual({
        indicator: MATRIARCH_WORKING_TEXT,
        railPodStatus: 'running',
        railLaneStatus: null,
      });
    });

    requestPermission(api, MATRIARCH_ID, MATRIARCH_REQUEST_ID);
    await waitFor(() => {
      expect(matriarchReadout()).toEqual({
        indicator: null,
        railPodStatus: 'running',
        railLaneStatus: null,
      });
    });
  });
});

// ---------------------------------------------------------------------------
// A Calf: decided by its own lane status
// ---------------------------------------------------------------------------

describe('a Calf in the split pane and on the rail, read from one rendered tree', () => {
  it('shows "explorer is working" in the split pane for a running Calf opened by a rail click while the Pod is idle, and the rail row reads data-status running', async () => {
    await mountWithCalfInSplit();

    await waitFor(() => {
      expect(calfReadout()).toEqual({
        indicator: CALF_WORKING_TEXT,
        railPodStatus: null,
        railLaneStatus: 'running',
      });
    });
    // Same render: the idle Pod's Matriarch shows no indicator in the primary.
    expect(matriarchReadout()).toEqual({
      indicator: null,
      railPodStatus: 'idle',
      railLaneStatus: null,
    });
  });

  it('removes the split pane indicator once a laneChanged push ends the Calf as done, and the rail row reads data-status done', async () => {
    const api = await mountWithCalfInSplit();
    await waitFor(() => {
      expect(calfReadout().indicator).toBe(CALF_WORKING_TEXT);
    });

    await deliverLanes(api, [openMatriarch(), calf('done')]);
    await waitFor(() => {
      expect(calfReadout()).toEqual({
        indicator: null,
        railPodStatus: null,
        railLaneStatus: 'done',
      });
    });
  });

  it('removes the split pane indicator when a permission request arrives for the Calf, while its rail row shows Awaiting permission and still reads data-status running', async () => {
    const api = await mountWithCalfInSplit();
    await waitFor(() => {
      expect(calfReadout().indicator).toBe(CALF_WORKING_TEXT);
    });

    requestPermission(api, CALF_ID, CALF_REQUEST_ID);
    await waitFor(() => {
      expect(calfReadout()).toEqual({
        indicator: null,
        railPodStatus: null,
        railLaneStatus: 'running',
      });
    });
    expect(within(laneRow(CALF_ID)).getByText(AWAITING_PERMISSION_WORD)).toBeDefined();
  });

  it('brings the split pane indicator back when the Calf permission request is resolved, so the hiding follows the pending request and is not latched', async () => {
    const api = await mountWithCalfInSplit();
    await waitFor(() => {
      expect(calfReadout().indicator).toBe(CALF_WORKING_TEXT);
    });

    requestPermission(api, CALF_ID, CALF_REQUEST_ID);
    await waitFor(() => {
      expect(calfReadout()).toEqual({
        indicator: null,
        railPodStatus: null,
        railLaneStatus: 'running',
      });
    });
    expect(within(laneRow(CALF_ID)).getByText(AWAITING_PERMISSION_WORD)).toBeDefined();

    resolvePermission(api, CALF_REQUEST_ID);
    await waitFor(() => {
      expect(calfReadout()).toEqual({
        indicator: CALF_WORKING_TEXT,
        railPodStatus: null,
        railLaneStatus: 'running',
      });
    });
    expect(within(laneRow(CALF_ID)).queryByText(AWAITING_PERMISSION_WORD)).toBeNull();
  });
});
