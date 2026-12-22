// @vitest-environment jsdom
/**
 * THE JUMP-TO-LANE CALLBACK BOTH TRANSCRIPT PANES ARE HANDED, driven through
 * the whole workspace.
 *
 * Two claims, and they pull in opposite directions:
 *
 *   - IDENTITY. `App` hands the panes one callback that keeps its identity
 *     across a live push, so the memoized event rows can skip the rows a push
 *     did not change. A callback rebuilt on every render defeats that memo for
 *     every row on every store commit.
 *   - BEHAVIOUR. Keeping the identity must not freeze the callback onto a stale
 *     Pod: a dispatch card's lane button still opens that lane in the follower
 *     pane, and it does so for whichever Pod is active when it is clicked.
 *
 * WHY THE PANE IS WRAPPED RATHER THAN REPLACED. The identity is invisible in
 * the DOM, so the callback is read from the props `App` actually passed — the
 * same recorder shape `App.smoke.test.tsx` uses for the layout. The recorder
 * then renders the REAL pane, so every rendered assertion below still runs
 * against the real tree and the real store.
 */

import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Lane, LaneId, NormalizedEvent, Pod, PodId, Seq } from '@shared/contracts/events';
import type { TranscriptPaneProps } from '../contracts/renderer-view';

/** Every `onJumpToLane` the PRIMARY pane was rendered with, in render order. */
const primaryJumps = vi.hoisted(() => [] as ((laneId: string) => void)[]);

vi.mock('../transcript/TranscriptPane', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../transcript/TranscriptPane')>();
  const Actual = actual.TranscriptPane;
  return {
    ...actual,
    TranscriptPane: (props: TranscriptPaneProps) => {
      if (!props.isSplit) primaryJumps.push(props.onJumpToLane);
      return <Actual {...props} />;
    },
  };
});

import { TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import { makeStubLane, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import {
  ALPHA_ID,
  BRAVO_ID,
  CALF_EARLY,
  CALF_EARLY_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_ALPHA,
  POD_BRAVO,
  assistantEvent,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from './harness';

installUnhandledRejectionGuard();

beforeEach(() => {
  primaryJumps.length = 0;
});

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const EARLY_SAYS = 'the early calf speaking';
const ALPHA_CALF_SAYS = 'the alpha calf speaking';

/** Alpha's own Matriarch and Calf, so the two Pods share no lane. */
const ALPHA_MATRIARCH_ID: LaneId = 'lane-alpha-matriarch';
const ALPHA_CALF_ID: LaneId = 'lane-alpha-calf';

const ALPHA_MATRIARCH: Lane = makeStubLane({
  id: ALPHA_MATRIARCH_ID,
  podId: ALPHA_ID,
  kind: 'matriarch',
  startedAt: '2026-01-01T00:00:01.000Z',
});

const ALPHA_CALF: Lane = makeStubLane({
  id: ALPHA_CALF_ID,
  podId: ALPHA_ID,
  kind: 'calf',
  toolUseId: 'toolu-alpha',
  agentId: 'agent-alpha',
  parentLaneId: ALPHA_MATRIARCH_ID,
  depth: 1,
  subagentType: 'surveyor',
  description: 'Survey the alpha tree',
  startedAt: '2026-01-01T00:00:02.000Z',
});

/**
 * A dispatch, in the shape the producer stores one: a Matriarch `tool_use`
 * whose `dispatchedLaneId` names the Calf it opened. That field, not the tool
 * name, is what makes the pane draw a dispatch card.
 */
function dispatchEvent(
  seq: Seq,
  podId: PodId,
  matriarchId: LaneId,
  dispatchedLaneId: LaneId,
): NormalizedEvent {
  return {
    id: seq,
    podId,
    laneId: matriarchId,
    seq,
    type: 'tool_use',
    payload: {
      type: 'tool_use',
      toolUseId: `toolu-dispatch-${String(seq)}`,
      name: 'Agent',
      input: { subagent_type: 'explorer', description: 'Read the lane router' },
      dispatchedLaneId,
    },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

/** One Calf event for Alpha, stamped with Alpha's Pod id. */
function alphaCalfEvent(seq: Seq): NormalizedEvent {
  return { ...assistantEvent(seq, ALPHA_CALF_ID, ALPHA_CALF_SAYS), podId: ALPHA_ID };
}

const BRAVO_LANES: Lane[] = [MATRIARCH, CALF_EARLY];
const ALPHA_LANES: Lane[] = [ALPHA_MATRIARCH, ALPHA_CALF];

const BRAVO_EVENTS: NormalizedEvent[] = [
  dispatchEvent(1, BRAVO_ID, MATRIARCH_ID, CALF_EARLY_ID),
  assistantEvent(2, CALF_EARLY_ID, EARLY_SAYS),
];

const ALPHA_EVENTS: NormalizedEvent[] = [
  dispatchEvent(1, ALPHA_ID, ALPHA_MATRIARCH_ID, ALPHA_CALF_ID),
  alphaCalfEvent(2),
];

/**
 * A stub whose lanes and events are answered PER POD (and per lane when the
 * read names one), so switching Pods really changes what the panes are fed.
 */
function podsApi(pods: Pod[]): StubOrcastrateApi {
  const lanesOf = (podId: PodId): Lane[] =>
    podId === BRAVO_ID ? BRAVO_LANES : podId === ALPHA_ID ? ALPHA_LANES : [];
  const eventsOf = (podId: PodId): NormalizedEvent[] =>
    podId === BRAVO_ID ? BRAVO_EVENTS : podId === ALPHA_ID ? ALPHA_EVENTS : [];
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: pods }) },
    lanes: { list: async (podId) => ({ ok: true, value: lanesOf(podId) }) },
    events: {
      read: async (req) => ({
        ok: true,
        value: {
          events: eventsOf(req.podId).filter(
            (event) => req.laneId === undefined || event.laneId === req.laneId,
          ),
          hasMore: false,
        },
      }),
    },
  });
}

// ---------------------------------------------------------------------------
// Reading the screen
// ---------------------------------------------------------------------------

function primaryPane(): HTMLElement {
  return screen.getByTestId(TEST_IDS.transcriptPrimary);
}

function splitPane(): HTMLElement | null {
  return screen.queryByTestId(TEST_IDS.transcriptSplit);
}

/** The dispatch card's lane button for `laneId`, inside the primary pane. */
async function dispatchLaneButton(laneId: LaneId): Promise<HTMLElement> {
  const pane = await screen.findByTestId(TEST_IDS.transcriptPrimary);
  const buttons = await within(pane).findAllByTestId(TEST_IDS.dispatchCardAgent);
  const button = buttons.find((candidate) => candidate.getAttribute('data-lane-id') === laneId);
  if (button === undefined) throw new Error(`no dispatch-card lane button for ${laneId}`);
  return button;
}

/**
 * The follower pane is open AND it names `title`'s lane. Read from the pane's
 * accessible name, which is the pane naming its own subject, rather than from
 * body text a wrong lane could also contain.
 */
function expectFollowerShowing(title: string): HTMLElement {
  const pane = splitPane();
  expect(pane, `the follower pane should be showing ${title}`).not.toBeNull();
  expect((pane as HTMLElement).getAttribute('aria-label')).toBe(`Pinned transcript: ${title}`);
  return pane as HTMLElement;
}

function lastPrimaryJump(): (laneId: string) => void {
  const last = primaryJumps.at(-1);
  if (last === undefined) throw new Error('the primary pane was never rendered');
  return last;
}

// ---------------------------------------------------------------------------
// Identity across a live push
// ---------------------------------------------------------------------------

describe('the jump-to-lane callback the panes are handed', () => {
  it('keeps its identity across a live push to the active Pod', async () => {
    const api = podsApi([POD_BRAVO]);
    mountWorkspace(api);
    await within(await screen.findByTestId(TEST_IDS.transcriptPrimary)).findAllByTestId(
      TEST_IDS.dispatchCard,
    );
    await flushPendingWork();

    const rendersBefore = primaryJumps.length;
    const before = lastPrimaryJump();

    act(() => {
      api.emit.podEvent({
        podId: BRAVO_ID,
        events: [assistantEvent(3, MATRIARCH_ID, 'a live push to the primary lane')],
      });
    });
    await within(primaryPane()).findByText('a live push to the primary lane');

    // POSITIVE CONTROL: the push did re-render the pane, so the identity check
    // below compares two real renders rather than one render with itself.
    expect(primaryJumps.length).toBeGreaterThan(rendersBefore);
    expect(lastPrimaryJump()).toBe(before);
  });
});

// ---------------------------------------------------------------------------
// Behaviour: the dispatch card's lane button still opens the lane
// ---------------------------------------------------------------------------

describe("a dispatch card's lane button in 'lanes' routing mode", () => {
  it('opens the dispatched Calf in the follower pane', async () => {
    const user = userEvent.setup();
    mountWorkspace(podsApi([POD_BRAVO]));

    const button = await dispatchLaneButton(CALF_EARLY_ID);
    await flushPendingWork();
    expect(primaryPane().getAttribute('data-routing-mode')).toBe('lanes');
    expect(splitPane()).toBeNull();

    await user.click(button);

    expect(expectFollowerShowing('explorer').textContent).toContain(EARLY_SAYS);
  });

  it('opens the lane in the follower pane of the Pod made active after mount', async () => {
    const user = userEvent.setup();
    mountWorkspace(podsApi([POD_ALPHA, POD_BRAVO]));

    // The leftmost Pod is active first, and its own card is drawn.
    const alphaTab = await screen.findByTestId(testId(TEST_IDS.podTab, ALPHA_ID));
    expect(alphaTab.getAttribute('aria-current')).toBe('true');
    expect((await dispatchLaneButton(ALPHA_CALF_ID)).getAttribute('data-lane-id')).toBe(
      ALPHA_CALF_ID,
    );
    await flushPendingWork();
    expect(splitPane()).toBeNull();

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, BRAVO_ID)));
    expect(screen.getByTestId(testId(TEST_IDS.podTab, BRAVO_ID)).getAttribute('aria-current')).toBe(
      'true',
    );

    const bravoButton = await dispatchLaneButton(CALF_EARLY_ID);
    await flushPendingWork();
    expect(splitPane()).toBeNull();

    await user.click(bravoButton);

    // The lane opens in the NEWLY ACTIVE Pod's follower pane.
    expect(expectFollowerShowing('explorer').textContent).toContain(EARLY_SAYS);
    expect(within(primaryPane()).queryByText(ALPHA_CALF_SAYS)).toBeNull();
  });
});
