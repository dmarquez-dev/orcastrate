import {
  useId,
  useState,
  type FormEvent,
  type JSX,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import type { Pod } from '@shared/contracts/events';
import { useDialogFocus } from '../shell/use-dialog-focus';
import { BackendForm } from './BackendForm';
import {
  backendFormRequest,
  backendFormStateFrom,
  missingRequiredFields,
  type BackendFormRequest,
  type BackendFormState,
} from './backend-form-state';
import dialogStyles from './NewPodDialog.module.css';
import styles from './PodSettingsDialog.module.css';

/**
 * EXACTLY this sentence, shown above the dialog's buttons. The overrides, the
 * model and the secrets all take effect at the Pod's next session start;
 * nothing is applied to a running session.
 */
export const POD_SETTINGS_NEXT_START_NOTE = 'Changes take effect the next time this Pod starts.';

/** The dialog's heading, which is also its accessible name. */
export function podSettingsHeading(title: string): string {
  return `Pod settings: ${title}`;
}

/** `data-testid` of the dialog element. Local, as the Pod tab's ids are. */
export const POD_SETTINGS_DIALOG_TEST_ID = 'pod-settings-dialog';

export interface PodSettingsDialogProps {
  /**
   * The Pod whose settings these are, as it was when its settings button was
   * pressed. The dialog is mounted only while open, once per Pod, so its form
   * is prefilled from this Pod when it mounts and never re-read from it.
   */
  pod: Pod;
  /** True while the `pods.update` call is in flight. Save and Cancel disable. */
  submitting: boolean;
  /** Main's message for a failed save, verbatim. The dialog stays open. */
  error: string | null;
  /** Where focus goes on close if the settings button that opened it is gone. */
  fallbackFocusRef: RefObject<HTMLElement | null>;
  /** Close without saving. Sends nothing. */
  onCancel(): void;
  /**
   * Save: the overrides, the model, and only the secrets that change, as the
   * form composes them against the Pod's stored secret names.
   */
  onSave(request: BackendFormRequest): void;
}

/**
 * The Pod settings dialog: the backend form, prefilled from the Pod, with a
 * note that changes apply at the next start.
 *
 * Presentational over its callbacks: `PodsChrome` opens and closes it, sends
 * the update and keeps the in-flight and failure state. The form's own state
 * lives here, the lowest point that reads it.
 *
 * The overlay is the New Pod dialog's scrim and its frame, so this dialog adds
 * no full-window rule of its own.
 */
export function PodSettingsDialog({
  pod,
  submitting,
  error,
  fallbackFocusRef,
  onCancel,
  onSave,
}: PodSettingsDialogProps): JSX.Element {
  const [form, setForm] = useState<BackendFormState>(() => backendFormStateFrom(pod));
  const headingId = useId();
  const noteId = useId();

  // Focus moves to the dialog element on open, so its name is heard first; it
  // is trapped inside while open and returned to the opener on close.
  const { dialogRef, onKeyDown } = useDialogFocus(fallbackFocusRef);

  const canSave = missingRequiredFields(form).length === 0 && !submitting;

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!canSave) return;
    onSave(backendFormRequest(form, pod.secretNames));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      // A save in flight is not abandoned from the keyboard, just as Cancel
      // is disabled while it runs.
      if (!submitting) onCancel();
      return;
    }
    onKeyDown(event);
  }

  return (
    <div className={dialogStyles.scrim}>
      <div
        aria-describedby={noteId}
        aria-labelledby={headingId}
        aria-modal="true"
        className={dialogStyles.dialog}
        data-testid={POD_SETTINGS_DIALOG_TEST_ID}
        onKeyDown={handleKeyDown}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <h2 className={dialogStyles.heading} id={headingId}>
          {podSettingsHeading(pod.title)}
        </h2>

        <form className={dialogStyles.form} noValidate onSubmit={handleSubmit}>
          <BackendForm
            disabled={submitting}
            idPrefix="pod-settings"
            onChange={setForm}
            storedSecretNames={pod.secretNames}
            value={form}
          />

          {error === null ? null : (
            <p className={dialogStyles.error} role="alert">
              {error}
            </p>
          )}

          <p className={styles.note} id={noteId}>
            {POD_SETTINGS_NEXT_START_NOTE}
          </p>

          <div className={dialogStyles.actions}>
            <button
              className={dialogStyles.button}
              disabled={submitting}
              onClick={onCancel}
              type="button"
            >
              Cancel
            </button>
            <button className={dialogStyles.button} disabled={!canSave} type="submit">
              {submitting ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
