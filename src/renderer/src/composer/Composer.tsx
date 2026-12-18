/**
 * The Pod composer (spec 5.2, 5.3, 5.4).
 *
 * THE COMPOSER IS BOUND TO THE POD, NOT THE LANE. There is exactly one of
 * these per Pod; selecting a Calf lane does not change its text and does not
 * disable it, because the message is addressed to the Pod's Matriarch either
 * way. This component holds no draft of its own — `state.text` is the draft,
 * and every keystroke goes out through `onChange`. That is what makes the
 * "select another lane, come back, the text is still there" guarantee free.
 *
 * It is a pure function of `ComposerProps`. It never touches
 * `window.orcastrate` and never imports from `../state`.
 *
 * THE BOTTOM ROW holds exactly one button, in the slot Send occupies:
 * Reconnect for a beached Pod, Start or Resume for a closed Pod, and Send for
 * every other state. While a Pod is beached or closed no Send is rendered.
 * The key hint before that button shows only where Enter can send: while the
 * Pod is closed or beached the row holds the button alone, because there Enter
 * sends nothing.
 *
 * THE PLACEHOLDER follows three cases, checked in this order:
 *   - while the Pod is closed or beached it is the short `Message this Pod.`;
 *   - otherwise, while `state.disabled` is false and `commands` is non-empty,
 *     it is `Message this Pod. Type / for commands. Enter sends, Shift+Enter
 *     adds a line.`. Those are the states in which typing `/` opens the
 *     slash-command list, because `/` alone matches every command;
 *   - in every other state (disabled awaiting a permission decision, disabled
 *     with no attributed reason, or no commands) it is `Message this Pod.
 *     Enter sends, Shift+Enter adds a line.`.
 *
 * A POINTER PRESS ON A CLOSED OR BEACHED POD'S TEXTAREA does not focus it, and
 * leaves no other element focused: in exactly those states the textarea
 * prevents the default of its own mousedown, so a click shows no focus ring on
 * a field that takes no input, and then blurs whatever other element had
 * focus. Preventing the default also cancels the blur a click would cause, so
 * without that second step focus would stay on the last control, such as the
 * Start, Resume or Reconnect button, and a following Enter or Space would
 * activate it. A textarea that already has focus keeps it, since Enter is
 * refused there. Tab still focuses the textarea, and the Start or Resume
 * button still moves focus to it. A Pod awaiting a permission decision is
 * neither, so a click there still focuses the textarea, which is what lets Esc
 * interrupt.
 *
 * A BEACHED POD'S COMPOSER stays disabled with its note, and offers a
 * Reconnect button in Send's slot that calls `onReconnect`. No other state
 * renders that button.
 *
 * A CLOSED POD'S COMPOSER stays disabled with its note and keeps its draft
 * visible, and offers a Start or Resume button in Send's slot. Its label is
 * `state.startVerb`, and it renders exactly while that is non-null, which is
 * exactly while the Pod is closed. Activating it moves focus to the textarea
 * and then calls `onStart`; it never sends. A closed Pod is started or resumed
 * by that button alone, never by a message.
 *
 * SLASH-COMMAND SUGGESTIONS. A draft that is a leading `/` with no whitespace
 * after it opens a list of at most five of `commands`: first those whose name
 * or an alias starts with the text after `/`, then those whose name or an
 * alias holds every character of that text in order, gaps allowed (`/cpt`
 * finds `compact`), each group in the order of `commands`, ignoring case
 * (`matchSlashCommands` holds that rule).
 * The list never opens while the composer is disabled, and is shown only while
 * the textarea has focus: a blur closes it, a focus reopens it if the draft
 * still matches. While it is open the
 * keys change meaning: ArrowDown and ArrowUp move the selection and wrap;
 * Tab and Enter write `'/' + name + ' '` through `onChange` and neither send
 * nor interrupt; Esc closes the list and neither interrupts nor edits. While
 * it is closed every key does exactly what it does without it.
 * While the list is open, GHOST TEXT shows the rest of the SELECTED row's
 * name, muted, right after the draft in the textarea, and only where that
 * name starts with the text after `/`, ignoring case: a row that matched only
 * through an alias or only as a subsequence gets no ghost, and neither does a
 * draft that already spells the whole name, because Tab and Enter write the
 * canonical name and the ghost shows nothing they would not write. It is
 * visual only: it is hidden from assistive technology, takes no pointer
 * events, and no key accepts it. The only state
 * the composer keeps for this is interaction state: which row is selected,
 * which draft Esc dismissed the list for, and whether the textarea has
 * focus. The rows themselves, and the ghost, are derived
 * on every render, never stored.
 */

import { useEffect, useId, useRef, useState, type JSX, type KeyboardEvent } from 'react';

import type { IpcError, SlashCommandInfo } from '@shared/contracts/ipc';
import type { ComposerState, PodStartVerb } from '../contracts/renderer-state';
import type { ComposerProps } from '../contracts/renderer-view';
import { TEST_IDS } from '../contracts/renderer-view';

import styles from './Composer.module.css';
import { matchSlashCommands } from './slash-suggestions';
import { SlashCommandList, slashOptionId } from './SlashCommandList';

/**
 * Why the composer is not accepting input. Every branch of the frozen
 * `ComposerState['disabledReason']` union has copy here; the `null` case is
 * covered by `DISABLED_FALLBACK`, which is reachable when `disabled` is true
 * and the state layer has not attributed it.
 */
const DISABLED_COPY: Record<NonNullable<ComposerState['disabledReason']>, string> = {
  beached: 'This Pod is beached. Reconnect it before sending a message.',
  closed: 'This Pod is stopped. Start or resume it before sending a message.',
  'awaiting-permission': 'Waiting on your permission decision below.',
};

const DISABLED_FALLBACK = 'This Pod is not accepting messages right now.';

/**
 * The `data-testid` of the Reconnect control. The composer renders that
 * control while `state.disabledReason === 'beached'`, and for no other state,
 * in Send's slot at the end of the bottom row, with no Send rendered.
 */
export const COMPOSER_RECONNECT_TEST_ID = 'composer-reconnect';

/**
 * The `data-testid` of the Start or Resume control. The composer renders that
 * control while `state.startVerb !== null`, which is exactly while
 * `state.disabledReason === 'closed'`, and for no other state, in Send's slot
 * at the end of the bottom row, with no Send rendered.
 */
export const COMPOSER_START_TEST_ID = 'composer-start';

/** The Start or Resume control's text, which is also its accessible name. */
const START_LABEL: Record<PodStartVerb, string> = {
  start: 'Start',
  resume: 'Resume',
};

export function disabledMessage(state: ComposerState): string | null {
  if (!state.disabled) return null;
  if (state.disabledReason === null) return DISABLED_FALLBACK;
  return DISABLED_COPY[state.disabledReason];
}

/**
 * The selection the user last made, and the rows it was made over. It counts
 * only while those are still the rows shown: a different set of rows, by
 * identity and order, puts the selection back on row 0.
 */
interface SuggestionSelection {
  rows: readonly SlashCommandInfo[];
  index: number;
}

function sameRows(a: readonly SlashCommandInfo[], b: readonly SlashCommandInfo[]): boolean {
  return a.length === b.length && a.every((row, index) => row === b[index]);
}

/**
 * The `data-testid` of the ghost-text layer, which the composer renders while
 * `ghostRemainder` gives a non-empty remainder, and of the element inside it
 * that holds that remainder.
 */
export const COMPOSER_GHOST_TEST_ID = 'composer-ghost';
export const COMPOSER_GHOST_REMAINDER_TEST_ID = 'composer-ghost-remainder';

/**
 * The ghost text for `draft` with `row` selected: the characters of
 * `row.name` after the text typed after `/`, spelled as the name spells them,
 * or `''` for no ghost. There is none without a selected row, and none unless
 * the lowercased name starts with the lowercased typed text, so a row shown
 * only for an alias or a subsequence match gets none. Callers pass a row only
 * while the list is open, which is only for a draft that is `/` and no
 * whitespace.
 */
function ghostRemainder(draft: string, row: SlashCommandInfo | undefined): string {
  if (row === undefined) return '';
  const typed = draft.slice(1);
  if (!row.name.toLowerCase().startsWith(typed.toLowerCase())) return '';
  return row.name.slice(typed.length);
}

export function Composer({
  state,
  onChange,
  onSend,
  onInterrupt,
  onReconnect,
  onStart,
  commands,
}: ComposerProps): JSX.Element {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const labelId = useId();
  const noteId = useId();
  const errorId = useId();
  const listboxId = `${labelId}-commands`;

  /**
   * The draft Esc dismissed the list for, or `null`. The list stays closed
   * only while the draft is still that exact text. The first render that sees
   * any other draft clears it, whichever way the draft changed — a keystroke
   * here or a parent rewriting `state.text` — so coming back to the dismissed
   * text later, by any route, shows the list again.
   */
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [selection, setSelection] = useState<SuggestionSelection | null>(null);

  /**
   * Whether the textarea has focus, tracked from its own focus and blur
   * events. The list is shown only while it does: blurring closes it, and
   * focusing again reopens it if the draft still matches. A press on a row
   * does not blur, because the row accepts on mousedown and prevents the
   * default focus change. The external-text focus effect below focuses the
   * textarea, and that counts like any other focus.
   */
  const [focused, setFocused] = useState(false);

  if (dismissedFor !== null && dismissedFor !== state.text) setDismissedFor(null);


  const matches = state.disabled ? [] : matchSlashCommands(state.text, commands);
  const listOpen = focused && matches.length > 0 && dismissedFor !== state.text;
  const rows = listOpen ? matches : [];
  const selectedIndex = selection !== null && sameRows(selection.rows, rows) ? selection.index : 0;
  // `rows` is empty while the list is closed, so a closed list has no ghost.
  const ghost = ghostRemainder(state.text, rows[selectedIndex]);

  // A closed list forgets its selection, so the next time it opens it opens
  // on row 0 even if it shows the same rows as before.
  if (!listOpen && selection !== null) setSelection(null);

  /**
   * The last value this composer itself produced. Two things read it, and
   * neither works without it:
   *   - the focus effect, so typing does not re-focus on every keystroke;
   *   - nothing else. The draft still lives entirely in `state.text`.
   */
  const lastLocalEdit = useRef<string | null>(null);

  /**
   * Criterion: the send error clears on the next edit. The state layer clears
   * `ComposerState.error` in `setComposerText`, but the composer does not
   * depend on that having happened yet — it suppresses the error object it was
   * showing when the edit occurred. A NEW error object (a second failed send)
   * is a different identity and shows immediately, so this cannot latch.
   */
  const [suppressedError, setSuppressedError] = useState<IpcError | null>(null);
  const error = state.error !== null && state.error !== suppressedError ? state.error : null;

  const note = disabledMessage(state);
  const blocked = state.sending || state.disabled;

  /**
   * Focus on external text. When `ComposerState.text` arrives non-empty and is
   * not the value this textarea last wrote through `handleChange` — a draft
   * handed in from outside, or the Pod's own draft coming back when the Pod is
   * switched to — the composer takes focus with the caret at the end, so the
   * user can edit and send. A `/` draft handed in this way focuses the
   * textarea, and that focus is what lets the slash-command list open. The
   * composer does not inspect what the text says: any external value is
   * treated the same.
   */
  useEffect(() => {
    if (state.text.length === 0) return;
    if (lastLocalEdit.current === state.text) return;
    const input = inputRef.current;
    if (input === null) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [state.podId, state.text]);

  function handleChange(next: string): void {
    lastLocalEdit.current = next;
    setSuppressedError(state.error);
    onChange(next);
  }

  /**
   * Accepts row `index`: writes `'/' + name + ' '`, the canonical name even
   * when only an alias matched. The trailing space is what closes the list,
   * because a draft with whitespace after the `/` matches nothing.
   */
  function acceptRow(index: number): void {
    const row = rows[index];
    if (row === undefined) throw new Error(`no suggestion row at index ${index}`);
    handleChange(`/${row.name} `);
  }

  /**
   * The keys the open list takes over. Returns true when it handled the key,
   * so the base handling below does not also run. Esc closes the list with or
   * without modifiers. Shift+Tab and Shift+Enter, and any other modified or
   * composing key, are left to the base handling.
   */
  function handleListKey(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!listOpen) return false;
    if (event.key === 'Escape') {
      // Closes the list only. It does not interrupt and does not edit. The
      // list stays closed while the draft is this exact text; a draft that
      // differs clears the dismissal, and so does nothing else. Esc with the
      // list closed falls through to the interrupt below.
      event.preventDefault();
      setDismissedFor(state.text);
      setSelection(null);
      return true;
    }
    const plain =
      !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !event.nativeEvent.isComposing;
    if (!plain) return false;

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setSelection({ rows, index: (selectedIndex + step + rows.length) % rows.length });
        return true;
      }
      case 'Tab':
      case 'Enter':
        event.preventDefault();
        acceptRow(selectedIndex);
        return true;
      default:
        return false;
    }
  }

  function handleSend(): void {
    if (blocked) return;
    onSend();
    // Focus stays where the user was working, rather than being stranded on a
    // button that is about to disable itself.
    inputRef.current?.focus();
  }

  /**
   * Starts or resumes a closed Pod. Focus goes to the textarea first, so it
   * lands where the user will type once the Pod is open, rather than staying
   * on a button that disappears when it does.
   */
  function handleStart(): void {
    inputRef.current?.focus();
    onStart();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (handleListKey(event)) return;

    if (event.key === 'Escape') {
      // Interrupts the active Pod's turn. It deliberately does NOT clear the
      // draft — the user's typing survives an interrupt (spec 5.4).
      event.preventDefault();
      onInterrupt();
      return;
    }

    if (event.key !== 'Enter') return;
    // Shift+Enter inserts a newline: let the textarea do it. So do the other
    // modifiers, and so does an in-flight IME composition, where Enter commits
    // the candidate rather than sending.
    if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    handleSend();
  }

  const describedBy = [note !== null ? noteId : null, error !== null ? errorId : null]
    .filter((id): id is string => id !== null)
    .join(' ');

  /*
   * The one button at the end of the bottom row. A beached Pod gets Reconnect
   * and a closed Pod gets Start or Resume, each in Send's place and looking
   * like Send, and neither renders Send at all: a message cannot go to a Pod in
   * either state, so the row offers the way back instead. Every other state
   * gets Send, after the key hint. The hint shows only where Enter can send,
   * so a closed or beached Pod renders none: its row holds the way back alone.
   * The placeholder follows three cases: the short one while the Pod is closed
   * or beached; otherwise the one that also names `/` while the composer is not
   * disabled and has commands, which is when typing `/` opens the list; and in
   * every other state the long one without the `/` clause. Each button
   * is a plain button, reached by Tab from the textarea (read-only or not) and
   * operated by Enter or Space. The way back sits outside the note rather than
   * inside it, so the note the textarea is described by stays the note alone.
   */
  const closedOrBeached = state.disabledReason === 'beached' || state.startVerb !== null;
  let placeholder: string;
  if (closedOrBeached) {
    placeholder = 'Message this Pod.';
  } else if (!state.disabled && commands.length > 0) {
    placeholder = 'Message this Pod. Type / for commands. Enter sends, Shift+Enter adds a line.';
  } else {
    placeholder = 'Message this Pod. Enter sends, Shift+Enter adds a line.';
  }
  let action: JSX.Element;
  if (state.disabledReason === 'beached') {
    action = (
      <button
        type="button"
        className={styles.send}
        data-testid={COMPOSER_RECONNECT_TEST_ID}
        onClick={onReconnect}
      >
        Reconnect
      </button>
    );
  } else if (state.startVerb !== null) {
    action = (
      <button type="button" className={styles.send} data-testid={COMPOSER_START_TEST_ID} onClick={handleStart}>
        {START_LABEL[state.startVerb]}
      </button>
    );
  } else {
    action = (
      <button
        type="button"
        className={styles.send}
        data-testid={TEST_IDS.composerSend}
        onClick={handleSend}
        disabled={blocked}
        aria-busy={state.sending}
      >
        {state.sending ? 'Sending…' : 'Send'}
      </button>
    );
  }

  return (
    <section className={styles.composer} data-testid={TEST_IDS.composer} aria-label="Message composer">
      <label className={styles.srOnly} id={labelId} htmlFor={`${labelId}-input`}>
        Message this Pod
      </label>
      {listOpen && (
        <SlashCommandList rows={rows} selectedIndex={selectedIndex} listboxId={listboxId} onPick={acceptRow} />
      )}
      {/*
       * The ghost layer copies the textarea's box and sits over it: the draft
       * in it is transparent and lands on the textarea's own text, so only the
       * muted remainder shows, right after what was typed.
       */}
      <div className={styles.inputBox}>
        <textarea
          id={`${labelId}-input`}
          ref={inputRef}
          className={styles.input}
          data-testid={TEST_IDS.composerInput}
          value={state.text}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          /*
           * While the Pod is closed or beached a pointer press does not focus
           * the textarea, so a click draws no focus ring on a field that takes
           * no input. Preventing the default also cancels the blur the click
           * would cause, so the press then blurs whatever other element had
           * focus: otherwise focus stays on the last control and a following
           * Enter or Space activates it. A textarea that already has focus
           * keeps it, since Enter is refused there. Tab and the Start or
           * Resume button still focus the textarea.
           */
          onMouseDown={
            closedOrBeached
              ? (event) => {
                  event.preventDefault();
                  const active = document.activeElement;
                  if (active instanceof HTMLElement && active !== event.currentTarget) active.blur();
                }
              : undefined
          }
          /*
           * `readOnly` rather than `disabled`: a disabled textarea leaves the
           * keyboard with nowhere to land, and Esc-to-interrupt needs the
           * composer focusable even while the Pod is waiting on a permission
           * decision. Input is refused, not swallowed — the note below says why.
           */
          readOnly={state.disabled}
          aria-readonly={state.disabled}
          aria-describedby={describedBy.length > 0 ? describedBy : undefined}
          aria-autocomplete={listOpen ? 'list' : undefined}
          aria-controls={listOpen ? listboxId : undefined}
          aria-activedescendant={listOpen ? slashOptionId(listboxId, selectedIndex) : undefined}
          placeholder={placeholder}
          spellCheck
        />
        {ghost !== '' && (
          <div className={styles.ghost} data-testid={COMPOSER_GHOST_TEST_ID} aria-hidden="true">
            {state.text}
            <span className={styles.ghostRemainder} data-testid={COMPOSER_GHOST_REMAINDER_TEST_ID}>
              {ghost}
            </span>
          </div>
        )}
      </div>

      {note !== null && (
        <p className={styles.disabledNote} id={noteId} data-testid="composer-disabled-note">
          <span className={styles.marker} aria-hidden="true">
            {'[!]'}
          </span>
          {note}
        </p>
      )}

      {error !== null && (
        <p className={styles.error} id={errorId} role="alert" data-testid="composer-error">
          <span className={styles.marker} aria-hidden="true">
            {'[x]'}
          </span>
          {error.message}
        </p>
      )}

      <div className={styles.row}>
        {!closedOrBeached && <span className={styles.hint}>Enter sends · Shift+Enter newline · Esc interrupts</span>}
        {action}
      </div>
    </section>
  );
}
