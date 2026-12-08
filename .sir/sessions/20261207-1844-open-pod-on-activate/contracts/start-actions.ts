// frozen: 20261207-1844-open-pod-on-activate, Gate 2
/**
 * CONTRACT 2 - sending never opens a Pod; Start or Resume is the one path that
 * does. Declarations only.
 *
 * Source homes:
 *   - `WorkspaceActions.sendComposer` and `WorkspaceActions.openPod` keep
 *     their signatures in `src/renderer/src/contracts/renderer-state.ts` (T1);
 *     their docblocks there are rewritten to state the rules below in place,
 *     and their bodies in `src/renderer/src/state/store.ts` (T1) implement them.
 *   - `usePodStart` is exported by `src/renderer/src/pods/pod-lifecycle-actions.ts`
 *     (T3), beside `usePodStop` and `usePodReconnect`.
 *   - `App.tsx` (T4) is its consumer.
 *
 * Resolved inputs, read at base a1fdaa2:
 *   - `IpcErrorCode` already has 'NOT_RUNNING' (`src/shared/contracts/ipc.ts:77-86`),
 *     the code main throws for a Pod that is not open
 *     (`src/main/pod-manager/pod-manager.ts:1693`).
 *   - `openPod` has no production caller at base; `sendComposer` called
 *     `api.pods.open` directly (`store.ts:838-864`).
 *   - `applyPod` appends a Pod the list does not hold (`store.ts:1172-1179`),
 *     so an open resolving after `deletePod` would bring a deleted Pod's row
 *     back.
 *   - Main's `pods.open` attempts a resume of the stored session id and starts
 *     fresh when there is none (`pod-manager.ts:495`), coalesces concurrent
 *     opens (`:490-499`), on success writes and pushes status 'idle' and starts
 *     the slash-command read unawaited (`:742-749`), and on a start failure
 *     that is not a resume rejection marks the Pod beached, pushes that status
 *     and rethrows (`:732-739`).
 */

import type { Pod, PodId } from '../../../../src/shared/contracts/events';
import type { IpcError } from '../../../../src/shared/contracts/ipc';
import type { PodStartVerb } from './composer-closed';

/** The `ActionResult` shape of `renderer-state.ts`, restated for the signatures below. Not an operation. */
type ActionResult<T> = { ok: true; value: T } | { ok: false; error: IpcError };

/**
 * The local refusal `sendComposer` resolves for a closed Pod. A fresh object
 * per call is fine; within one call the object recorded in
 * `ComposerState.error` and the one resolved are the same object. Not an
 * operation: it is the value `sendComposer` resolves, consumed only through
 * that result, and the UI cannot reach a send on a closed Pod.
 */
type ClosedPodSendError = {
  code: 'NOT_RUNNING';
  message: 'Start or resume this Pod before sending a message.';
};

/** Unchanged from base (`store.ts:828-831`), restated because the order matters. Not an operation. */
type EmptyTextSendError = {
  code: 'INVALID_ARGUMENT';
  message: 'Type a message before sending.';
};

export interface WorkspaceActionsAmendment {
  /**
   * Sends `ComposerState.text` to the Pod and clears it on success. Checks, in
   * this order, each resolving at the first that holds:
   *   1. no bridge -> the existing `failClosed` result, unchanged;
   *   2. empty or whitespace-only text -> `EmptyTextSendError`, recorded in
   *      the Pod's `composerError`; no IPC (unchanged);
   *   3. the Pod's status in the Pod list is 'closed' as the call starts ->
   *      `ClosedPodSendError`: no IPC of any kind (no `pods.send`, no
   *      `pods.open`, no `pods.reconnect`); the error is recorded in the Pod's
   *      `composerError`; `composerText` is kept unchanged; `composerSending`
   *      is not set; resolves `{ ok: false, error }`;
   *   4. a send already in flight for the Pod -> resolves that send's promise
   *      (unchanged);
   *   5. otherwise `pods.send(podId, text)`, exactly as at base for an open
   *      Pod: `sending` true while in flight, text cleared on success, kept on
   *      failure, `error` the send's `IpcError`.
   *
   * No status issues `pods.open` or `pods.reconnect`. A Pod the Pod list does
   * not hold is not refused at step 3 and goes on to step 4 or 5, as at base.
   * Base's open-first branch and its tombstone re-read are removed
   * (`store.ts:838-864` at a1fdaa2).
   * The text is sent verbatim: this action does not know `/exit`.
   */
  sendComposer(podId: PodId): Promise<ActionResult<void>>;

  /**
   * Starts or resumes the CLI process: issues `pods.open(podId)` once per call.
   *   - failure -> resolves `{ ok: false, error }` with the bridge's `IpcError`
   *     object itself; nothing is applied to the Pod list.
   *   - success, and `deletePod` has not removed `podId` -> the resolved Pod is
   *     applied to the Pod list; resolves `{ ok: true, value }`.
   *   - success, and `deletePod` removed `podId` while the open was in flight
   *     (the tombstone is read after the open resolves) -> the resolved Pod is
   *     NOT applied, so the deleted Pod's row does not come back; resolves
   *     `{ ok: true, value }` unchanged.
   * It does not touch `composerError`, `composerText` or `composerSending`.
   */
  openPod(podId: PodId): Promise<ActionResult<Pod>>;
}

/**
 * The success notice `usePodStart` raises, worded for the verb the control
 * showed; `<title>` is the resolved Pod's `title`:
 *   verb 'start'  -> `Pod started: <title>`
 *   verb 'resume' -> `Pod resumed: <title>`
 */
export type PodStartNotice = `Pod started: ${string}` | `Pod resumed: ${string}`;

/** The notification key Start, Resume and Reconnect share. */
export type PodOpenKey = 'pod-open';

/**
 * Returns a function that starts or resumes `podId`, mirroring
 * `usePodReconnect`:
 *   - dismisses the `pod-open` notification as the call starts, before the
 *     action is called;
 *   - calls the `openPod` action once, never `reconnectPod`;
 *   - success: raises `{ kind: 'info', message: PodStartNotice, key: 'pod-open' }`
 *     with the prefix chosen by `verb`; resolves `true`;
 *   - failure: raises `{ kind: 'error', message: <IpcError.message verbatim>,
 *     key: 'pod-open' }`; resolves `false`.
 * Never rejects. Must be called below `WorkspaceProvider` and the notification
 * provider. On a failed start main also beaches the Pod and pushes that status,
 * so the composer turns to the beached note and Reconnect; the hook does
 * nothing for that.
 */
export declare function usePodStart(): (podId: PodId, verb: PodStartVerb) => Promise<boolean>;

/*
 * App wiring (T4). `App.tsx` calls `usePodStart()` once, beside
 * `usePodReconnect()`, and passes the composer an `onStart` that calls the
 * returned function with the active Pod's id and `composer.startVerb`, when
 * that is not null. `onStart` never calls `reconnectPod`, and never calls
 * `openPod` except through `usePodStart`. `onReconnect` and `onSend` are
 * unchanged in behaviour.
 *
 * Opening nothing on activation: the startup auto-select in `refreshPods`, the
 * post-Create `setActivePod`, and a tab click (`PodsChrome.handleSelect`) issue
 * no `pods.open`. `setActivePod` is unchanged.
 */
