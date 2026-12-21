import { useEffect, useRef, useState, type JSX } from 'react';

import type { Pod, PodId } from '@shared/contracts/events';
import type { ActionResult } from '../contracts/renderer-state';
import { useNotify } from '../notifications';
import { useAutoModeSupport, usePods, useWorkspaceActions } from '../state';
import type { NewPodDraft } from '../contracts/renderer-view';
import type { BackendFormRequest } from './backend-form-state';
import { DeletePodDialog } from './DeletePodDialog';
import { NewPodDialog } from './NewPodDialog';
import { PodBarPanel } from './PodBarPanel';
import { PodSettingsDialog } from './PodSettingsDialog';
import styles from './PodsChrome.module.css';

/**
 * Local, like the Pod tab's control ids: it crosses no task boundary. The tests
 * use it to name where focus lands when a dialog's opener is gone.
 */
export const PODS_CHROME_TEST_ID = 'pods-chrome';

export interface PodsChromeProps {
  /** Owned by `App`, because the first-run empty state opens it too. */
  dialogOpen: boolean;
  onRequestNewPod(): void;
  onDismissNewPod(): void;
}

/**
 * Connects the Pod bar and the three dialogs to the state layer.
 *
 * This is the only file that touches `renderer-state`'s hooks on the Pod
 * side; `PodBar`, `PodTab`, `NewPodDialog`, `DeletePodDialog` and
 * `PodSettingsDialog` below it are presentational and take data and callbacks. Nothing here reaches the preload
 * bridge — the state layer is its only caller (spec, definition-of-done 16).
 *
 * OUTCOMES GO TO THE NOTIFICATION REGION. The list, create, delete and reorder
 * outcomes are raised here through `useNotify()`. The region owns
 * those messages; nothing here keeps a copy, and the header renders no alert
 * element of its own. Create, delete and settings FAILURES are the exception:
 * they stay inline in their dialogs, where the user acted.
 *
 * Stopping and reconnecting a Pod are not the bar's: no tab control does
 * either. Their outcomes are raised by `usePodStop` and `usePodReconnect`
 * (`pod-lifecycle-actions.ts`), whichever control calls them.
 */
export function PodsChrome({
  dialogOpen,
  onRequestNewPod,
  onDismissNewPod,
}: PodsChromeProps): JSX.Element {
  const pods = usePods();
  const actions = useWorkspaceActions();
  const autoModeSupported = useAutoModeSupport();
  const notifier = useNotify();
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  /*
   * E1: the Pod list failed. Raised while `pods.phase` is `'error'`, dismissed
   * as soon as it leaves it. Keyed, so StrictMode's double effect run and any
   * re-run with the same inputs still leave exactly one item.
   */
  const listError = pods.phase === 'error' ? pods.error : null;
  useEffect(() => {
    if (listError !== null) {
      notifier.notify({ kind: 'error', message: listError.message, key: 'pods-load' });
    } else {
      notifier.dismiss('pods-load');
    }
  }, [notifier, listError]);

  /*
   * Only the LATEST reorder reports. `PodBarPanel` ignores a superseded
   * reorder's result for its optimistic order; this does the same for the
   * notification, so a slow earlier call cannot replace a later outcome.
   */
  const reorderGeneration = useRef(0);

  // The focus destination of last resort for both dialogs, the same role
  // `BeachcomberPanel`'s `panelRef` plays for its preview. Each dialog can
  // remove the control that opened it — a delete takes the tab, a create
  // unmounts the empty workspace — and focus must land somewhere visible.
  const chromeRef = useRef<HTMLDivElement>(null);

  /*
   * The delete confirmation's state. `pendingDelete` holds the POD ITSELF, not
   * its id: on a `session: 'failed'` result the row is already gone from
   * `pods.value` — the state layer drops it whenever `podDeleted` is true —
   * and the dialog still has to name the Pod it just destroyed.
   */
  const [pendingDelete, setPendingDelete] = useState<Pod | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletedAnyway, setDeletedAnyway] = useState(false);

  /*
   * The settings dialog's state. Like `pendingDelete`, `settingsPod` holds the
   * POD ITSELF as it was when its settings button was pressed: the form is
   * prefilled from it, its stored secret names decide what Save clears, and
   * the saved notice names it.
   */
  const [settingsPod, setSettingsPod] = useState<Pod | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  function handleSelect(podId: PodId): void {
    actions.setActivePod(podId);
  }

  /**
   * Handed to `PodBarPanel`, which keeps the optimistic order and drops it when
   * this settles. The outcome is reported here (S7, E5), not in the panel.
   */
  function handleReorder(orderedPodIds: PodId[]): Promise<ActionResult<void>> {
    const ticket = ++reorderGeneration.current;
    notifier.dismiss('pod-reorder');
    const reordered = actions.reorderPods(orderedPodIds);
    void reordered.then((result) => {
      if (ticket !== reorderGeneration.current) return;
      if (!result.ok) {
        notifier.notify({ kind: 'error', message: result.error.message, key: 'pod-reorder' });
        return;
      }
      notifier.notify({ kind: 'success', message: 'Pod order saved', key: 'pod-reorder' });
    });
    return reordered;
  }

  /** Opens the confirmation. Nothing is deleted until it is confirmed. */
  function handleRequestDelete(podId: PodId): void {
    const tab = pods.value.find((candidate) => candidate.pod.id === podId);
    if (tab === undefined) return;
    setDeleteError(null);
    setDeletedAnyway(false);
    setPendingDelete(tab.pod);
  }

  function handleCancelDelete(): void {
    setDeleteError(null);
    setDeletedAnyway(false);
    setPendingDelete(null);
  }

  /**
   * `deletePod`'s only component caller.
   *
   * THREE OUTCOMES, and the middle one is the one that gets swallowed if it is
   * not handled explicitly:
   *   - the call failed: the Pod is still there, the dialog stays open with
   *     main's message, and Delete is still offered.
   *   - the Pod was deleted and its session file could not be binned: the
   *     dialog STAYS OPEN, says the Pod itself was deleted, and shows the
   *     platform's message verbatim. The row is already gone from the bar.
   *   - everything succeeded: the dialog closes.
   */
  function handleConfirmDelete(deleteSession: boolean): void {
    const pod = pendingDelete;
    if (pod === null) return;
    setDeleting(true);
    setDeleteError(null);
    void actions.deletePod({ podId: pod.id, deleteSession }).then((result) => {
      setDeleting(false);
      if (!result.ok) {
        setDeleteError(result.error.message);
        return;
      }
      const { session, sessionError } = result.value;
      if (session === 'failed') {
        setDeletedAnyway(true);
        setDeleteError(sessionError ?? '');
        return;
      }
      setPendingDelete(null);
      notifier.notify({ kind: 'success', message: `Pod deleted: ${pod.title}`, key: 'pod-delete' });
    });
  }

  /** Opens a Pod's settings. Nothing is sent until the dialog's Save. */
  function handleRequestSettings(podId: PodId): void {
    const tab = pods.value.find((candidate) => candidate.pod.id === podId);
    if (tab === undefined) return;
    setSettingsError(null);
    setSettingsPod(tab.pod);
  }

  function handleCancelSettings(): void {
    setSettingsError(null);
    setSettingsPod(null);
  }

  /**
   * The settings dialog's Save. The overrides and the model are always sent;
   * the secrets only when at least one changes, so a save that touches no
   * secret sends no `secrets` key at all.
   *
   * On failure the dialog stays open with the user's input and main's message
   * verbatim; on success it closes and the outcome goes to the notification
   * region. Every change applies at the Pod's next start.
   */
  function handleSaveSettings(request: BackendFormRequest): void {
    const pod = settingsPod;
    if (pod === null) return;
    setSavingSettings(true);
    setSettingsError(null);
    const secretsChange = Object.keys(request.secrets).length > 0;
    void actions
      .updatePod({
        podId: pod.id,
        envOverrides: request.envOverrides,
        model: request.model,
        ...(secretsChange ? { secrets: request.secrets } : {}),
      })
      .then((result) => {
        setSavingSettings(false);
        if (!result.ok) {
          setSettingsError(result.error.message);
          return;
        }
        setSettingsPod(null);
        notifier.notify({
          kind: 'success',
          message: `Pod settings saved: ${pod.title}`,
          key: 'pod-settings',
        });
      });
  }

  function handleNewPod(): void {
    setCreateError(null);
    onRequestNewPod();
  }

  function handleCancel(): void {
    setCreateError(null);
    onDismissNewPod();
  }

  /**
   * CREATE MAKES A ROW AND STOPS. There is no `pods.open` here and no "Create
   * and open" option: the new Pod is selected, and its composer's Start
   * control is what starts it.
   *
   * The error path is therefore create-failure ALONE. It used to fold in an
   * open failure too, which reported a spawn error as a failed create for a Pod
   * that had in fact been created.
   *
   * The model and the secrets are sent only when there is one, so a create
   * with neither sends exactly the request it always has.
   */
  function handleCreate(draft: NewPodDraft): void {
    setCreateError(null);
    setSubmitting(true);
    const hasSecret = Object.keys(draft.secrets).length > 0;
    // Actions resolve and never reject (frozen `renderer-state.ts`), so this
    // deliberately has no `catch`.
    void actions
      .createPod({
        title: draft.title,
        cwd: draft.cwd,
        permissionMode: draft.permissionMode,
        envOverrides: draft.envOverrides,
        ...(draft.model !== null ? { model: draft.model } : {}),
        ...(hasSecret ? { secrets: draft.secrets } : {}),
      })
      .then((result) => {
        setSubmitting(false);
        if (!result.ok) {
          // The dialog stays open and keeps the user's input; the message is
          // whatever main wrote, verbatim (spec 7).
          setCreateError(result.error.message);
          return;
        }
        actions.setActivePod(result.value.id);
        onDismissNewPod();
        notifier.notify({
          kind: 'success',
          message: `Pod created: ${result.value.title}`,
          key: 'pod-create',
        });
      });
  }

  return (
    <div
      className={styles.chrome}
      data-testid={PODS_CHROME_TEST_ID}
      ref={chromeRef}
      tabIndex={-1}
    >
      <PodBarPanel
        onDelete={handleRequestDelete}
        onNewPod={handleNewPod}
        onSelect={handleSelect}
        onSettings={handleRequestSettings}
        reorderPods={handleReorder}
        tabs={pods.value}
      />

      {pods.phase === 'loading' ? (
        <p className={styles.listStatus} role="status">
          Loading Pods…
        </p>
      ) : null}

      <NewPodDialog
        autoModeSupported={autoModeSupported}
        browse={actions.pickDirectory}
        error={createError}
        fallbackFocusRef={chromeRef}
        onCancel={handleCancel}
        onCreate={handleCreate}
        open={dialogOpen}
        submitting={submitting}
      />

      <DeletePodDialog
        error={deleteError}
        fallbackFocusRef={chromeRef}
        onCancel={handleCancelDelete}
        onConfirm={handleConfirmDelete}
        pod={pendingDelete}
        podDeleted={deletedAnyway}
        submitting={deleting}
      />

      {/* Mounted only while open, and keyed by the Pod, so each opening
          prefills a fresh form from the Pod it is for. */}
      {settingsPod === null ? null : (
        <PodSettingsDialog
          error={settingsError}
          fallbackFocusRef={chromeRef}
          key={settingsPod.id}
          onCancel={handleCancelSettings}
          onSave={handleSaveSettings}
          pod={settingsPod}
          submitting={savingSettings}
        />
      )}
    </div>
  );
}
