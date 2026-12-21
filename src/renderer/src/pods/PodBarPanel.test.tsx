// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PodId } from '@shared/contracts/events';
import type { ActionResult } from '../contracts/renderer-state';
import { TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import { ipcError } from '../test-utils';
import { PodBarPanel } from './PodBarPanel';
import { POD_TAB_SETTINGS_TEST_ID } from './PodTab';
import { renderedPodIds, tabVm } from './test-fixtures';

const TABS = [
  tabVm({ id: 'a', title: 'Alpha', active: true }),
  tabVm({ id: 'b', title: 'Bravo' }),
  tabVm({ id: 'c', title: 'Charlie' }),
];

function renderPanel(
  reorderPods: (ids: PodId[]) => Promise<ActionResult<void>>,
  onSettings: (podId: PodId) => void = vi.fn(),
) {
  return render(
    <PodBarPanel
      onDelete={vi.fn()}
      onNewPod={vi.fn()}
      onSelect={vi.fn()}
      onSettings={onSettings}
      reorderPods={reorderPods}
      tabs={TABS}
    />,
  );
}

function dragThirdToFirst(): void {
  fireEvent.dragStart(screen.getByTestId(`${TEST_IDS.podTab}:c`));
  fireEvent.dragEnter(screen.getByTestId(`${TEST_IDS.podTab}:a`));
  fireEvent.dragOver(screen.getByTestId(`${TEST_IDS.podTab}:a`));
  fireEvent.drop(screen.getByTestId(`${TEST_IDS.podTab}:a`));
}

describe('PodBarPanel', () => {
  it('commits one reorderPods call carrying the FULL list in its new order', async () => {
    const reorderPods = vi.fn(async (): Promise<ActionResult<void>> => ({
      ok: true,
      value: undefined,
    }));
    renderPanel(reorderPods);

    dragThirdToFirst();

    expect(reorderPods).toHaveBeenCalledTimes(1);
    expect(reorderPods).toHaveBeenCalledWith(['c', 'a', 'b']);
  });

  it('shows the dragged order optimistically, then REVERTS to server order when the call fails', async () => {
    const error = ipcError('CONFLICT', 'tabOrder was rejected');
    const reorderPods = vi.fn(async (): Promise<ActionResult<void>> => ({ ok: false, error }));
    const { container } = renderPanel(reorderPods);

    dragThirdToFirst();
    // Optimistic: the drag is on screen while the call is in flight.
    expect(renderedPodIds(container)).toEqual(['c', 'a', 'b']);

    // `tabs` is unchanged — the server order. The bar must not keep the drag.
    await waitFor(() => {
      expect(renderedPodIds(container)).toEqual(['a', 'b', 'c']);
    });
  });

  /*
   * The panel reports nothing itself: `PodsChrome` raises the reorder outcome
   * in the notification region (rows S7 and E5 of the session's
   * `contracts/action-messages.md`, checked end to end in
   * `__tests__/message-alerting.e2e.test.tsx`).
   */
  it('renders no alert of its own when the call fails', async () => {
    const error = ipcError('CONFLICT', 'tabOrder was rejected');
    const reorderPods = vi.fn(async (): Promise<ActionResult<void>> => ({ ok: false, error }));
    const { container } = renderPanel(reorderPods);

    dragThirdToFirst();
    // Present-first: the failed call has settled and the revert has rendered.
    await waitFor(() => {
      expect(renderedPodIds(container)).toEqual(['a', 'b', 'c']);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.textContent ?? '').not.toContain('tabOrder was rejected');
  });

  it("hands a tab's settings press to onSettings with that tab's Pod id, and reorders nothing", () => {
    const reorderPods = vi.fn(async (): Promise<ActionResult<void>> => ({
      ok: true,
      value: undefined,
    }));
    const onSettings = vi.fn();
    renderPanel(reorderPods, onSettings);

    fireEvent.click(screen.getByTestId(testId(POD_TAB_SETTINGS_TEST_ID, 'b')));

    expect(onSettings.mock.calls).toEqual([['b']]);
    expect(reorderPods).not.toHaveBeenCalled();
  });
});
