// @vitest-environment jsdom
/**
 * The tab's chrome: the `Closed` LABEL, the status dot's token, and the
 * control the tab carries — Delete, for every Pod, and nothing that starts,
 * stops, reconnects or forks one.
 *
 * Starting a Pod is sending it a message, stopping it is `/exit` in the
 * composer, and a beached Pod's Reconnect lives in the composer's beached note.
 * The tab carries none of those verbs, in any status, and the suite below
 * asserts that for each of the five `PodStatus` values.
 *
 * `PodTab` is presentational. It takes a `PodTabVm` and callbacks, reaches
 * around its props into nothing, and re-derives openness from nothing —
 * `opened` arrives already computed by the state layer's single derivation.
 * Every test below therefore drives it with data alone.
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { PodStatus } from '@shared/contracts/events';
import { statusToken } from '../shell/contract-runtime';
import { PodTab, POD_TAB_DELETE_TEST_ID, POD_TAB_SETTINGS_TEST_ID, type PodTabProps } from './PodTab';
import { tabVm, type TabOverrides } from './test-fixtures';

// Imported for its `afterEach(cleanup)` side effect.
import '../test-utils';

/**
 * The settings control's test id for Pod `a`, spelled out rather than built
 * from the exported constant, so a constant that went blank or changed cannot
 * pass by building the same wrong id on both sides.
 */
const SETTINGS_A = 'pod-tab-settings:a';

function renderTab(overrides: TabOverrides, props: Partial<PodTabProps> = {}) {
  const onSelect = vi.fn();
  const onDelete = vi.fn();
  const onSettings = vi.fn();
  const full: PodTabProps = {
    tab: tabVm(overrides),
    index: 0,
    total: 1,
    dragging: false,
    dropTarget: false,
    onSelect,
    onDelete,
    onSettings,
    onMove: vi.fn(),
    onFocusSibling: vi.fn(),
    onDragStart: vi.fn(),
    onDragEnter: vi.fn(),
    onDrop: vi.fn(),
    onDragEnd: vi.fn(),
    ...props,
  };
  // `PodTab` renders an `<li>`, so it needs a list parent to be valid markup.
  const result = render(
    <ul>
      <PodTab {...full} />
    </ul>,
  );
  return { ...result, onSelect, onDelete, onSettings, props: full };
}

const CLOSED: TabOverrides = { id: 'a', title: 'Alpha', status: 'closed', opened: false };
const BEACHED: TabOverrides = { id: 'a', title: 'Alpha', status: 'beached', opened: false };
const OPEN: TabOverrides = { id: 'a', title: 'Alpha', status: 'idle', opened: true };

/**
 * Every `PodStatus` (`events.ts`), with the openness the state layer derives
 * for it: a live process for `idle`, `running` and `waiting`, none for
 * `closed` and `beached`.
 */
const ALL_STATUSES: readonly { status: PodStatus; opened: boolean }[] = [
  { status: 'closed', opened: false },
  { status: 'idle', opened: true },
  { status: 'running', opened: true },
  { status: 'waiting', opened: true },
  { status: 'beached', opened: false },
];

/** The icon SHAPE, read from the glyph's own attribute rather than from CSS. */
function iconOf(control: HTMLElement): string | null {
  return control.querySelector('[data-icon]')?.getAttribute('data-icon') ?? null;
}

/** The `<li>` that holds the tab button and its sibling controls. */
function tabItem(): HTMLElement {
  const item = screen.getByTestId('pod-tab:a').closest('li');
  if (item === null) throw new Error('the tab button for pod a has no enclosing <li>');
  return item;
}

describe('the `closed` status on a Pod tab', () => {
  it('says the word Closed, so colour is not the only carrier of the state', () => {
    const { container } = renderTab(CLOSED);
    // The status word rides in the tab's screen-reader text, which is what
    // survives greyscale, colour blindness and a screen reader alike.
    expect(container.textContent).toContain('Closed');
    // `Idle` is a DIFFERENT state — open and between turns — and must not be
    // what a closed Pod reads as.
    expect(container.textContent).not.toContain('Idle');
  });

  it('paints its dot from the new token and nothing else', () => {
    const { container } = renderTab(CLOSED);
    const dot = container.querySelector<HTMLElement>('[data-status]');
    expect(dot?.getAttribute('data-status')).toBe('closed');
    expect(dot?.style.getPropertyValue('--pod-status-color')).toBe(`var(${statusToken('closed')})`);
    // Distinct from idle, which is the shortcut the widening did not take.
    expect(statusToken('closed')).not.toBe(statusToken('idle'));
  });

  it('reads Beached, not Closed, for a beached Pod', () => {
    const { container } = renderTab(BEACHED);
    expect(container.textContent).toContain('Beached, process stopped');
    expect(container.textContent).not.toContain('Closed');
  });
});

describe('the tab offers no control that opens, stops or reconnects the Pod', () => {
  /*
   * Present-first: each case finds the tab item and its tab button, and then
   * asserts the full button set — tab, Delete — in the same render, so
   * the absences cannot be satisfied by a tab that rendered nothing.
   */
  it.each(ALL_STATUSES)('carries none, for a $status Pod', ({ status, opened }) => {
    renderTab({ id: 'a', title: 'Alpha', status, opened });
    const item = tabItem();
    const tab = screen.getByTestId('pod-tab:a');

    expect(item.querySelectorAll('[data-testid^="pod-tab-open:"]')).toHaveLength(0);
    expect(item.querySelectorAll('[data-testid^="pod-tab-stop:"]')).toHaveLength(0);
    expect(
      within(item).queryAllByRole('button', { name: /^(Open|Stop|Reconnect) / }),
    ).toEqual([]);

    // Exactly the tab button, Settings and Delete, and nothing else.
    const settings = screen.getByTestId(SETTINGS_A);
    const del = screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`);
    expect(within(item).getAllByRole('button')).toEqual([tab, settings, del]);
  });
});

describe('the Settings control', () => {
  it('exports the settings test id base the tests spell out', () => {
    expect(POD_TAB_SETTINGS_TEST_ID).toBe('pod-tab-settings');
  });

  it('is a type="button" named Settings for <title>, with its test id and an aria-hidden settings glyph', () => {
    renderTab(CLOSED);
    const settings = screen.getByTestId(SETTINGS_A);

    expect(settings.tagName).toBe('BUTTON');
    expect(settings.getAttribute('type')).toBe('button');
    expect(screen.getByRole('button', { name: 'Settings for Alpha' })).toBe(settings);

    // The glyph is a shape for the eye, hidden from assistive technology; the
    // name above is what a screen reader gets.
    const glyph = settings.querySelector('[data-icon]');
    expect(glyph?.getAttribute('data-icon')).toBe('settings');
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
  });

  it("sits immediately before Delete, outside the tab's select button", () => {
    renderTab(CLOSED);
    const tab = screen.getByTestId('pod-tab:a');
    const settings = screen.getByTestId(SETTINGS_A);
    const del = screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`);

    expect(del.previousElementSibling).toBe(settings);
    expect(tab.contains(settings)).toBe(false);
    // Positive control for the containment query: the tab does contain its
    // own title.
    expect(tab.contains(screen.getByText('Alpha'))).toBe(true);
  });

  it.each(ALL_STATUSES)('is offered for a $status Pod', ({ status, opened }) => {
    renderTab({ id: 'a', title: 'Alpha', status, opened });
    const item = tabItem();

    const found = [...item.querySelectorAll<HTMLElement>('[data-testid^="pod-tab-settings:"]')];
    expect(found).toHaveLength(1);
    expect(found[0]?.getAttribute('data-testid')).toBe(SETTINGS_A);
    expect(within(item).getAllByRole('button', { name: 'Settings for Alpha' })).toEqual(found);
  });

  it('reports the Pod id through onSettings when pressed, and does not select the tab', async () => {
    const user = userEvent.setup();
    const { onSettings, onSelect, onDelete } = renderTab(OPEN);
    await user.click(screen.getByTestId(SETTINGS_A));

    expect(onSettings.mock.calls).toEqual([['a']]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('the tab offers no Fork control', () => {
  /*
   * A Pod with a Claude Code session id is the case most likely to grow a Fork
   * control back, so every status is rendered with one. Present-first: the tab
   * button is found before the absences are asserted, so a tab that rendered
   * nothing cannot pass.
   */
  it('renders no Fork control for a Pod with a session id, in each of the five statuses', () => {
    for (const { status, opened } of ALL_STATUSES) {
      const { unmount } = renderTab({ id: 'a', title: 'Alpha', status, opened, ccSessionId: 'cc-1' });
      expect(screen.getByTestId('pod-tab:a'), `no tab rendered for a ${status} Pod`).toBeDefined();

      expect(
        document.querySelectorAll('[data-testid^="pod-tab-fork"]'),
        `a ${status} Pod rendered a pod-tab-fork element`,
      ).toHaveLength(0);
      expect(
        screen.queryAllByRole('button', { name: /^Fork / }),
        `a ${status} Pod rendered a button named Fork`,
      ).toEqual([]);
      unmount();
    }
  });
});

describe('the Delete control is offered for every Pod', () => {
  it.each(ALL_STATUSES)('holds exactly one, for a $status Pod', ({ status, opened }) => {
    renderTab({ id: 'a', title: 'Alpha', status, opened });
    const item = tabItem();

    const byTestId = [...item.querySelectorAll<HTMLElement>('[data-testid^="pod-tab-delete:"]')];
    expect(byTestId).toHaveLength(1);
    const [del] = byTestId;
    if (del === undefined) throw new Error(`no delete control for a ${status} Pod`);
    expect(del.getAttribute('data-testid')).toBe(`${POD_TAB_DELETE_TEST_ID}:a`);
    expect(del.tagName).toBe('BUTTON');
    expect(within(item).getAllByRole('button', { name: 'Delete Alpha' })).toEqual([del]);
  });

  it('asks for the confirmation, and nothing else, for a Pod with a live process', async () => {
    const user = userEvent.setup();
    const { onDelete, onSelect } = renderTab(OPEN);
    await user.click(screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps the same Delete element, and keyboard focus on it, when the Pod opens under the user', () => {
    // Delete no longer depends on openness, so nothing unmounts when a Pod
    // starts and focus has nowhere to be stranded.
    const { rerender, props } = renderTab(CLOSED);
    const del = screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`);
    del.focus();

    rerender(
      <ul>
        <PodTab {...props} tab={tabVm(OPEN)} />
      </ul>,
    );

    expect(screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`)).toBe(del);
    expect(document.activeElement).toBe(del);
  });
});

describe('no control is distinguished by colour alone', () => {
  it('names the delete control Delete <title> and gives it its own icon shape', () => {
    renderTab(CLOSED);
    const del = screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`);

    // The NAME, not a class and not a style: this is what survives for a user
    // who cannot see that the control is red.
    expect(del.getAttribute('aria-label')).toBe('Delete Alpha');

    // And its own shape, so it is told apart in greyscale as well.
    expect(iconOf(del)).toBe('delete');
  });

  it('asks for the confirmation rather than deleting anything', async () => {
    const user = userEvent.setup();
    const { onDelete, onSelect } = renderTab(CLOSED);
    await user.click(screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`));

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('reaches the delete control by keyboard alone', async () => {
    const user = userEvent.setup();
    const { onDelete } = renderTab(CLOSED);
    const del = screen.getByTestId(`${POD_TAB_DELETE_TEST_ID}:a`);

    del.focus();
    expect(document.activeElement).toBe(del);
    await user.keyboard('{Enter}');
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

/**
 * The status word each state puts in the tab's screen-reader sentence.
 * Duplicated on purpose from `POD_STATUS_LABEL`, which `pod-status.ts` exports
 * and `PodTab` imports: a test that imported the map would pass even if the
 * map itself went blank.
 *
 * `running` joined the map when the working indicator was collapsed into the
 * status dot: motion is now the only thing that distinguishes a running dot
 * from an idle one visually, so the word behind it is asserted in the same
 * render as every dot assertion below.
 */
const STATUS_WORD = {
  idle: 'Idle',
  running: 'Running',
  waiting: 'Waiting on you',
  closed: 'Closed',
  beached: 'Beached, process stopped',
} as const;

describe("the status dot is a tab's only mark while its Pod is in the 'default' permission mode", () => {
  /*
   * The working indicator that used to sit beside the dot is gone: ONE mark
   * carries the state, and the dot absorbs the motion the indicator used to
   * carry. Every tab below is rendered in `default` (the fixture's mode), which
   * shows no mode chip; a mode with a `POD_TAB_MODE_WORD` entry adds that chip,
   * a second mark that says the mode rather than the status.
   *
   * The motion itself is a `@keyframes` in `PodBar.module.css` keyed to
   * `.statusDot[data-status='running']` — Vitest blanks `*.module.css` and
   * jsdom applies no stylesheet, so NOTHING here can observe it. What this
   * suite proves is the MARKUP the stylesheet hangs off: exactly one
   * `[data-status]` element, carrying the status and the hue, with nothing
   * beside it. `PodBar.styles.test.ts` proves the declarations.
   *
   * Motion is the THIRD carrier of meaning, after the status word and the
   * status shape, so every case below asserts the status WORD in the same
   * render.
   */
  const RUNNING: TabOverrides = { id: 'a', title: 'Alpha', status: 'running', opened: true };

  /**
   * Every presentational mark inside the tab button: an element whose only job
   * is to be looked at, i.e. one hidden from assistive technology or carrying
   * the status attribute. Before the collapse there were two of these on a
   * running tab; there is now exactly one.
   */
  function marksInTab(): Element[] {
    const tab = screen.getByTestId('pod-tab:a');
    return [...tab.querySelectorAll('*')].filter(
      (el) => el.getAttribute('aria-hidden') === 'true' || el.hasAttribute('data-status'),
    );
  }

  it('draws one dot, and no second mark beside it, for a running Pod', () => {
    const { container } = renderTab(RUNNING);
    const tab = screen.getByTestId('pod-tab:a');
    const dots = tab.querySelectorAll('[data-status]');

    expect(dots).toHaveLength(1);
    const dot = dots[0] as HTMLElement;
    expect(dot.getAttribute('data-status')).toBe('running');
    expect(dot.style.getPropertyValue('--pod-status-color')).toBe(`var(${statusToken('running')})`);
    // The dot is the ONLY thing in the tab that exists to be looked at.
    expect(marksInTab()).toEqual([dot]);
    // Motion is never the only carrier of the state.
    expect(container.textContent).toContain('Running');
  });

  it('puts the status sentence immediately after the dot, with nothing in between', () => {
    // This is where the working indicator used to sit. Nothing took its place.
    renderTab(RUNNING);
    const dot = screen.getByTestId('pod-tab:a').querySelector('[data-status]');
    expect(dot?.nextElementSibling?.textContent).toContain('Running');
  });

  it('adds no accessible name, no text and no test id to the dot', () => {
    // The dot stays a pure mark: the state is spoken by the `srOnly` sentence,
    // not by the element the animation runs on.
    renderTab(RUNNING);
    const dot = screen.getByTestId('pod-tab:a').querySelector('[data-status]') as HTMLElement;
    expect(dot.textContent).toBe('');
    expect(dot.getAttribute('aria-label')).toBeNull();
    expect(dot.getAttribute('data-testid')).toBeNull();
  });

  it.each(['idle', 'running', 'waiting', 'closed', 'beached'] as const)(
    'renders exactly one status dot, in the %s state, and no second mark beside it',
    (status) => {
      const { container } = renderTab({
        id: 'a',
        title: 'Alpha',
        status,
        opened: status === 'idle' || status === 'waiting' || status === 'running',
      });
      // Present-first: the counts below cannot be satisfied by an empty render.
      const tab = screen.getByTestId('pod-tab:a');
      expect(tab).toBeDefined();

      const dots = tab.querySelectorAll('[data-status]');
      expect(dots).toHaveLength(1);
      expect((dots[0] as HTMLElement).getAttribute('data-status')).toBe(status);
      expect(marksInTab()).toEqual([dots[0]]);
      // Colour and motion are never the only carriers.
      expect(container.textContent).toContain(STATUS_WORD[status]);
    },
  );
});
