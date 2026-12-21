// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PermissionMode } from '@shared/contracts/events';

import {
  BYPASS_PERMISSIONS_WARNING,
  PERMISSION_MODE_OPTIONS,
  POD_TAB_MODE_WORD,
  TEST_IDS,
} from '../contracts/renderer-view';
import { statusToken, testId } from '../shell/contract-runtime';
import { PodBar } from './PodBar';
import styles from './PodBar.module.css';
import { POD_TAB_DELETE_TEST_ID, POD_TAB_SETTINGS_TEST_ID } from './PodTab';
import { renderedPodIds, tabVm } from './test-fixtures';

// Imported for its `afterEach(cleanup)` side effect (`vitest.config.ts` sets
// `globals: false`, so RTL never installs its own).
import '../test-utils';

function renderBar(
  tabs: ReturnType<typeof tabVm>[],
  overrides: Partial<Parameters<typeof PodBar>[0]> = {},
) {
  const onReorder = vi.fn();
  const onSelect = vi.fn();
  const onNewPod = vi.fn();
  const onDelete = vi.fn();
  const onSettings = vi.fn();
  const result = render(
    <PodBar
      onDelete={onDelete}
      onNewPod={onNewPod}
      onReorder={onReorder}
      onSelect={onSelect}
      onSettings={onSettings}
      tabs={tabs}
      {...overrides}
    />,
  );
  return { ...result, onReorder, onSelect, onNewPod, onDelete, onSettings };
}

const THREE = [
  tabVm({ id: 'a', title: 'Alpha', active: true, status: 'running' }),
  tabVm({ id: 'b', title: 'Bravo', status: 'idle' }),
  tabVm({ id: 'c', title: 'Charlie', status: 'waiting' }),
];

/** The `label` of a mode's `PERMISSION_MODE_OPTIONS` entry, read from that array. */
function labelOf(mode: PermissionMode): string {
  const option = PERMISSION_MODE_OPTIONS.find((one) => one.mode === mode);
  if (option === undefined) throw new Error(`PERMISSION_MODE_OPTIONS has no entry for ${mode}`);
  return option.label;
}

/** A mode's chip word from `POD_TAB_MODE_WORD`, for a mode that has one. */
function wordOf(mode: PermissionMode): string {
  const word = POD_TAB_MODE_WORD[mode];
  if (word === null) throw new Error(`POD_TAB_MODE_WORD holds no word for ${mode}`);
  return word;
}

/** Every element carrying a mode chip's test id, anywhere in the document. */
const modeChips = (): Element[] => [...document.querySelectorAll('[data-testid^="pod-tab-mode:"]')];

/** The `<li>` holding the tab button of Pod `id` and its sibling controls. */
function itemOf(id: string): HTMLElement {
  const item = screen.getByTestId(testId(TEST_IDS.podTab, id)).closest('li');
  if (item === null) throw new Error(`the tab button for pod ${id} has no enclosing <li>`);
  return item;
}

describe('PodBar', () => {
  it('renders one tab per PodTabVm in the array order and sorts nothing', () => {
    // Deliberately not in title order: the state layer owns ordering.
    const { container } = renderBar([THREE[2]!, THREE[0]!, THREE[1]!]);
    expect(renderedPodIds(container)).toEqual(['c', 'a', 'b']);
    expect(screen.getByText('Alpha')).toBeDefined();
  });

  it('colours each status indicator from statusToken(status)', () => {
    const { container } = renderBar(THREE);
    const dots = container.querySelectorAll<HTMLElement>('[data-status]');
    expect(Array.from(dots).map((d) => d.getAttribute('data-status'))).toEqual([
      'running',
      'idle',
      'waiting',
    ]);
    expect(dots[0]?.style.getPropertyValue('--pod-status-color')).toBe(
      `var(${statusToken('running')})`,
    );
    expect(dots[2]?.style.getPropertyValue('--pod-status-color')).toBe(
      `var(${statusToken('waiting')})`,
    );
  });

  it('states the status in words as well as in colour', () => {
    renderBar([tabVm({ id: 'a', title: 'Alpha', status: 'beached' })]);
    expect(screen.getByText(/Beached, process stopped/)).toBeDefined();
  });

  it('drags the third tab to first and commits the FULL list in its new order', () => {
    const { container, onReorder } = renderBar(THREE);
    const first = screen.getByTestId(`${TEST_IDS.podTab}:a`);
    const third = screen.getByTestId(`${TEST_IDS.podTab}:c`);

    fireEvent.dragStart(third);
    fireEvent.dragEnter(first);
    fireEvent.dragOver(first);
    fireEvent.drop(first);

    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledWith(['c', 'a', 'b']);
    // The bar itself is presentational: it still renders what it was handed.
    expect(renderedPodIds(container)).toEqual(['a', 'b', 'c']);
  });

  it('offers a keyboard path to reorder', () => {
    const { onReorder } = renderBar(THREE);
    fireEvent.keyDown(screen.getByTestId(`${TEST_IDS.podTab}:c`), {
      key: 'ArrowLeft',
      ctrlKey: true,
    });
    expect(onReorder).toHaveBeenCalledWith(['a', 'c', 'b']);
  });

  it('moves focus between tabs with the unmodified arrow keys', () => {
    renderBar(THREE);
    const first = screen.getByTestId(`${TEST_IDS.podTab}:a`);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByTestId(`${TEST_IDS.podTab}:b`));
  });

  it('shows the permission badge on a NON-ACTIVE Pod tab', () => {
    renderBar([
      tabVm({ id: 'a', title: 'Alpha', active: true }),
      tabVm({ id: 'b', title: 'Bravo', active: false, status: 'waiting', awaitingPermission: true }),
    ]);

    const badge = screen.getByTestId(`${TEST_IDS.podTabPermissionBadge}:b`);
    expect(badge).toBeDefined();
    // The point of spec 5.4: the backgrounded Pod is the one that is waiting.
    expect(screen.queryByTestId(`${TEST_IDS.podTabPermissionBadge}:a`)).toBeNull();
  });

  it('shows a persistent bypass badge whose accessible text is the warning verbatim', () => {
    renderBar([tabVm({ id: 'a', title: 'Alpha', permissionMode: 'bypassPermissions' })]);
    const badge = screen.getByTestId(`${TEST_IDS.podTabBypassBadge}:a`);

    expect(badge.textContent).toBe(BYPASS_PERMISSIONS_WARNING);
    expect(badge.getAttribute('aria-label')).toBe(BYPASS_PERMISSIONS_WARNING);
    expect(BYPASS_PERMISSIONS_WARNING).toBe('This Pod will never ask you about anything.');
  });

  it('shows no bypass badge on a tab in default, acceptEdits, plan, dontAsk or auto', () => {
    renderBar([
      tabVm({ id: 'a', permissionMode: 'default' }),
      tabVm({ id: 'b', permissionMode: 'acceptEdits' }),
      tabVm({ id: 'c', permissionMode: 'plan' }),
      tabVm({ id: 'd', permissionMode: 'dontAsk' }),
      tabVm({ id: 'e', permissionMode: 'auto' }),
    ]);
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      // Present-first: the absence below cannot be satisfied by a missing tab.
      expect(screen.getByTestId(`${TEST_IDS.podTab}:${id}`)).toBeDefined();
      expect(screen.queryByTestId(`${TEST_IDS.podTabBypassBadge}:${id}`)).toBeNull();
    }
  });

  it('carries every Pod-bar test id from the contract', () => {
    renderBar([
      tabVm({ id: 'a', awaitingPermission: true, permissionMode: 'bypassPermissions' }),
      tabVm({ id: 'b', permissionMode: 'plan' }),
    ]);
    expect(screen.getByTestId(TEST_IDS.podBar)).toBeDefined();
    expect(screen.getByTestId(`${TEST_IDS.podTab}:a`)).toBeDefined();
    expect(screen.getByTestId(`${TEST_IDS.podTabPermissionBadge}:a`)).toBeDefined();
    expect(screen.getByTestId(`${TEST_IDS.podTabBypassBadge}:a`)).toBeDefined();
    expect(screen.getByTestId(`${TEST_IDS.podTabModeBadge}:b`)).toBeDefined();
    expect(screen.getByTestId(TEST_IDS.newPodButton)).toBeDefined();
  });

  it('wires select and new Pod', () => {
    const { onSelect, onNewPod } = renderBar(THREE);
    fireEvent.click(screen.getByTestId(`${TEST_IDS.podTab}:b`));
    fireEvent.click(screen.getByTestId(TEST_IDS.newPodButton));
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(onNewPod).toHaveBeenCalledTimes(1);
  });

  it('wires the delete control on each row to its own Pod, a running one included', () => {
    const { onDelete } = renderBar([
      tabVm({ id: 'a', title: 'Alpha', status: 'closed', opened: false }),
      tabVm({ id: 'b', title: 'Bravo', status: 'running' }),
    ]);

    fireEvent.click(screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:b`));
    fireEvent.click(screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`));

    expect(onDelete.mock.calls).toEqual([['b'], ['a']]);
  });

  it('wires the settings control on each row to its own Pod, and selects and deletes nothing', () => {
    const { onSettings, onSelect, onDelete } = renderBar([
      tabVm({ id: 'a', title: 'Alpha', status: 'closed', opened: false }),
      tabVm({ id: 'b', title: 'Bravo', status: 'running' }),
    ]);

    fireEvent.click(screen.getByTestId(testId(POD_TAB_SETTINGS_TEST_ID, 'b')));
    fireEvent.click(screen.getByTestId(testId(POD_TAB_SETTINGS_TEST_ID, 'a')));

    expect(onSettings.mock.calls).toEqual([['b'], ['a']]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('offers no start, stop or reconnect control on any row', () => {
    renderBar([
      tabVm({ id: 'a', title: 'Alpha', status: 'closed', opened: false }),
      tabVm({ id: 'b', title: 'Bravo', status: 'running' }),
      tabVm({ id: 'c', title: 'Charlie', status: 'beached', opened: false }),
    ]);

    // Present-first: every row's delete control is there.
    for (const id of ['a', 'b', 'c']) {
      expect(screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:${id}`)).toBeDefined();
    }
    expect(screen.queryAllByRole('button', { name: /^(Open|Stop|Reconnect) / })).toEqual([]);
  });

  it('offers no Fork control on any row', () => {
    const { container } = renderBar([
      tabVm({ id: 'a', title: 'Alpha', status: 'idle', ccSessionId: 'cc-a' }),
      tabVm({ id: 'b', title: 'Bravo', status: 'running', ccSessionId: 'cc-b' }),
      tabVm({ id: 'c', title: 'Charlie', status: 'closed', opened: false, ccSessionId: 'cc-c' }),
    ]);

    // Present-first: every row rendered.
    expect(renderedPodIds(container)).toEqual(['a', 'b', 'c']);
    expect(container.querySelectorAll('[data-testid^="pod-tab-fork"]')).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: /^Fork / })).toEqual([]);
  });
});

describe("the Pod tab's permission-mode chip", () => {
  it('pins POD_TAB_MODE_WORD: a word for acceptEdits, plan, dontAsk and auto, null for default and bypassPermissions', () => {
    expect(POD_TAB_MODE_WORD).toEqual({
      default: null,
      acceptEdits: 'EDITS',
      plan: 'PLAN',
      dontAsk: 'DENY',
      auto: 'AUTO',
      bypassPermissions: null,
    });
    const entries = Object.entries(POD_TAB_MODE_WORD);
    expect(entries.filter(([, word]) => word !== null).map(([mode]) => mode)).toEqual([
      'acceptEdits',
      'plan',
      'dontAsk',
      'auto',
    ]);
    expect(entries.filter(([, word]) => word === null).map(([mode]) => mode)).toEqual([
      'default',
      'bypassPermissions',
    ]);
  });

  it.each(['acceptEdits', 'plan', 'dontAsk', 'auto'] as const)(
    'shows one chip inside the tab of a Pod in %s, drawing its word and named by its label',
    (mode) => {
      renderBar([tabVm({ id: 'a', permissionMode: mode })]);
      const word = wordOf(mode);
      const label = labelOf(mode);
      const tab = screen.getByTestId(testId(TEST_IDS.podTab, 'a'));

      // Exactly one chip in the document, and it sits inside the tab button.
      expect(modeChips()).toHaveLength(1);
      const chip = within(tab).getByTestId(testId(TEST_IDS.podTabModeBadge, 'a'));
      expect(modeChips()).toEqual([chip]);

      // The visible word is characters, carried by its one aria-hidden child.
      expect(chip.textContent).toBe(word);
      expect(chip.children).toHaveLength(1);
      const hidden = chip.children[0];
      expect(hidden?.getAttribute('aria-hidden')).toBe('true');
      expect(hidden?.textContent).toBe(word);

      // The accessible name is the mode's label, not the word.
      expect(within(tab).getByRole('img', { name: label })).toBe(chip);
      expect(chip.getAttribute('title')).toBe(label);
    },
  );

  it('shows no mode chip and no bypass chip on a default tab, beside a plan tab that shows its mode chip', () => {
    renderBar([
      tabVm({ id: 'a', permissionMode: 'default' }),
      tabVm({ id: 'b', permissionMode: 'plan' }),
    ]);
    // Positive control for the lookup: the plan tab's chip is found by the
    // same prefix query, scoped the same way.
    expect(itemOf('b').querySelectorAll('[data-testid^="pod-tab-mode:"]')).toHaveLength(1);

    const item = itemOf('a');
    expect(item.querySelectorAll('[data-testid^="pod-tab-mode:"]')).toHaveLength(0);
    expect(item.querySelectorAll('[data-testid^="pod-tab-bypass:"]')).toHaveLength(0);
  });

  it('shows the bypass chip and no mode chip on a bypassPermissions tab, beside a plan tab that shows its mode chip', () => {
    renderBar([
      tabVm({ id: 'a', permissionMode: 'bypassPermissions' }),
      tabVm({ id: 'b', permissionMode: 'plan' }),
    ]);
    // Positive control: the plan tab's mode chip is found by the same prefix
    // query, scoped the same way.
    expect(itemOf('b').querySelectorAll('[data-testid^="pod-tab-mode:"]')).toHaveLength(1);

    const item = itemOf('a');
    expect(item.querySelectorAll('[data-testid^="pod-tab-bypass:"]')).toHaveLength(1);
    expect(item.querySelectorAll('[data-testid^="pod-tab-mode:"]')).toHaveLength(0);
  });

  it('classes the chip with styles.modeBadge alone, a key the module tells apart from bypassBadge', () => {
    // vitest leaves CSS processing off, so `styles` is a Proxy that answers
    // any key. The control shows it answers these two keys differently, so
    // the equality below can fail.
    expect(styles.modeBadge).not.toBe(styles.bypassBadge);

    renderBar([tabVm({ id: 'a', permissionMode: 'plan' })]);
    const chip = screen.getByTestId(testId(TEST_IDS.podTabModeBadge, 'a'));
    expect(chip.className).toBe(styles.modeBadge);
  });

  it.each(['acceptEdits', 'plan', 'dontAsk', 'auto'] as const)(
    'sets data-mode to %s on the chip of a Pod in that mode, and on no other element of its tab button',
    (mode) => {
      renderBar([tabVm({ id: 'a', permissionMode: mode })]);
      const tab = screen.getByTestId(testId(TEST_IDS.podTab, 'a'));
      const chip = within(tab).getByTestId(testId(TEST_IDS.podTabModeBadge, 'a'));

      expect(chip.getAttribute('data-mode')).toBe(mode);
      expect([...tab.querySelectorAll('[data-mode]')]).toEqual([chip]);
    },
  );

  it.each(['default', 'bypassPermissions'] as const)(
    'puts no data-mode in the tab button of a Pod in %s, beside a plan tab button that carries one',
    (mode) => {
      renderBar([
        tabVm({ id: 'a', permissionMode: mode }),
        tabVm({ id: 'b', permissionMode: 'plan' }),
      ]);
      // Positive control: the same query, scoped the same way, finds the plan
      // tab's attribute.
      const planTab = screen.getByTestId(testId(TEST_IDS.podTab, 'b'));
      expect(planTab.querySelectorAll('[data-mode]')).toHaveLength(1);

      const tab = screen.getByTestId(testId(TEST_IDS.podTab, 'a'));
      expect(tab.querySelectorAll('[data-mode]')).toHaveLength(0);
    },
  );
});
