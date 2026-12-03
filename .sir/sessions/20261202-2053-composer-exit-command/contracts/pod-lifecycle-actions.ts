/**
 * CONTRACT C4 - the Pod stop/reconnect hooks and the Composer's reconnect prop
 * Defined by T4 (frontend, Pod bar). Consumed by T5 (Composer, App).
 *
 * Source homes (T4 owns both files):
 *   - `src/renderer/src/pods/pod-lifecycle-actions.ts` exports `usePodStop`
 *     and `usePodReconnect`. Their bodies are what `PodsChrome.handleStop`
 *     (PodsChrome.tsx:162-178 at 0ef5631) and the reconnect half of
 *     `PodsChrome.handleRun` (:225-245) do today, moved, not rewritten.
 *   - `src/renderer/src/contracts/renderer-view.ts` declares
 *     `ComposerProps.onReconnect`.
 *
 * Both hooks must be called below `WorkspaceProvider` and the notification
 * provider (`useNotify`), as `PodsChrome` is today.
 */

import type { PodId } from '../../../../src/shared/contracts/events';

/**
 * Returns a function that stops `podId`:
 *   - dismisses the `pod-close` notification as the stop starts;
 *   - reads the Pod's title from the Pod list as the stop starts;
 *   - calls the `closePod` action;
 *   - success: raises info `Pod stopped: <title>` keyed `pod-close`, or the
 *     untitled info `Pod stopped` keyed `pod-close` when the list has no row
 *     for `podId`; resolves `true`;
 *   - failure: raises error `<IpcError.message>` verbatim keyed `pod-close`;
 *     resolves `false`.
 * Never rejects.
 */
export declare function usePodStop(): (podId: PodId) => Promise<boolean>;

/**
 * Returns a function that reconnects `podId`:
 *   - dismisses the `pod-open` notification as the call starts;
 *   - calls the `reconnectPod` action (never `openPod`);
 *   - success: raises info `Pod reconnected: <title>` keyed `pod-open`, the
 *     title taken from the resolved Pod; resolves `true`;
 *   - failure: raises error `<IpcError.message>` verbatim keyed `pod-open`;
 *     resolves `false`.
 * Never rejects.
 */
export declare function usePodReconnect(): (podId: PodId) => Promise<boolean>;

/** The member T4 adds to the existing `ComposerProps` in renderer-view.ts. */
export interface ComposerPropsAddition {
  /**
   * Called when the user activates the Reconnect control. The composer renders
   * that control while `state.disabledReason === 'beached'`, and for no other
   * state. Its `data-testid` is `COMPOSER_RECONNECT_TEST_ID`.
   */
  onReconnect(): void;
}

/**
 * Exported by `src/renderer/src/composer/Composer.tsx` (T5 owns it).
 * Consumed by T6's integration tests.
 */
export declare const COMPOSER_RECONNECT_TEST_ID: 'composer-reconnect';
