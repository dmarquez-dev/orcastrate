import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';

import type { LaneId } from '@shared/contracts/events';

import { CALF_CONTROL_TEST_IDS, TEST_IDS } from '../contracts/renderer-view';
import styles from './LaneRail.module.css';

export interface CalfControlsProps {
  laneId: LaneId;
  /** The row's `agentType`; the input's accessible name is `Message for <agentType>`. */
  agentType: string;
  onStop(laneId: LaneId): void;
  onSteerSend(laneId: LaneId, text: string): Promise<boolean>;
}

/** Which control takes focus after the next commit, if any. */
type FocusTarget = 'input' | 'toggle';

/**
 * Stop and Steer for one running Calf, and the inline Steer form.
 *
 * WHY A COMPONENT OF ITS OWN. The form's draft and its open state are client
 * interaction state, and they live at the lowest point that serves every
 * reader: here. `LaneRow.tsx` holds no state at all (its source test bars the
 * state and effect hooks from that file, because the row must hold no clock),
 * so the row renders this component only when its lane qualifies, and a row
 * that stops qualifying unmounts it, open form and all.
 *
 * Rendered as SIBLINGS inside the row's `<li>`, after the select button: Stop,
 * then Steer, then (while open) the form.
 *
 * THE RULES.
 *   - Stop: each activation calls `onStop(laneId)` once. No confirmation.
 *   - Steer toggles the form. It carries `aria-expanded`, and `aria-controls`
 *     naming the form while the form is open. It never writes the Pod composer.
 *   - Opening shows an empty draft and moves focus into the input.
 *   - Send is disabled while the draft is empty or whitespace-only, and while
 *     a submitted steer is pending. Enter in the input submits exactly as Send
 *     does, and does nothing while Send is disabled.
 *   - Submitting calls `onSteerSend(laneId, draft)` once with the draft
 *     VERBATIM. `true` closes the form, clears the draft and focuses Steer;
 *     `false` keeps the form open with the draft unchanged and focuses the
 *     input.
 *   - Cancel, or Escape in the input, closes the form, clears the draft,
 *     focuses Steer and calls nothing.
 */
export function CalfControls({ laneId, agentType, onStop, onSteerSend }: CalfControlsProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);

  const formId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  // Focus moves AFTER the commit that renders (or removes) its target, so the
  // request is parked here and applied by the effect below.
  const focusNext = useRef<FocusTarget | null>(null);

  useEffect(() => {
    const target = focusNext.current;
    if (target === null) return;
    focusNext.current = null;
    if (target === 'input') inputRef.current?.focus();
    else toggleRef.current?.focus();
  });

  const canSend = draft.trim() !== '' && !pending;

  function close(): void {
    setOpen(false);
    setDraft('');
    focusNext.current = 'toggle';
  }

  function toggle(): void {
    if (open) {
      close();
      return;
    }
    setDraft('');
    setOpen(true);
    focusNext.current = 'input';
  }

  async function submit(): Promise<void> {
    if (!canSend) return;
    setPending(true);
    const sent = await onSteerSend(laneId, draft);
    setPending(false);
    if (sent) {
      close();
    } else {
      focusNext.current = 'input';
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'Escape') {
      // One layer at a time: the key closes this form and goes no further.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'Enter') {
      // Handled here rather than left to implicit submission, so Enter does
      // exactly what Send does and nothing while Send is disabled.
      event.preventDefault();
      void submit();
    }
  }

  return (
    <>
      <button
        type="button"
        className={`${styles.rowAction} ${styles.stopAction}`}
        data-testid={CALF_CONTROL_TEST_IDS.stop}
        onClick={() => onStop(laneId)}
      >
        Stop
      </button>

      <button
        ref={toggleRef}
        type="button"
        className={styles.rowAction}
        data-testid={TEST_IDS.laneRowSteer}
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        onClick={toggle}
      >
        Steer
      </button>

      {open ? (
        <form
          id={formId}
          className={styles.steerForm}
          data-testid={CALF_CONTROL_TEST_IDS.steerForm}
          onSubmit={handleSubmit}
        >
          <label className={styles.srOnly} htmlFor={inputId}>
            {`Message for ${agentType}`}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            className={styles.steerInput}
            data-testid={CALF_CONTROL_TEST_IDS.steerInput}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            type="submit"
            className={styles.rowAction}
            data-testid={CALF_CONTROL_TEST_IDS.steerSend}
            disabled={!canSend}
          >
            Send
          </button>
          <button
            type="button"
            className={styles.rowAction}
            data-testid={CALF_CONTROL_TEST_IDS.steerCancel}
            onClick={close}
          >
            Cancel
          </button>
        </form>
      ) : null}
    </>
  );
}
