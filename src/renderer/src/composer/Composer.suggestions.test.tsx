// @vitest-environment jsdom
/**
 * Composer slash-command suggestions: the list above the textarea.
 *
 * The rules under test: the list is open while the composer is enabled, the
 * textarea has focus, the draft is a leading `/` followed by no whitespace,
 * some command matches the text after `/` by `matchSlashCommands`' rule (a name
 * or alias prefix, else an in-order subsequence with gaps, ignoring case), and
 * Esc has not dismissed it for this exact draft. A draft that differs from the dismissed
 * one, by any route, clears the dismissal. It shows at most five rows. ArrowDown and ArrowUp move
 * the selection and wrap; Tab, Enter or a press on a row writes
 * `'/' + name + ' '` through `onChange`; Esc closes it. While it is closed,
 * Enter sends and Esc interrupts exactly as without it. A command's non-empty
 * argument hint shows after its name, in the name's grid item, and a pick never
 * writes it; a command whose hint is `''` gets no hint element. While the list
 * is open, a ghost-text layer shows the draft followed, in an element of its
 * own, by the rest of the SELECTED row's name as the name spells it, only
 * where that name starts with the text after `/`, ignoring case: a row that
 * matched only through an alias or only as a subsequence gets no ghost, nor
 * does a draft that already spells the whole name, and a closed list shows
 * none. The ghost is visual only: hidden from assistive technology, never
 * focusable, and no key's behaviour changes while it shows.
 *
 * Mounted with plain RTL, as in `Composer.test.tsx`: the subject is a pure
 * function of its props, and `Harness` below is the only place state lives.
 */

import { useState, type JSX } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { SlashCommandInfo } from '@shared/contracts/ipc';
import type { ComposerState } from '../contracts/renderer-state';
import { TEST_IDS } from '../contracts/renderer-view';

import { COMPOSER_GHOST_REMAINDER_TEST_ID, COMPOSER_GHOST_TEST_ID, Composer } from './Composer';
import styles from './Composer.module.css';

afterEach(() => {
  cleanup();
});

function command(name: string, description: string, aliases: string[] = []): SlashCommandInfo {
  return { name, description, argumentHint: '', aliases };
}

const HELP = command('help', 'Show help and available commands');
const CLEAR = command('clear', 'Clear conversation history');
const COMPACT = command('compact', 'Compact the conversation');
const CONFIG = command('config', 'Open the config panel');
const USAGE = command('usage', 'Show plan usage limits', ['stats']);

const THREE = [HELP, CLEAR, COMPACT];

/** A command with an argument hint; `[` and `]` make the regex escape below load-bearing. */
const REVIEW: SlashCommandInfo = {
  name: 'review',
  description: 'Review a pull request',
  argumentHint: '<pr> [focus]',
  aliases: [],
};

/**
 * A class from the imported `Composer.module.css`, asserted real. Without the
 * check, a negative lookup by class could be reading `undefined` and hold
 * vacuously.
 */
function className(key: string): string {
  const name = styles[key];
  if (name === undefined || name === '') throw new Error(`Composer.module.css yields no class for "${key}"`);
  return name;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The one element among `elements` whose textContent is exactly `text`, asserted unique. */
function only(elements: readonly Element[], text: string): Element {
  const found = elements.filter((el) => el.textContent === text);
  expect(found).toHaveLength(1);
  const [element] = found;
  if (element === undefined) throw new Error(`no element has textContent ${JSON.stringify(text)}`);
  return element;
}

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

const input = (): HTMLTextAreaElement => {
  const element = screen.getByTestId(TEST_IDS.composerInput);
  if (!(element instanceof HTMLTextAreaElement)) throw new Error('composer input is not a textarea');
  return element;
};

const options = (): HTMLElement[] => within(screen.getByRole('listbox')).getAllByRole('option');

const selectedIndex = (): number =>
  options().findIndex((option) => option.getAttribute('aria-selected') === 'true');

/**
 * Every ghost-text layer inside the composer section. Located by `data-testid`,
 * never by a CSS-module class: under this repository's vitest config a class
 * lookup reads a Proxy that answers for any key, so an absence found that way
 * could not fail.
 */
const ghosts = (): HTMLElement[] =>
  within(screen.getByTestId(TEST_IDS.composer)).queryAllByTestId(COMPOSER_GHOST_TEST_ID);

/**
 * The remainder the one ghost shows for `draft`. Asserts there is exactly one
 * ghost, that it holds `draft` as its leading text followed by the remainder,
 * and that the remainder sits in an element of its own as the ghost's last
 * child.
 */
function shownRemainder(draft: string): string {
  const shown = ghosts();
  expect(shown).toHaveLength(1);
  const [ghost] = shown;
  if (ghost === undefined) throw new Error('no ghost-text layer is rendered');
  const remainders = within(ghost).getAllByTestId(COMPOSER_GHOST_REMAINDER_TEST_ID);
  expect(remainders).toHaveLength(1);
  const [remainder] = remainders;
  if (remainder === undefined) throw new Error('the ghost holds no remainder element');
  expect(remainder.parentElement).toBe(ghost);
  expect(ghost.lastChild).toBe(remainder);
  const lead = ghost.firstChild;
  expect(lead?.nodeType).toBe(Node.TEXT_NODE);
  expect(lead?.textContent).toBe(draft);
  const text = remainder.textContent ?? '';
  expect(ghost.textContent).toBe(`${draft}${text}`);
  return text;
}

/** The name text of the selected option, asserting the list is open with a row selected. */
function selectedName(): string {
  const selected = options()[selectedIndex()];
  if (selected === undefined) throw new Error('no option is selected');
  const name = Array.from(selected.querySelectorAll('*')).find((el) => /^\/\S+$/.test(el.textContent ?? ''));
  if (name === undefined) throw new Error('the selected option shows no /name');
  return name.textContent ?? '';
}

/** A parent holding the draft, as the state layer does: every edit lands in `text`. */
function Harness(props: {
  text: string;
  commands: readonly SlashCommandInfo[];
  disabled?: boolean;
  onChange?: (text: string) => void;
  onSend?: () => void;
  onInterrupt?: () => void;
}): JSX.Element {
  const [state, setState] = useState<ComposerState>(
    composerState({ text: props.text, disabled: props.disabled ?? false }),
  );
  return (
    <Composer
      state={state}
      onChange={(text) => {
        props.onChange?.(text);
        setState((prev) => ({ ...prev, text }));
      }}
      onSend={() => props.onSend?.()}
      onInterrupt={() => props.onInterrupt?.()}
      onReconnect={() => undefined}
      onStart={() => undefined}
      commands={props.commands}
    />
  );
}

describe('Composer suggestions — what the list shows', () => {
  it("renders one named listbox holding one option per command, in order, each hint-less command's option showing '/name' and the description", () => {
    render(<Harness text="/" commands={THREE} />);

    const listboxes = screen.getAllByRole('listbox');
    expect(listboxes).toHaveLength(1);
    expect(screen.getByRole('listbox', { name: /\S/ })).toBe(listboxes[0]);

    const shown = options();
    expect(shown).toHaveLength(3);
    THREE.forEach((expected, index) => {
      const option = shown[index];
      if (option === undefined) throw new Error(`option ${index} is missing`);
      const descendants = Array.from(option.querySelectorAll('*'));
      expect(descendants.filter((el) => el.textContent === `/${expected.name}`)).toHaveLength(1);
      expect(descendants.filter((el) => el.textContent === expected.description)).toHaveLength(1);

      const visible = option.cloneNode(true);
      if (!(visible instanceof HTMLElement)) throw new Error(`option ${index} did not clone as an element`);
      visible.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
      expect(visible.textContent).toMatch(
        new RegExp(`^\\s*/${expected.name}\\s*${expected.description}\\s*$`),
      );
    });
  });

  it("shows, in order, '/name', the argument hint and the description for a command with a hint, the hint read by assistive technology", () => {
    render(<Harness text="/" commands={[REVIEW, HELP]} />);

    const option = options()[0];
    if (option === undefined) throw new Error('option 0 is missing');
    const descendants = Array.from(option.querySelectorAll('*'));
    const name = only(descendants, `/${REVIEW.name}`);
    const hint = only(descendants, REVIEW.argumentHint);
    const description = only(descendants, REVIEW.description);

    expect(name.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(hint.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);

    for (let el: Element | null = hint; el !== null && el !== option; el = el.parentElement) {
      expect(el.getAttribute('aria-hidden')).not.toBe('true');
    }

    const visible = option.cloneNode(true);
    if (!(visible instanceof HTMLElement)) throw new Error('option 0 did not clone as an element');
    visible.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    expect(visible.textContent).toMatch(
      new RegExp(
        `^\\s*/${escapeRegExp(REVIEW.name)}\\s+${escapeRegExp(REVIEW.argumentHint)}\\s*${escapeRegExp(REVIEW.description)}\\s*$`,
      ),
    );
  });

  it('renders no hint element in the option of a command whose hint is empty, and one in the option of a command with a hint', () => {
    render(<Harness text="/" commands={[REVIEW, HELP]} />);
    const hintClass = className('suggestionHint');

    const [withHint, withoutHint] = options();
    if (withHint === undefined || withoutHint === undefined) throw new Error('expected two options');
    expect(withHint.getElementsByClassName(hintClass)).toHaveLength(1);
    expect(withoutHint.getElementsByClassName(hintClass)).toHaveLength(0);
  });

  it('places the hint beside the name inside one grid item, so an option has at most three grid children', () => {
    render(<Harness text="/" commands={[REVIEW, HELP]} />);

    /** The child of `option` that `el` sits in, or `el` itself when it is one. */
    const gridItem = (option: Element, el: Element): Element => {
      let current: Element = el;
      while (current.parentElement !== option) {
        const parent = current.parentElement;
        if (parent === null) throw new Error('element is not inside the option');
        current = parent;
      }
      return current;
    };

    options().forEach((option, index) => {
      expect(option.children.length, `option ${index}`).toBeLessThanOrEqual(3);
    });

    const option = options()[0];
    if (option === undefined) throw new Error('option 0 is missing');
    const descendants = Array.from(option.querySelectorAll('*'));
    const name = only(descendants, `/${REVIEW.name}`);
    const hint = only(descendants, REVIEW.argumentHint);
    const item = gridItem(option, hint);
    expect(gridItem(option, name)).toBe(item);
    expect(item).not.toBe(name);
    expect(item).not.toBe(hint);
    expect(item.classList.contains(className('suggestionCommand'))).toBe(true);
  });

  it('renders exactly five options when eight commands match', () => {
    const eight = ['a1', 'b2', 'c3', 'd4', 'e5', 'f6', 'g7', 'h8'].map((name) => command(name, `${name} does a thing`));
    render(<Harness text="/" commands={eight} />);
    expect(options()).toHaveLength(5);
  });

  it('renders no listbox while the composer is disabled, even when commands match', () => {
    render(<Harness text="/" commands={THREE} disabled />);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it("renders no listbox for a closed Pod's focused composer, and one for the same draft once enabled", async () => {
    const user = userEvent.setup();
    const view = (state: ComposerState): JSX.Element => (
      <Composer
        state={state}
        onChange={() => undefined}
        onSend={() => undefined}
        onInterrupt={() => undefined}
        onReconnect={() => undefined}
        onStart={() => undefined}
        commands={THREE}
      />
    );

    const closed = render(
      view(composerState({ text: '/', disabled: true, disabledReason: 'closed', startVerb: 'start' })),
    );
    await user.click(input());
    expect(document.activeElement).toBe(input());
    expect(screen.queryByRole('listbox')).toBeNull();
    closed.unmount();

    // Positive control: the same draft, commands and focus, enabled.
    render(view(composerState({ text: '/' })));
    await user.click(input());
    expect(document.activeElement).toBe(input());
    expect(screen.getByRole('listbox')).toBeTruthy();
  });
});

describe('Composer suggestions — accessibility wiring', () => {
  it('points the textarea at the listbox and the selected option while open, and at neither once Esc closes it', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);

    const listbox = screen.getByRole('listbox');
    expect(listbox.id).not.toBe('');
    expect(input().getAttribute('aria-autocomplete')).toBe('list');
    expect(input().getAttribute('aria-controls')).toBe(listbox.id);
    const selected = options()[selectedIndex()];
    if (selected === undefined) throw new Error('no option is selected');
    expect(selected.id).not.toBe('');
    expect(input().getAttribute('aria-activedescendant')).toBe(selected.id);

    await user.keyboard('{ArrowDown}');
    const moved = options()[1];
    if (moved === undefined) throw new Error('option 1 is missing');
    expect(input().getAttribute('aria-activedescendant')).toBe(moved.id);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input().hasAttribute('aria-controls')).toBe(false);
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('gives a textarea whose draft opens no list neither aria-controls nor aria-activedescendant', () => {
    render(<Harness text="hello" commands={THREE} />);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input().hasAttribute('aria-controls')).toBe(false);
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('marks the selected option with aria-selected and a hidden marker no other option carries', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);

    const check = (expected: number): void => {
      options().forEach((option, index) => {
        expect(option.getAttribute('aria-selected')).toBe(index === expected ? 'true' : 'false');
        expect(option.querySelectorAll('[aria-hidden="true"]')).toHaveLength(index === expected ? 1 : 0);
      });
    };
    check(0);
    await user.keyboard('{ArrowDown}');
    check(1);
  });
});

describe('Composer suggestions — moving the selection', () => {
  it('selects row 1 on ArrowDown from row 0', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    expect(selectedIndex()).toBe(0);
    await user.keyboard('{ArrowDown}');
    expect(selectedIndex()).toBe(1);
  });

  it('wraps ArrowDown from the last row to row 0', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(selectedIndex()).toBe(2);
    await user.keyboard('{ArrowDown}');
    expect(selectedIndex()).toBe(0);
  });

  it('wraps ArrowUp from row 0 to the last row', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    expect(selectedIndex()).toBe(0);
    await user.keyboard('{ArrowUp}');
    expect(selectedIndex()).toBe(2);
  });

  it("selects row 0 when further typing changes the rows shown, '/' to '/c'", async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    await user.keyboard('{ArrowDown}');
    expect(selectedIndex()).toBe(1);

    await user.keyboard('c');
    expect(input().value).toBe('/c');
    expect(options()).toHaveLength(2);
    expect(selectedIndex()).toBe(0);
  });
});

describe('Composer suggestions — accepting a row', () => {
  it("writes '/' + rows[1].name + ' ' on Enter with row 1 selected, and does not send", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSend = vi.fn();
    render(<Harness text="/" commands={THREE} onChange={onChange} onSend={onSend} />);

    await user.keyboard('{ArrowDown}{Enter}');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(`/${CLEAR.name} `);
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it("writes '/' + rows[0].name + ' ' on Tab, does not send, and keeps focus in the textarea", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSend = vi.fn();
    render(<Harness text="/" commands={THREE} onChange={onChange} onSend={onSend} />);
    expect(document.activeElement).toBe(input());

    await user.keyboard('{Tab}');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(`/${HELP.name} `);
    expect(onSend).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input());
  });

  it("writes the canonical '/usage ' when the row matched only by its alias 'stats'", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness text="/st" commands={[HELP, USAGE]} onChange={onChange} />);
    expect(options()).toHaveLength(1);

    await user.keyboard('{Enter}');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('/usage ');
  });

  it("writes '/' + rows[1].name + ' ' on a mousedown on the second option, and keeps focus in the textarea", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness text="/" commands={THREE} onChange={onChange} />);
    expect(document.activeElement).toBe(input());
    const second = options()[1];
    if (second === undefined) throw new Error('option 1 is missing');

    await user.pointer({ keys: '[MouseLeft>]', target: second });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(`/${CLEAR.name} `);
    expect(document.activeElement).toBe(input());
  });
});

describe('Composer suggestions — accepting a row whose command has an argument hint', () => {
  it("writes '/' + name + ' ' and no hint text on Tab", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness text="/" commands={[REVIEW, HELP]} onChange={onChange} />);

    await user.keyboard('{Tab}');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(`/${REVIEW.name} `);
  });

  it("writes '/' + name + ' ' and no hint text on a mousedown on the hint itself", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness text="/" commands={[HELP, REVIEW]} onChange={onChange} />);
    const second = options()[1];
    if (second === undefined) throw new Error('option 1 is missing');
    const hint = only(Array.from(second.querySelectorAll('*')), REVIEW.argumentHint);

    await user.pointer({ keys: '[MouseLeft>]', target: hint });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(`/${REVIEW.name} `);
    expect(document.activeElement).toBe(input());
  });
});

describe('Composer suggestions — Esc closes the list', () => {
  it('removes the listbox on Escape and calls neither onInterrupt nor onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onInterrupt = vi.fn();
    render(<Harness text="/" commands={THREE} onChange={onChange} onInterrupt={onInterrupt} />);
    expect(screen.getByRole('listbox')).toBeTruthy();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onInterrupt).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("shows the listbox again, with row 0 selected, after an edit that still matches, '/c' to '/co'", async () => {
    const user = userEvent.setup();
    render(<Harness text="/c" commands={[CLEAR, COMPACT, CONFIG]} />);
    await user.keyboard('{ArrowDown}{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.keyboard('o');

    expect(input().value).toBe('/co');
    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(selectedIndex()).toBe(0);
  });
});

describe('Composer suggestions — focus opens and closes the list', () => {
  it('closes the list when the textarea loses focus', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    expect(document.activeElement).toBe(input());
    expect(screen.getByRole('listbox')).toBeTruthy();

    await user.click(document.body);

    expect(document.activeElement).not.toBe(input());
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input().getAttribute('aria-expanded')).not.toBe('true');
    expect(input().hasAttribute('aria-controls')).toBe(false);
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('reopens the list when the textarea is focused again and the draft still matches', async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    await user.click(document.body);
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.click(input());

    expect(document.activeElement).toBe(input());
    expect(input().value).toBe('/');
    expect(options()).toHaveLength(3);
    expect(selectedIndex()).toBe(0);
  });
});

describe('Composer suggestions — an Esc dismissal lasts only while the draft is unchanged', () => {
  it('shows the list again when the parent rewrites the draft away and back, with no local edit', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const view = (text: string): JSX.Element => (
      <Composer
        state={composerState({ text })}
        onChange={onChange}
        onSend={() => undefined}
        onInterrupt={() => undefined}
        onReconnect={() => undefined}
        onStart={() => undefined}
        commands={THREE}
      />
    );
    const { rerender } = render(view('/'));
    expect(screen.getByRole('listbox')).toBeTruthy();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();

    rerender(view('hello'));
    expect(screen.queryByRole('listbox')).toBeNull();

    rerender(view('/'));

    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input());
    expect(options()).toHaveLength(3);
  });
});

describe('Composer suggestions — a closed list leaves every key as it was', () => {
  it("sends exactly once on Enter for '/compact now', which opens no list", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Harness text="/compact now" commands={[COMPACT]} onSend={onSend} />);
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.keyboard('{Enter}');

    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("sends exactly once on Enter and interrupts exactly once on Escape for '/zz', which matches nothing", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    const onInterrupt = vi.fn();
    render(<Harness text="/zz" commands={THREE} onSend={onSend} onInterrupt={onInterrupt} />);
    expect(screen.queryByRole('listbox')).toBeNull();

    await user.keyboard('{Enter}');
    await user.keyboard('{Escape}');

    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onInterrupt).toHaveBeenCalledTimes(1);
  });

  it('does not intercept Tab, which moves focus out of the textarea and writes nothing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness text="hello" commands={THREE} onChange={onChange} />);
    expect(document.activeElement).toBe(input());

    await user.keyboard('{Tab}');

    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).not.toBe(input());
  });
});

describe('Composer suggestions — ghost text shows the rest of the selected name', () => {
  it("shows the draft '/c' followed by 'lear', the rest of the selected '/clear'", () => {
    render(<Harness text="/c" commands={THREE} />);
    expect(selectedIndex()).toBe(0);
    expect(selectedName()).toBe(`/${CLEAR.name}`);

    expect(shownRemainder('/c')).toBe('lear');
  });

  it("shows 'pact' after '/COM', the remainder spelled as the name spells it", () => {
    render(<Harness text="/COM" commands={THREE} />);
    expect(selectedName()).toBe(`/${COMPACT.name}`);

    expect(shownRemainder('/COM')).toBe('pact');
  });

  it("shows no ghost for '/compact', which already spells the selected name, and one for '/compac'", async () => {
    const user = userEvent.setup();
    render(<Harness text="/compact" commands={THREE} />);
    expect(options()).toHaveLength(1);
    expect(selectedName()).toBe(`/${COMPACT.name}`);

    expect(ghosts()).toHaveLength(0);

    // Positive control: the same lookup finds the ghost one character earlier.
    await user.keyboard('{Backspace}');
    expect(input().value).toBe('/compac');
    expect(shownRemainder('/compac')).toBe('t');
  });

  it("follows the selection: ArrowDown from '/clear' to '/compact' changes 'lear' to 'ompact', and ArrowUp changes it back", async () => {
    const user = userEvent.setup();
    render(<Harness text="/c" commands={THREE} />);
    expect(shownRemainder('/c')).toBe('lear');

    await user.keyboard('{ArrowDown}');
    expect(selectedName()).toBe(`/${COMPACT.name}`);
    expect(shownRemainder('/c')).toBe('ompact');

    await user.keyboard('{ArrowUp}');
    expect(selectedName()).toBe(`/${CLEAR.name}`);
    expect(shownRemainder('/c')).toBe('lear');
  });

  it('shows on Tab exactly what Tab writes: the draft, then the ghost, then a space', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness text="/c" commands={THREE} onChange={onChange} />);
    await user.keyboard('{ArrowDown}');
    const remainder = shownRemainder('/c');

    await user.keyboard('{Tab}');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(`/c${remainder} `);
  });
});

describe('Composer suggestions — no ghost for a row the name prefix did not match', () => {
  it("shows no ghost when the selected '/usage' matched '/st' only through its alias 'stats'", async () => {
    const user = userEvent.setup();
    render(<Harness text="/st" commands={[HELP, USAGE]} />);
    expect(options()).toHaveLength(1);
    expect(selectedIndex()).toBe(0);
    expect(selectedName()).toBe(`/${USAGE.name}`);

    expect(ghosts()).toHaveLength(0);

    // Positive control: with the draft back to '/', the same lookup finds a ghost.
    await user.keyboard('{Backspace}{Backspace}');
    expect(input().value).toBe('/');
    expect(shownRemainder('/')).toBe(HELP.name);
  });

  it("shows no ghost when the selected '/compact' matched '/cpt' only as a subsequence", async () => {
    const user = userEvent.setup();
    render(<Harness text="/cpt" commands={[COMPACT]} />);
    expect(options()).toHaveLength(1);
    expect(selectedIndex()).toBe(0);
    expect(selectedName()).toBe(`/${COMPACT.name}`);

    expect(ghosts()).toHaveLength(0);

    // Positive control: with the draft back to '/c', a prefix match, the same lookup finds a ghost.
    await user.keyboard('{Backspace}{Backspace}');
    expect(input().value).toBe('/c');
    expect(shownRemainder('/c')).toBe('ompact');
  });
});

describe('Composer suggestions — no ghost while the list is closed', () => {
  it('removes the ghost when Esc closes the list', async () => {
    const user = userEvent.setup();
    render(<Harness text="/c" commands={THREE} />);
    expect(shownRemainder('/c')).toBe('lear');

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(ghosts()).toHaveLength(0);
  });

  it('removes the ghost when the textarea blurs', async () => {
    const user = userEvent.setup();
    render(<Harness text="/c" commands={THREE} />);
    expect(shownRemainder('/c')).toBe('lear');

    await user.click(document.body);

    expect(document.activeElement).not.toBe(input());
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(ghosts()).toHaveLength(0);
  });

  it("shows no ghost once Tab accepts '/compact '", async () => {
    const user = userEvent.setup();
    render(<Harness text="/com" commands={THREE} />);
    expect(shownRemainder('/com')).toBe('pact');

    await user.keyboard('{Tab}');

    expect(input().value).toBe('/compact ');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(ghosts()).toHaveLength(0);
  });

  it("shows no ghost while the composer is disabled, and one for the same focused draft enabled before the rerender", () => {
    const view = (disabled: boolean): JSX.Element => (
      <Composer
        state={composerState({ text: '/c', disabled })}
        onChange={() => undefined}
        onSend={() => undefined}
        onInterrupt={() => undefined}
        onReconnect={() => undefined}
        onStart={() => undefined}
        commands={THREE}
      />
    );
    const { rerender } = render(view(false));
    expect(document.activeElement).toBe(input());
    expect(shownRemainder('/c')).toBe('lear');

    rerender(view(true));

    expect(document.activeElement).toBe(input());
    expect(input().value).toBe('/c');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(ghosts()).toHaveLength(0);
  });

  it("shows no ghost for '/zz', which matches nothing, after showing one for '/'", async () => {
    const user = userEvent.setup();
    render(<Harness text="/" commands={THREE} />);
    expect(shownRemainder('/')).toBe(HELP.name);

    await user.keyboard('zz');

    expect(input().value).toBe('/zz');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(ghosts()).toHaveLength(0);
  });
});

describe('Composer suggestions — the ghost stays out of the accessibility tree', () => {
  it('hides the ghost from assistive technology, makes nothing in it focusable, and leaves the textarea wiring as it was', () => {
    render(<Harness text="/c" commands={THREE} />);
    expect(shownRemainder('/c')).toBe('lear');
    const [ghost] = ghosts();
    if (ghost === undefined) throw new Error('no ghost-text layer is rendered');

    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    const focusable = 'a[href], button, input, select, textarea, [tabindex], [contenteditable]';
    expect(ghost.matches(focusable)).toBe(false);
    expect(ghost.querySelectorAll(focusable)).toHaveLength(0);

    const textbox = screen.getByRole('textbox', { name: 'Message this Pod' });
    expect(textbox).toBe(input());
    const listbox = screen.getByRole('listbox');
    const selected = options()[selectedIndex()];
    if (selected === undefined) throw new Error('no option is selected');
    expect(textbox.getAttribute('aria-autocomplete')).toBe('list');
    expect(textbox.getAttribute('aria-controls')).toBe(listbox.id);
    expect(textbox.getAttribute('aria-activedescendant')).toBe(selected.id);
  });
});
