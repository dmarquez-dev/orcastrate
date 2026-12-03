import { useCallback } from 'react';

import type { PodId } from '@shared/contracts/events';
import { useNotify } from '../notifications';
import { usePods, useWorkspaceActions } from '../state';

/**
 * The renderer's stop and reconnect paths, as hooks, so whichever control
 * triggers them — `/exit` and the composer's Reconnect — raises the same
 * notification under the same key.
 *
 * Both must be called below `WorkspaceProvider` and `NotificationProvider`.
 * Both returned functions resolve and never reject: the actions they call
 * resolve an `ActionResult` and never reject (frozen `renderer-state.ts`), so
 * there is no `catch` here by design.
 */

/**
 * Returns a function that stops `podId` through `closePod`.
 *
 * `closePod` resolves `void`, so the title is read from the Pod list as the
 * stop starts. A failure is raised verbatim, keyed `pod-close`, and resolves
 * `false`.
 *
 * A Pod that the list does not hold is still stopped: `closePod` is called for
 * it, and a successful stop raises the untitled info `Pod stopped`, with the
 * same key `pod-close`, because there is no title to name.
 */
export function usePodStop(): (podId: PodId) => Promise<boolean> {
  const pods = usePods();
  const actions = useWorkspaceActions();
  const notifier = useNotify();
  const listed = pods.value;

  return useCallback(
    async (podId: PodId): Promise<boolean> => {
      notifier.dismiss('pod-close');
      const title = listed.find((candidate) => candidate.pod.id === podId)?.pod.title;
      const result = await actions.closePod(podId);
      if (!result.ok) {
        notifier.notify({ kind: 'error', message: result.error.message, key: 'pod-close' });
        return false;
      }
      // An unlisted Pod has no title to name, but the stop happened: raise the
      // untitled info `Pod stopped`, keyed `pod-close` like the titled one.
      if (title === undefined) {
        notifier.notify({ kind: 'info', message: 'Pod stopped', key: 'pod-close' });
        return true;
      }
      notifier.notify({ kind: 'info', message: `Pod stopped: ${title}`, key: 'pod-close' });
      return true;
    },
    [actions, listed, notifier],
  );
}

/**
 * Returns a function that reconnects `podId` through `reconnectPod`, never
 * `openPod`: `reconnectPod` disposes any session entry that outlived its
 * process before starting a fresh one, where `openPod` returns an already live
 * Pod untouched.
 *
 * A standing `pod-open` outcome is dismissed as the call starts. Success raises
 * info `Pod reconnected: <title>`, the title taken from the resolved Pod; a
 * failure raises main's message verbatim. Both are keyed `pod-open`.
 */
export function usePodReconnect(): (podId: PodId) => Promise<boolean> {
  const actions = useWorkspaceActions();
  const notifier = useNotify();

  return useCallback(
    async (podId: PodId): Promise<boolean> => {
      notifier.dismiss('pod-open');
      const result = await actions.reconnectPod(podId);
      if (!result.ok) {
        notifier.notify({ kind: 'error', message: result.error.message, key: 'pod-open' });
        return false;
      }
      notifier.notify({
        kind: 'info',
        message: `Pod reconnected: ${result.value.title}`,
        key: 'pod-open',
      });
      return true;
    },
    [actions, notifier],
  );
}
