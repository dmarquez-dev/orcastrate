// @vitest-environment jsdom
/**
 * Composer behaviour (spec 5.2, 5.3, 5.4).
 *
 * The subject is a pure function of `ComposerProps`, so these mount it with
 * plain RTL rather than `renderWithWorkspace`: it reads no context and touches
 * no `window.orcastrate`, and standing up T5's provider would test T5. The
 * contract-conformant parent is `Harness` below, which is the only place any
 * state lives — exactly as in the real app, where that state is T5's.
 */

import { useState, type JSX } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { IpcError, SlashCommandInfo } from '@shared/contracts/ipc';
import type { ComposerState, PodStartVerb } from '../contracts/renderer-state';
import { STEER_PREFILL_PREFIX } from '../contracts/renderer-state';
import { TEST_IDS } from '../contracts/renderer-view';

import { Composer, COMPOSER_RECONNECT_TEST_ID, COMPOSER_START_TEST_ID, disabledMessage } from './Composer';
import { COMPOSER_START_TEST_ID as INDEX_START_TEST_ID } from './index';

afterEach(() => {
  cleanup();
});

function composerState(overrides: Partial<ComposerState> = {}): ComposerState {
  return {
    podId: 'pod-1',
    text: '',
    sending: false,
    error: null,
    disabled: false,
    disabledReason: null,
    startVerb: null,
    ...overrides,
  };
}

/** The verb a contract-consistent state carries for `disabledReason`. */
function startVerbFor(disabledReason: ComposerState['disabledReason']): PodStartVerb | null {
  return disabledReason === 'closed' ? 'start' : null;
}

const input = (): HTMLTextAreaElement =>
  screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;
const sendButton = (): HTMLButtonElement =>
  screen.getByTestId(TEST_IDS.composerSend) as HTMLButtonElement;

/**
 * The composer's key hint, verbatim. It sits at the start of the bottom row in
 * every state where Enter can send, and is not rendered while the Pod is
 * closed or beached.
 */
const HINT = 'Enter sends · Shift+Enter newline · Esc interrupts';

/**
 * The textarea's placeholder where the Pod is neither closed nor beached and
 * typing `/` would open no list: the composer is disabled (awaiting a
 * permission decision, or with no attributed reason), or it has no commands.
 */
const PLACEHOLDER = 'Message this Pod. Enter sends, Shift+Enter adds a line.';

/**
 * The textarea's placeholder where typing `/` would open the slash-command
 * list: the Pod is neither closed nor beached, the composer is not disabled,
 * and it has at least one command.
 */
const SLASH_PLACEHOLDER = 'Message this Pod. Type / for commands. Enter sends, Shift+Enter adds a line.';

/** The textarea's placeholder while the Pod is closed or beached. */
const SHORT_PLACEHOLDER = 'Message this Pod.';

/**
 * The composer's bottom row, located as the element that holds the hint, so it
 * finds the row only in the states that show the hint: every state where Enter
 * can send. Found through the hint's text rather than a `styles.<key>` lookup,
 * because the CSS-module stand-in under test answers a string for any key.
 */
function hintRow(): HTMLElement {
  const row = screen.getByText(HINT).parentElement;
  if (row === null) throw new Error('the composer hint has no parent row');
  return row;
}

/**
 * The composer's bottom row in any state, located as the composer section's
 * last element child. It goes through neither the hint, which a closed or
 * beached Pod does not render, nor the button the row holds, so a test that
 * asserts that button's parent is this row still tests something. Not through
 * a `styles.<key>` lookup either, for the reason `hintRow` gives.
 */
function bottomRow(): HTMLElement {
  const row = screen.getByTestId(TEST_IDS.composer).lastElementChild;
  if (!(row instanceof HTMLElement)) throw new Error('the composer section has no bottom row');
  return row;
}

/**
 * A parent that behaves the way the frozen `WorkspaceActions` say the state
 * layer behaves: `setComposerText` is a local edit, `sendComposer` flips
 * `sending`. Nothing here is the subject; it exists so the subject can be
 * driven the way the app will drive it.
 */
function Harness(props: {
  initial?: Partial<ComposerState>;
  /** Contract behaviour: an edit clears the last send error. Off proves the
   *  composer clears the message itself, without waiting for the state layer. */
  clearErrorOnEdit?: boolean;
  onSend?: () => void;
  onInterrupt?: () => void;
}): JSX.Element {
  const [state, setState] = useState<ComposerState>(composerState(props.initial));
  const [lane, setLane] = useState('lane-matriarch');

  return (
    <div>
      <button type="button" onClick={() => setLane('lane-calf-1')}>
        select calf lane
      </button>
      <span data-testid="selected-lane">{lane}</span>
      <Composer
        state={state}
        onChange={(text) =>
          setState((prev) => ({
            ...prev,
            text,
            error: props.clearErrorOnEdit === false ? prev.error : null,
          }))
        }
        onSend={() => {
          props.onSend?.();
          setState((prev) => ({ ...prev, sending: true }));
        }}
        onInterrupt={() => props.onInterrupt?.()}
        onReconnect={() => undefined}
        onStart={() => undefined}
        commands={[]}
      />
    </div>
  );
}

describe('Composer — bound to the Pod, not the lane (criterion 1)', () => {
  it('keeps its text and stays writable when a read-only Calf lane is selected', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(input(), 'half a thought');
    await user.click(screen.getByRole('button', { name: 'select calf lane' }));

    expect(screen.getByTestId('selected-lane').textContent).toBe('lane-calf-1');
    expect(input().value).toBe('half a thought');
    expect(input().readOnly).toBe(false);
    expect(input().disabled).toBe(false);
    expect(sendButton().disabled).toBe(false);
  });

  it('renders exactly one composer', () => {
    render(<Harness />);
    expect(screen.getAllByTestId(TEST_IDS.composer)).toHaveLength(1);
    expect(screen.getAllByTestId(TEST_IDS.composerInput)).toHaveLength(1);
  });
});

describe('Composer — sending (criterion 2)', () => {
  it('sends on Enter', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} initial={{ text: 'ship it' }} />);

    await user.click(input());
    await user.keyboard('{Enter}');

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(input().value).toBe('ship it');
  });

  it('inserts a newline on Shift+Enter and does not send', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} />);

    await user.type(input(), 'line one{Shift>}{Enter}{/Shift}line two');

    expect(onSend).not.toHaveBeenCalled();
    expect(input().value).toBe('line one\nline two');
  });

  it('disables send while sending, so a second click sends nothing', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness onSend={onSend} initial={{ text: 'once' }} />);

    await user.click(sendButton());
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(sendButton().disabled).toBe(true);

    await user.click(sendButton());
    fireEvent.click(sendButton());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('shows "Sending…" as well as the disabled state — colour is not the only signal', () => {
    render(<Composer state={composerState({ sending: true })} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />);
    expect(sendButton().textContent).toBe('Sending…');
    expect(sendButton().getAttribute('aria-busy')).toBe('true');
  });

  // Every state that keeps Send: open and idle, sending, and disabled while
  // awaiting a permission decision.
  it.each<[string, Partial<ComposerState>]>([
    ['an open idle Pod', {}],
    ['a sending Pod', { sending: true }],
    ['a Pod awaiting permission', { disabled: true, disabledReason: 'awaiting-permission' }],
  ])("keeps Send as the last element of the hint's row for %s, with no Start, Resume or Reconnect", (_label, overrides) => {
    render(<Composer state={composerState(overrides)} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />);
    const row = hintRow();
    expect(sendButton().parentElement).toBe(row);
    expect(row.lastElementChild).toBe(sendButton());
    expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();
    expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull();
  });

  // The third column says whether Send is rendered: a beached or closed Pod
  // shows its way back in Send's slot instead.
  it.each([
    ['beached' as const, 'beached', false],
    ['closed' as const, 'stopped', false],
    ['awaiting-permission' as const, 'permission', true],
  ])('explains a disabled composer (%s) instead of swallowing input', async (reason, fragment, sendRendered) => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(
      <Composer
        state={composerState({ disabled: true, disabledReason: reason, startVerb: startVerbFor(reason), text: 'kept' })}
        onChange={vi.fn()}
        onSend={onSend}
        onInterrupt={vi.fn()}
        onReconnect={vi.fn()}
        onStart={vi.fn()}
        commands={[]}
      />,
    );

    const note = screen.getByTestId('composer-disabled-note');
    expect(note.textContent).toContain(fragment);
    if (sendRendered) {
      expect(sendButton().disabled).toBe(true);
    } else {
      // The row is on screen and ends in a button, so the absence of Send is
      // not an unrendered row.
      expect(bottomRow().lastElementChild?.tagName).toBe('BUTTON');
      expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();
    }
    expect(input().readOnly).toBe(true);
    // The note is wired to the field, so it is announced and not merely painted.
    expect(input().getAttribute('aria-describedby')).toContain(note.id);

    if (sendRendered) {
      await user.click(sendButton());
    } else {
      // A pointer press does not focus a closed or beached Pod's textarea, so
      // focus is put there directly, and the check below shows Enter lands on
      // it.
      act(() => {
        input().focus();
      });
      expect(document.activeElement).toBe(input());
      await user.keyboard('{Enter}');
    }
    expect(onSend).not.toHaveBeenCalled();
  });

  it('has copy for a disabled composer with no attributed reason', () => {
    expect(disabledMessage(composerState({ disabled: true }))).toBeTypeOf('string');
    expect(disabledMessage(composerState())).toBeNull();
  });

  it("has the closed Pod's copy for a disabled composer whose reason is 'closed'", () => {
    expect(disabledMessage(composerState({ disabled: true, disabledReason: 'closed', startVerb: 'start' }))).toBe(
      'This Pod is stopped. Start or resume it before sending a message.',
    );
  });

  it("keeps a closed Pod's draft visible and read-only", () => {
    render(
      <Composer
        state={composerState({ disabled: true, disabledReason: 'closed', startVerb: 'start', text: 'kept' })}
        onChange={vi.fn()}
        onSend={vi.fn()}
        onInterrupt={vi.fn()}
        onReconnect={vi.fn()}
        onStart={vi.fn()}
        commands={[]}
      />,
    );
    expect(input().value).toBe('kept');
    expect(input().readOnly).toBe(true);
  });
});

describe('Composer — Esc interrupts and keeps the draft (criterion 3)', () => {
  it('calls onInterrupt exactly once and leaves the text alone', async () => {
    const user = userEvent.setup();
    const onInterrupt = vi.fn();
    const onSend = vi.fn();
    render(<Harness onInterrupt={onInterrupt} onSend={onSend} />);

    await user.type(input(), 'a draft worth keeping');
    await user.keyboard('{Escape}');

    expect(onInterrupt).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(input().value).toBe('a draft worth keeping');
    expect(document.activeElement).toBe(input());
  });
});

describe('Composer — send failure (criterion 4)', () => {
  const error: IpcError = { code: 'NOT_RUNNING', message: 'Pod process is not running.' };

  it('renders state.error.message verbatim', () => {
    render(<Composer state={composerState({ error })} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />);
    const shown = screen.getByTestId('composer-error');
    expect(shown.textContent).toContain('Pod process is not running.');
    expect(shown.getAttribute('role')).toBe('alert');
  });

  it('clears the message on the next edit even if the parent has not yet', async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ error }} clearErrorOnEdit={false} />);

    expect(screen.getByTestId('composer-error')).toBeTruthy();
    await user.type(input(), 'r');
    expect(screen.queryByTestId('composer-error')).toBeNull();
  });

  it('shows a NEW failure that arrives after an edit', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Composer state={composerState({ error })} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />,
    );
    await user.type(input(), 'x');
    const second: IpcError = { code: 'IO', message: 'Write failed.' };
    rerender(
      <Composer
        state={composerState({ text: 'x', error: second })}
        onChange={vi.fn()}
        onSend={vi.fn()}
        onInterrupt={vi.fn()}
        onReconnect={vi.fn()}
        onStart={vi.fn()}
        commands={[]}
      />,
    );
    expect(screen.getByTestId('composer-error').textContent).toContain('Write failed.');
  });
});

describe('Composer — Steer prefill arrives as ordinary text (criterion 5)', () => {
  it('renders the string it was handed and focuses the input', () => {
    const prefill = `${STEER_PREFILL_PREFIX}agent_7: rerun the failing test`;
    render(
      <Composer state={composerState({ text: prefill })} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />,
    );

    expect(input().value).toBe(prefill);
    expect(document.activeElement).toBe(input());
  });

  it('takes focus when a prefill arrives while mounted, but not on the user\'s own keystrokes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <Composer state={composerState()} onChange={onChange} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />,
    );

    const outside = document.createElement('button');
    document.body.appendChild(outside);
    outside.focus();
    expect(document.activeElement).toBe(outside);

    rerender(
      <Composer
        state={composerState({ text: `${STEER_PREFILL_PREFIX}agent_7: ` })}
        onChange={onChange}
        onSend={vi.fn()}
        onInterrupt={vi.fn()}
        onReconnect={vi.fn()}
        onStart={vi.fn()}
        commands={[]}
      />,
    );
    expect(document.activeElement).toBe(input());

    // A local edit must not re-focus (it is already focused) nor be treated as
    // an external prefill; the harness proves the loop is stable.
    await user.type(input(), 'go');
    expect(onChange).toHaveBeenCalled();
    outside.remove();
  });
});

describe('Composer — contract surface (criteria 12, 13)', () => {
  it('carries every composer data-testid the contract names', () => {
    render(<Composer state={composerState()} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />);
    expect(screen.getByTestId(TEST_IDS.composer)).toBeTruthy();
    expect(screen.getByTestId(TEST_IDS.composerInput)).toBeTruthy();
    expect(screen.getByTestId(TEST_IDS.composerSend)).toBeTruthy();
  });

  it('labels the textarea programmatically', () => {
    render(<Composer state={composerState()} onChange={vi.fn()} onSend={vi.fn()} onInterrupt={vi.fn()} onReconnect={vi.fn()} onStart={vi.fn()} commands={[]} />);
    expect(screen.getByLabelText('Message this Pod')).toBe(input());
  });

});

describe('Composer — Reconnect on a beached Pod', () => {
  function renderFor(
    disabledReason: ComposerState['disabledReason'],
    onReconnect: () => void,
  ): void {
    render(
      <Composer
        state={composerState({
          disabled: disabledReason !== null,
          disabledReason,
          startVerb: startVerbFor(disabledReason),
        })}
        onChange={vi.fn()}
        onSend={vi.fn()}
        onInterrupt={vi.fn()}
        onReconnect={onReconnect}
        onStart={vi.fn()}
        commands={[]}
      />,
    );
  }

  it("renders a 'Reconnect' button for 'beached', reached by Tab from the textarea and operated by Enter", async () => {
    const user = userEvent.setup();
    const onReconnect = vi.fn();
    renderFor('beached', onReconnect);

    const control = screen.getByTestId(COMPOSER_RECONNECT_TEST_ID);
    expect(COMPOSER_RECONNECT_TEST_ID).toBe('composer-reconnect');
    expect(screen.getByRole('button', { name: 'Reconnect' })).toBe(control);

    // KEYBOARD ALONE: Tab lands on the textarea first, then on the control.
    await user.tab();
    expect(document.activeElement).toBe(input());
    await user.tab();
    expect(document.activeElement).toBe(control);

    await user.keyboard('{Enter}');
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it("puts Reconnect in Send's slot for 'beached', as the last element of the bottom row, and renders no Send", () => {
    renderFor('beached', vi.fn());

    // Present first: the control and the row are on screen, so the absence
    // below is about Send and not about an unrendered composer.
    const control = screen.getByTestId(COMPOSER_RECONNECT_TEST_ID);
    const row = bottomRow();
    expect(control.parentElement).toBe(row);
    expect(row.lastElementChild).toBe(control);
    expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();
  });

  it("calls onReconnect once when the 'beached' control is clicked", async () => {
    const user = userEvent.setup();
    const onReconnect = vi.fn();
    renderFor('beached', onReconnect);

    await user.click(screen.getByRole('button', { name: 'Reconnect' }));
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  // Every other member of `ComposerState['disabledReason']`.
  it.each([null, 'awaiting-permission' as const, 'closed' as const])(
    'renders no Reconnect control for %s, and Tab never reaches one',
    async (disabledReason) => {
      const user = userEvent.setup();
      const onReconnect = vi.fn();
      renderFor(disabledReason, onReconnect);

      expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Reconnect' })).toBeNull();

      const reached: Element[] = [];
      for (let step = 0; step < 4; step += 1) {
        await user.tab();
        if (document.activeElement !== null) reached.push(document.activeElement);
      }
      // Tab did move: the textarea was reached, so the walk is not vacuous.
      expect(reached).toContain(input());
      expect(reached.some((element) => element.getAttribute('data-testid') === COMPOSER_RECONNECT_TEST_ID)).toBe(
        false,
      );
      expect(onReconnect).not.toHaveBeenCalled();
    },
  );
});

describe('Composer — Start or Resume on a closed Pod', () => {
  interface Callbacks {
    onSend?: () => void;
    onReconnect?: () => void;
    onStart?: () => void;
  }

  function renderClosed(startVerb: PodStartVerb, callbacks: Callbacks = {}): void {
    render(
      <Composer
        state={composerState({ disabled: true, disabledReason: 'closed', startVerb })}
        onChange={vi.fn()}
        onSend={callbacks.onSend ?? vi.fn()}
        onInterrupt={vi.fn()}
        onReconnect={callbacks.onReconnect ?? vi.fn()}
        onStart={callbacks.onStart ?? vi.fn()}
        commands={[]}
      />,
    );
  }

  const startControl = (): HTMLElement => screen.getByTestId(COMPOSER_START_TEST_ID);

  it("exports the control's test id as 'composer-start', re-exported by the composer index", () => {
    expect(COMPOSER_START_TEST_ID).toBe('composer-start');
    expect(INDEX_START_TEST_ID).toBe('composer-start');
  });

  // Both members of `PodStartVerb`.
  it.each<[PodStartVerb, string]>([
    ['start', 'Start'],
    ['resume', 'Resume'],
  ])("labels the control for startVerb '%s' as '%s', which is also its accessible name", (startVerb, name) => {
    renderClosed(startVerb);
    expect(startControl().textContent).toBe(name);
    expect(screen.getByRole('button', { name })).toBe(startControl());
  });

  // Both members of `PodStartVerb`.
  it.each<PodStartVerb>(['start', 'resume'])(
    "puts the control for startVerb '%s' in Send's slot, as the last element of the bottom row, and renders no Send",
    (startVerb) => {
      renderClosed(startVerb);

      // Present first: the control and the row are on screen, so the absence
      // below is about Send and not about an unrendered composer.
      const control = startControl();
      const row = bottomRow();
      expect(control.parentElement).toBe(row);
      expect(row.lastElementChild).toBe(control);
      expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();
    },
  );

  // Every member of `ComposerState['disabledReason']` other than 'closed', each
  // with the `startVerb` the contract pairs it with.
  it.each([null, 'awaiting-permission' as const, 'beached' as const])(
    'renders no Start or Resume control for %s',
    (disabledReason) => {
      render(
        <Composer
          state={composerState({
            disabled: disabledReason !== null,
            disabledReason,
            startVerb: startVerbFor(disabledReason),
          })}
          onChange={vi.fn()}
          onSend={vi.fn()}
          onInterrupt={vi.fn()}
          onReconnect={vi.fn()}
          onStart={vi.fn()}
          commands={[]}
        />,
      );
      expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Resume' })).toBeNull();
    },
  );

  it("places the control after the disabled note, in Send's slot at the end of the bottom row", () => {
    renderClosed('start');
    const note = screen.getByTestId('composer-disabled-note');
    const control = startControl();
    const row = bottomRow();

    expect(note.compareDocumentPosition(control) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(control.parentElement).toBe(row);
    expect(row.lastElementChild).toBe(control);
    expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();
  });

  it('is reached by Tab from the textarea and operated by Enter, calling only onStart', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    const onReconnect = vi.fn();
    const onStart = vi.fn();
    renderClosed('resume', { onSend, onReconnect, onStart });

    // KEYBOARD ALONE: Tab lands on the textarea first, then on the control.
    await user.tab();
    expect(document.activeElement).toBe(input());
    await user.tab();
    expect(document.activeElement).toBe(startControl());

    await user.keyboard('{Enter}');
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(onReconnect).not.toHaveBeenCalled();
  });

  it('calls onStart once when the control is clicked', async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    renderClosed('start', { onStart });

    await user.click(startControl());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('moves focus to the textarea on activation, before onStart is called', async () => {
    const user = userEvent.setup();
    let focusedWhenCalled: Element | null = null;
    const onStart = vi.fn(() => {
      focusedWhenCalled = document.activeElement;
    });
    renderClosed('start', { onStart });

    await user.click(startControl());
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(focusedWhenCalled).toBe(input());
    expect(document.activeElement).toBe(input());
  });
});

describe('Composer — the key hint and the long placeholder show only where Enter can send', () => {
  function renderState(overrides: Partial<ComposerState>): void {
    render(
      <Composer
        state={composerState(overrides)}
        onChange={vi.fn()}
        onSend={vi.fn()}
        onInterrupt={vi.fn()}
        onReconnect={vi.fn()}
        onStart={vi.fn()}
        commands={[]}
      />,
    );
  }

  // `beached`, and `closed` with each member of `PodStartVerb`: every state
  // whose row holds a way back instead of Send.
  it.each<[string, Partial<ComposerState>, string]>([
    ['a beached Pod', { disabled: true, disabledReason: 'beached', startVerb: null }, COMPOSER_RECONNECT_TEST_ID],
    ["a closed Pod with startVerb 'start'", { disabled: true, disabledReason: 'closed', startVerb: 'start' }, COMPOSER_START_TEST_ID],
    ["a closed Pod with startVerb 'resume'", { disabled: true, disabledReason: 'closed', startVerb: 'resume' }, COMPOSER_START_TEST_ID],
  ])('renders no key hint and the short placeholder for %s, with the way back alone in the bottom row', (_label, overrides, controlTestId) => {
    renderState(overrides);

    // Present first: the composer and its bottom row are on screen, so the
    // absences below are not an unrendered composer.
    const section = screen.getByTestId(TEST_IDS.composer);
    const control = screen.getByTestId(controlTestId);
    const row = bottomRow();
    expect(row.contains(control)).toBe(true);

    expect(section.textContent).not.toContain('Enter sends');
    expect(input().placeholder).toBe(SHORT_PLACEHOLDER);
    // The button is the row's only child: no hint, and no empty stand-in.
    expect(row.childNodes).toHaveLength(1);
    expect(row.firstChild).toBe(control);
  });

  // Every state that keeps Send: open and idle, sending, awaiting a permission
  // decision, and disabled with no attributed reason. `renderState` passes no
  // commands, so each shows the long placeholder without the `/` clause.
  it.each<[string, Partial<ComposerState>]>([
    ['an open idle Pod', {}],
    ['a sending Pod', { sending: true }],
    ['a Pod awaiting permission', { disabled: true, disabledReason: 'awaiting-permission' }],
    ['a Pod disabled with no attributed reason', { disabled: true, disabledReason: null }],
  ])('shows the full key hint and the long placeholder for %s', (_label, overrides) => {
    renderState(overrides);

    const section = screen.getByTestId(TEST_IDS.composer);
    const row = bottomRow();
    expect(section.contains(row)).toBe(true);
    expect(screen.getByText(HINT).parentElement).toBe(row);
    expect(row.lastElementChild).toBe(sendButton());
    expect(input().placeholder).toBe(PLACEHOLDER);
  });
});

/** One command: enough for `/` alone to match, and so to open the list. */
const HELP_COMMAND: SlashCommandInfo = {
  name: 'help',
  description: 'Show help and available commands',
  argumentHint: '',
  aliases: [],
};

/**
 * Every closed or beached state, each with the `startVerb` the contract pairs
 * it with: `beached`, and `closed` with each member of `PodStartVerb`.
 */
const CLOSED_OR_BEACHED: [string, Partial<ComposerState>][] = [
  ['a beached Pod', { disabled: true, disabledReason: 'beached', startVerb: null }],
  ["a closed Pod with startVerb 'start'", { disabled: true, disabledReason: 'closed', startVerb: 'start' }],
  ["a closed Pod with startVerb 'resume'", { disabled: true, disabledReason: 'closed', startVerb: 'resume' }],
];

/**
 * Every state that is neither closed nor beached: open and idle, sending,
 * awaiting a permission decision, and disabled with no attributed reason.
 */
const NEITHER_CLOSED_NOR_BEACHED: [string, Partial<ComposerState>][] = [
  ['an open idle Pod', {}],
  ['a sending Pod', { sending: true }],
  ['a Pod awaiting permission', { disabled: true, disabledReason: 'awaiting-permission' }],
  ['a Pod disabled with no attributed reason', { disabled: true, disabledReason: null }],
];

function renderWithCommands(overrides: Partial<ComposerState>, commands: readonly SlashCommandInfo[]): void {
  render(
    <Composer
      state={composerState(overrides)}
      onChange={vi.fn()}
      onSend={vi.fn()}
      onInterrupt={vi.fn()}
      onReconnect={vi.fn()}
      onStart={vi.fn()}
      commands={commands}
    />,
  );
}

describe('Composer — the placeholder names `/` only where typing `/` would open the list', () => {
  // The two states that are not disabled and not closed or beached.
  it.each<[string, Partial<ComposerState>]>([
    ['an open idle Pod', {}],
    ['a sending Pod', { sending: true }],
  ])('shows the placeholder that names `/` for %s with a command', (_label, overrides) => {
    renderWithCommands(overrides, [HELP_COMMAND]);
    expect(input().placeholder).toBe(SLASH_PLACEHOLDER);
  });

  // The two disabled states that are not closed or beached.
  it.each<[string, Partial<ComposerState>]>([
    ['a Pod awaiting permission', { disabled: true, disabledReason: 'awaiting-permission' }],
    ['a Pod disabled with no attributed reason', { disabled: true, disabledReason: null }],
  ])('shows the long placeholder without the `/` clause for %s, even with a command', (_label, overrides) => {
    renderWithCommands(overrides, [HELP_COMMAND]);
    expect(input().placeholder).toBe(PLACEHOLDER);
  });

  it.each(CLOSED_OR_BEACHED)('shows the short placeholder for %s, even with a command', (_label, overrides) => {
    renderWithCommands(overrides, [HELP_COMMAND]);
    expect(input().placeholder).toBe(SHORT_PLACEHOLDER);
  });

  it('shows the long placeholder without the `/` clause for an open idle Pod with no commands', () => {
    renderWithCommands({}, []);
    expect(input().placeholder).toBe(PLACEHOLDER);
  });

  // Every state with a command, and the open idle Pod with none. A draft of
  // `/` is a prefill, so the composer focuses itself, and the list opens
  // wherever it can. The third column is whether it should.
  it.each<[string, Partial<ComposerState>, readonly SlashCommandInfo[], boolean]>([
    ...NEITHER_CLOSED_NOR_BEACHED.map(
      ([label, overrides]): [string, Partial<ComposerState>, readonly SlashCommandInfo[], boolean] => [
        label,
        overrides,
        [HELP_COMMAND],
        overrides.disabled !== true,
      ],
    ),
    ...CLOSED_OR_BEACHED.map(
      ([label, overrides]): [string, Partial<ComposerState>, readonly SlashCommandInfo[], boolean] => [
        label,
        overrides,
        [HELP_COMMAND],
        false,
      ],
    ),
    ['an open idle Pod with no commands', {}, [], false],
  ])('for %s, `/` opens the list exactly when the placeholder names `/`', (_label, overrides, commands, opens) => {
    renderWithCommands({ ...overrides, text: '/' }, commands);
    expect(document.activeElement).toBe(input());
    expect(input().placeholder === SLASH_PLACEHOLDER).toBe(opens);
    expect(screen.queryByRole('listbox') !== null).toBe(opens);
  });
});

describe("Composer — a pointer press does not focus a closed or beached Pod's textarea", () => {
  it.each(CLOSED_OR_BEACHED)(
    'leaves the textarea of %s unfocused after a click, because its mousedown default is prevented',
    async (_label, overrides) => {
      const user = userEvent.setup();
      renderWithCommands(overrides, [HELP_COMMAND]);

      await user.click(input());
      expect(document.activeElement).not.toBe(input());
      expect(fireEvent.mouseDown(input())).toBe(false);
    },
  );

  // Positive controls: the same click does focus every other state's textarea,
  // so the absence of focus above is the prevented default and not a click
  // that never focuses.
  it.each(NEITHER_CLOSED_NOR_BEACHED)(
    'focuses the textarea of %s on a click, and leaves its mousedown default alone',
    async (_label, overrides) => {
      const user = userEvent.setup();
      renderWithCommands(overrides, [HELP_COMMAND]);

      await user.click(input());
      expect(document.activeElement).toBe(input());
      expect(fireEvent.mouseDown(input())).toBe(true);
    },
  );

  // Preventing mousedown's default also cancels the blur a click would cause,
  // so the press blurs whatever other element had focus itself. Each case puts
  // focus on the way back first, the control a following Enter or Space would
  // otherwise activate, and checks it is there, so the `document.body` check
  // after the click cannot pass on focus that was never anywhere else.
  it.each<[string, Partial<ComposerState>, string]>([
    ['a beached Pod', { disabled: true, disabledReason: 'beached', startVerb: null }, COMPOSER_RECONNECT_TEST_ID],
    ["a closed Pod with startVerb 'start'", { disabled: true, disabledReason: 'closed', startVerb: 'start' }, COMPOSER_START_TEST_ID],
    ["a closed Pod with startVerb 'resume'", { disabled: true, disabledReason: 'closed', startVerb: 'resume' }, COMPOSER_START_TEST_ID],
  ])(
    'takes focus off the way back of %s on a click, so a following Enter or Space activates nothing',
    async (_label, overrides, controlTestId) => {
      const user = userEvent.setup();
      const onStart = vi.fn();
      const onReconnect = vi.fn();
      render(
        <Composer
          state={composerState(overrides)}
          onChange={vi.fn()}
          onSend={vi.fn()}
          onInterrupt={vi.fn()}
          onReconnect={onReconnect}
          onStart={onStart}
          commands={[HELP_COMMAND]}
        />,
      );
      const control = screen.getByTestId(controlTestId);
      act(() => {
        control.focus();
      });
      expect(document.activeElement).toBe(control);

      await user.click(input());
      expect(document.activeElement).toBe(document.body);

      await user.keyboard('{Enter}');
      await user.keyboard(' ');
      expect(onStart).not.toHaveBeenCalled();
      expect(onReconnect).not.toHaveBeenCalled();
    },
  );

  // The one element the press does not blur is the textarea itself: one that
  // already has focus keeps it.
  it.each(CLOSED_OR_BEACHED)('keeps focus on the textarea of %s when it already had it', async (_label, overrides) => {
    const user = userEvent.setup();
    renderWithCommands(overrides, [HELP_COMMAND]);
    act(() => {
      input().focus();
    });
    expect(document.activeElement).toBe(input());

    await user.click(input());
    expect(document.activeElement).toBe(input());
  });

  it.each(CLOSED_OR_BEACHED)('still focuses the read-only textarea of %s on Tab', async (_label, overrides) => {
    const user = userEvent.setup();
    renderWithCommands(overrides, [HELP_COMMAND]);

    expect(input().readOnly).toBe(true);
    await user.tab();
    expect(document.activeElement).toBe(input());
  });
});
