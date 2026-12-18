// @vitest-environment jsdom
/**
 * The Calf controls on a lane row: Stop, Steer, and the inline Steer form.
 *
 * Rendered through `LaneRail`, the component the App mounts, so every case
 * below goes through the row's own qualifying condition rather than mounting
 * `CalfControls` directly.
 *
 * WHO GETS THE CONTROLS. A row draws Stop and Steer if and only if its lane is
 * a Calf, is `'running'`, and has a non-null `agentId`. Every negative case
 * below renders a QUALIFYING row beside the one under test and asserts its
 * buttons are present in the same render, so an absence is never an empty
 * rail passing for a correct one. A finished Calf is rendered with
 * `inFollowerPane: true` because the rail otherwise collapses it behind the
 * finished-lane disclosure, where its absence would prove nothing.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Lane, LaneId } from '@shared/contracts/events';

import type { LaneRowVm } from '../contracts/renderer-state';
import { CALF_CONTROL_TEST_IDS, TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import { LaneRail } from './LaneRail';
import { LANE_ROW_SELECT_TEST_ID } from './LaneRow';
import { makeCalf, makeLane, makeRow } from './test-fixtures';

// `vitest.config.ts` sets `globals: false`, so RTL never installs its own
// auto-cleanup.
afterEach(cleanup);

const noop = () => undefined;

type SteerSend = (laneId: LaneId, text: string) => Promise<boolean>;

interface RenderOptions {
  rows?: LaneRowVm[];
  onStop?: (laneId: LaneId) => void;
  onSteerSend?: SteerSend;
}

const QUALIFYING_ID = 'lane-calf-1';

function renderRail({
  rows = [makeRow(makeCalf())],
  onStop = noop,
  onSteerSend = () => Promise.resolve(false),
}: RenderOptions = {}) {
  return render(
    <LaneRail
      rows={rows}
      onSelect={noop}
      onStop={onStop}
      onSteerSend={onSteerSend}
      routingMode="lanes"
    />,
  );
}

function rowOf(laneId: string): HTMLElement {
  return screen.getByTestId(testId(TEST_IDS.laneRow, laneId));
}

function controlsOf(laneId: string) {
  const row = rowOf(laneId);
  return {
    row,
    stop: within(row).queryByTestId(CALF_CONTROL_TEST_IDS.stop),
    steer: within(row).queryByTestId(TEST_IDS.laneRowSteer),
    form: within(row).queryByTestId(CALF_CONTROL_TEST_IDS.steerForm),
  };
}

function steerOf(laneId: string = QUALIFYING_ID): HTMLElement {
  return within(rowOf(laneId)).getByTestId(TEST_IDS.laneRowSteer);
}

function inputOf(laneId: string = QUALIFYING_ID): HTMLInputElement {
  const input = within(rowOf(laneId)).getByTestId(CALF_CONTROL_TEST_IDS.steerInput);
  if (!(input instanceof HTMLInputElement)) throw new Error('steer input is not an <input>');
  return input;
}

function sendOf(laneId: string = QUALIFYING_ID): HTMLButtonElement {
  const send = within(rowOf(laneId)).getByTestId(CALF_CONTROL_TEST_IDS.steerSend);
  if (!(send instanceof HTMLButtonElement)) throw new Error('steer Send is not a <button>');
  return send;
}

function formOf(laneId: string = QUALIFYING_ID): HTMLElement | null {
  return within(rowOf(laneId)).queryByTestId(CALF_CONTROL_TEST_IDS.steerForm);
}

/** A promise the test settles by hand, for the pending window. */
function deferred(): { promise: Promise<boolean>; resolve(value: boolean): void } {
  let resolve: (value: boolean) => void = () => undefined;
  const promise = new Promise<boolean>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/** The positive control every negative case shares: a qualifying Calf beside the row under test. */
const qualifyingRow = () => makeRow(makeCalf({ id: QUALIFYING_ID }));

function expectQualifyingRowHasBothButtons(): void {
  const { stop, steer } = controlsOf(QUALIFYING_ID);
  expect(stop).not.toBeNull();
  expect(steer).not.toBeNull();
}

describe('which rows draw Stop and Steer', () => {
  it('draws both on a running Calf with an agent id (C3)', () => {
    renderRail({ rows: [makeRow(makeCalf({ id: QUALIFYING_ID, status: 'running', agentId: 'agent_1' }))] });
    const { stop, steer } = controlsOf(QUALIFYING_ID);
    expect(stop?.tagName).toBe('BUTTON');
    expect(stop?.getAttribute('type')).toBe('button');
    expect(stop?.textContent).toBe('Stop');
    expect(steer?.tagName).toBe('BUTTON');
    expect(steer?.getAttribute('type')).toBe('button');
    expect(steer?.textContent).toBe('Steer');
  });

  it('draws neither on the Matriarch, even running with an agent id (C4)', () => {
    const matriarch: Lane = makeLane({ status: 'running', agentId: 'agent_m' });
    renderRail({ rows: [makeRow(matriarch), qualifyingRow()] });

    expectQualifyingRowHasBothButtons();
    const { stop, steer, form } = controlsOf('lane-matriarch');
    expect(stop).toBeNull();
    expect(steer).toBeNull();
    expect(form).toBeNull();
  });

  it.each([
    ['done', 'C5'],
    ['orphaned', 'C6'],
    ['stopped', 'C7'],
  ] as const)('draws neither on a Calf at %s with an agent id (%s)', (status, _criterion) => {
    const finished = makeCalf({ id: 'lane-finished', status, agentId: 'agent_f' });
    renderRail({
      rows: [qualifyingRow(), makeRow(finished, { status, inFollowerPane: true })],
    });

    expectQualifyingRowHasBothButtons();
    const { row, stop, steer } = controlsOf('lane-finished');
    expect(row.querySelector('[data-status]')?.getAttribute('data-status')).toBe(status);
    expect(stop).toBeNull();
    expect(steer).toBeNull();
  });

  it('draws neither on a running Calf with agentId: null (C8)', () => {
    renderRail({
      rows: [
        qualifyingRow(),
        makeRow(makeCalf({ id: 'lane-no-agent', status: 'running', agentId: null })),
      ],
    });

    expectQualifyingRowHasBothButtons();
    const { stop, steer } = controlsOf('lane-no-agent');
    expect(stop).toBeNull();
    expect(steer).toBeNull();
  });

  it('orders the row’s buttons: select, Stop, Steer (C9)', () => {
    renderRail();
    const ids = within(rowOf(QUALIFYING_ID))
      .getAllByRole('button')
      .map((button) => button.getAttribute('data-testid'));
    expect(ids).toEqual([
      testId(LANE_ROW_SELECT_TEST_ID, QUALIFYING_ID),
      CALF_CONTROL_TEST_IDS.stop,
      TEST_IDS.laneRowSteer,
    ]);
  });

  it('drops the controls and an open form when the lane stops running', () => {
    const { rerender } = renderRail();
    fireEvent.click(steerOf());
    expect(formOf()).not.toBeNull();

    const ended = makeCalf({ id: QUALIFYING_ID, status: 'done' });
    rerender(
      <LaneRail
        rows={[makeRow(ended, { status: 'done', inFollowerPane: true })]}
        onSelect={noop}
        onStop={noop}
        onSteerSend={() => Promise.resolve(false)}
        routingMode="lanes"
      />,
    );

    const { stop, steer, form } = controlsOf(QUALIFYING_ID);
    expect(stop).toBeNull();
    expect(steer).toBeNull();
    expect(form).toBeNull();
  });
});

describe('Stop', () => {
  it('calls onStop exactly once with the row’s lane id per activation (C10)', () => {
    const onStop = vi.fn();
    const onSteerSend = vi.fn<SteerSend>();
    renderRail({ onStop, onSteerSend });

    fireEvent.click(within(rowOf(QUALIFYING_ID)).getByTestId(CALF_CONTROL_TEST_IDS.stop));

    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onStop).toHaveBeenCalledWith(QUALIFYING_ID);
    expect(onSteerSend).not.toHaveBeenCalled();
  });
});

describe('opening Steer', () => {
  it('renders the form, sets aria-expanded to true and moves focus into the input (C11)', async () => {
    const user = userEvent.setup();
    renderRail();
    const steer = steerOf();
    expect(steer.getAttribute('aria-expanded')).toBe('false');
    expect(steer.hasAttribute('aria-controls')).toBe(false);
    expect(formOf()).toBeNull();

    await user.click(steer);

    const form = formOf();
    expect(form).not.toBeNull();
    expect(steer.getAttribute('aria-expanded')).toBe('true');
    expect(steer.getAttribute('aria-controls')).toBe(form?.id);
    expect(document.activeElement).toBe(inputOf());
  });

  it('names the input exactly `Message for explorer` for an explorer Calf (C12)', () => {
    renderRail({ rows: [makeRow(makeCalf({ id: QUALIFYING_ID, subagentType: 'explorer' }))] });
    fireEvent.click(steerOf());

    const named = within(rowOf(QUALIFYING_ID)).getByRole('textbox', { name: 'Message for explorer' });
    expect(named).toBe(inputOf());
  });

  it('calls neither onStop nor onSteerSend when Steer alone is activated (C22)', () => {
    const onStop = vi.fn();
    const onSteerSend = vi.fn<SteerSend>();
    renderRail({ onStop, onSteerSend });

    fireEvent.click(steerOf());
    expect(formOf()).not.toBeNull();
    fireEvent.click(steerOf());
    expect(formOf()).toBeNull();

    expect(onStop).not.toHaveBeenCalled();
    expect(onSteerSend).not.toHaveBeenCalled();
  });
});

describe('the draft and Send', () => {
  it('disables Send while the draft is empty (C13)', () => {
    renderRail();
    fireEvent.click(steerOf());
    expect(inputOf().value).toBe('');
    expect(sendOf().disabled).toBe(true);
  });

  it('disables Send on a whitespace-only draft, and Enter then sends nothing (C14)', async () => {
    const user = userEvent.setup();
    const onSteerSend = vi.fn<SteerSend>(() => Promise.resolve(true));
    renderRail({ onSteerSend });

    await user.click(steerOf());
    await user.type(inputOf(), '   ');
    expect(inputOf().value).toBe('   ');
    expect(sendOf().disabled).toBe(true);

    await user.keyboard('{Enter}');

    expect(onSteerSend).toHaveBeenCalledTimes(0);
    expect(formOf()).not.toBeNull();
  });

  it('sends the draft verbatim, untrimmed, once on Enter (C15)', async () => {
    const user = userEvent.setup();
    const onSteerSend = vi.fn<SteerSend>(() => Promise.resolve(true));
    renderRail({ onSteerSend });

    await user.click(steerOf());
    await user.type(inputOf(), '  rerun it  ');
    expect(sendOf().disabled).toBe(false);
    await user.keyboard('{Enter}');

    expect(onSteerSend).toHaveBeenCalledTimes(1);
    expect(onSteerSend).toHaveBeenCalledWith(QUALIFYING_ID, '  rerun it  ');
  });

  it('closes the form and focuses Steer when the send resolves true (C16)', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    renderRail({ onSteerSend: () => pending.promise });

    await user.click(steerOf());
    await user.type(inputOf(), 'rerun it{Enter}');
    expect(formOf()).not.toBeNull();

    await act(async () => {
      pending.resolve(true);
      await pending.promise;
    });

    await waitFor(() => expect(formOf()).toBeNull());
    expect(steerOf().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(steerOf());
  });

  it('keeps the form open with the draft and focus in the input when the send resolves false (C17)', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    renderRail({ onSteerSend: () => pending.promise });

    await user.click(steerOf());
    await user.type(inputOf(), 'rerun it');
    // Send, not Enter, so focus is on the button when the answer arrives and
    // returning it to the input is something the row has to do.
    await user.click(sendOf());

    // Settled inside `act`: the row's continuation was queued on this promise
    // before the `await` below, so it has run and committed when act returns.
    await act(async () => {
      pending.resolve(false);
      await pending.promise;
    });

    expect(formOf()).not.toBeNull();
    expect(inputOf().value).toBe('rerun it');
    expect(document.activeElement).toBe(inputOf());
    // ...and the pending window is over, so the kept draft can be resent.
    expect(sendOf().disabled).toBe(false);
  });

  it('makes no second call while the first send is pending (C18)', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const onSteerSend = vi.fn<SteerSend>(() => pending.promise);
    renderRail({ onSteerSend });

    await user.click(steerOf());
    await user.type(inputOf(), 'rerun it{Enter}');
    expect(onSteerSend).toHaveBeenCalledTimes(1);
    expect(sendOf().disabled).toBe(true);

    // A second submit by each route while the first is still out.
    await user.keyboard('{Enter}');
    fireEvent.submit(within(rowOf(QUALIFYING_ID)).getByTestId(CALF_CONTROL_TEST_IDS.steerForm));
    await user.click(sendOf());

    expect(onSteerSend).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(true);
      await pending.promise;
    });
    expect(onSteerSend).toHaveBeenCalledTimes(1);
  });
});

describe('closing without sending', () => {
  it('Cancel closes the form, sends nothing and focuses Steer (C19)', async () => {
    const user = userEvent.setup();
    const onSteerSend = vi.fn<SteerSend>(() => Promise.resolve(true));
    renderRail({ onSteerSend });

    await user.click(steerOf());
    await user.type(inputOf(), 'rerun it');
    await user.click(within(rowOf(QUALIFYING_ID)).getByTestId(CALF_CONTROL_TEST_IDS.steerCancel));

    expect(formOf()).toBeNull();
    expect(onSteerSend).toHaveBeenCalledTimes(0);
    expect(document.activeElement).toBe(steerOf());
  });

  it('Escape in the input closes the form, sends nothing and focuses Steer (C20)', async () => {
    const user = userEvent.setup();
    const onSteerSend = vi.fn<SteerSend>(() => Promise.resolve(true));
    renderRail({ onSteerSend });

    await user.click(steerOf());
    await user.type(inputOf(), 'rerun it');
    expect(document.activeElement).toBe(inputOf());
    await user.keyboard('{Escape}');

    expect(formOf()).toBeNull();
    expect(onSteerSend).toHaveBeenCalledTimes(0);
    expect(document.activeElement).toBe(steerOf());
  });

  it('reopens with an empty draft after a cancel (C21)', async () => {
    const user = userEvent.setup();
    renderRail();

    await user.click(steerOf());
    await user.type(inputOf(), 'rerun it');
    expect(inputOf().value).toBe('rerun it');
    await user.click(within(rowOf(QUALIFYING_ID)).getByTestId(CALF_CONTROL_TEST_IDS.steerCancel));
    expect(formOf()).toBeNull();

    await user.click(steerOf());
    expect(inputOf().value).toBe('');
  });
});
