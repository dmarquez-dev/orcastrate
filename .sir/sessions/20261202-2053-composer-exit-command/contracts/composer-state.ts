/**
 * CONTRACT C3 - ComposerState.disabledReason and sendComposer on a closed Pod
 * Defined by T3 (frontend, state layer). Consumed by T5 (Composer, App).
 *
 * Source home: `src/renderer/src/contracts/renderer-state.ts` (T3 owns it):
 * `ComposerState` and `WorkspaceActions.sendComposer`. Consumers import from
 * there.
 */

import type { IpcError } from '../../../../src/shared/contracts/ipc';
import type { PodId } from '../../../../src/shared/contracts/events';
import type { ActionResult } from '../../../../src/renderer/src/contracts/renderer-state';

export interface ComposerState {
  podId: PodId;
  text: string;
  /** A `pods.open` or `pods.send` issued by `sendComposer` is in flight. */
  sending: boolean;
  /** Last send failure (an open failure included), cleared on the next edit or send. */
  error: IpcError | null;
  disabled: boolean;
  /**
   * `'not-opened'` IS REMOVED. A `'closed'` Pod's composer is ENABLED
   * (`disabled: false`, `disabledReason: null`).
   *
   *   status 'beached'                         -> 'beached'
   *   open status with a pending permission    -> 'awaiting-permission'
   *   anything else ('closed' included)        -> null
   */
  disabledReason: 'beached' | 'awaiting-permission' | null;
}

export interface WorkspaceActionsSendComposer {
  /**
   * Unchanged: empty or whitespace-only text is a local `INVALID_ARGUMENT` and
   * issues no IPC; a second call while one is in flight resolves the first.
   *
   * NEW, for a Pod whose status in the Pod list is `'closed'` when the call
   * starts:
   *   1. `sending` becomes true;
   *   2. `pods.open(podId)` is issued and its resolved Pod applied to the list;
   *   3. ONLY on its success, `pods.send(podId, text)` is issued, exactly as for
   *      an open Pod (text cleared on success, kept on failure).
   *   On an open FAILURE: no `pods.send`; `sending` false; `error` is the
   *   open's `IpcError`; the text is kept; resolves `{ ok: false, error }`.
   *
   * Any other status issues NO `pods.open` and NO `pods.reconnect`.
   *
   * The text is sent verbatim whatever it says: `sendComposer` does not know
   * `/exit`. Routing `/exit` to the stop path is the connector's (T5) job.
   */
  sendComposer(podId: PodId): Promise<ActionResult<void>>;
}
