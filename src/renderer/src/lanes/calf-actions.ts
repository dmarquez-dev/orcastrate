import { useCallback } from 'react';

import type { LaneId, PodId } from '@shared/contracts/events';
import { useNotify } from '../notifications';
import { useWorkspaceActions } from '../state';

/**
 * The lane rail's Calf controls, Stop and Steer, as hooks that report their
 * outcome through the notification region, the way the Pod stop, start and
 * reconnect paths do (`../pods/pod-lifecycle-actions.ts`).
 *
 * Each outcome is keyed PER LANE, so a retry on one lane replaces that lane's
 * standing notice and leaves every other lane's alone. Each call dismisses its
 * lane's key before it calls the action, so a standing error is gone while the
 * retry is still in flight rather than lingering until the retry answers.
 *
 * Both hooks must be called below `WorkspaceProvider` and
 * `NotificationProvider`. Both returned functions resolve and never reject:
 * the actions they call resolve an `ActionResult` and never reject, so there
 * is no `catch` here by design.
 */

/** The info notice a successful stop raises. */
export const CALF_STOP_NOTICE = 'Stop requested';

/** The info notice a successful steer raises. */
export const CALF_STEER_NOTICE = 'Sent to the Matriarch to relay';

/** The notification key for one lane's stop outcome. */
export function calfStopKey(laneId: LaneId): string {
  return `calf-stop:${laneId}`;
}

/** The notification key for one lane's steer outcome. */
export function calfSteerKey(laneId: LaneId): string {
  return `calf-steer:${laneId}`;
}

/**
 * Returns a function that stops one Calf through `stopCalf`. It dismisses the
 * lane's stop key, calls the action once, then raises main's message verbatim
 * as an error and resolves `false`, or raises `CALF_STOP_NOTICE` as info and
 * resolves `true`. Both notices carry `calfStopKey(laneId)`.
 */
export function useCalfStop(): (podId: PodId, laneId: LaneId) => Promise<boolean> {
  const actions = useWorkspaceActions();
  const notifier = useNotify();

  return useCallback(
    async (podId: PodId, laneId: LaneId): Promise<boolean> => {
      const key = calfStopKey(laneId);
      notifier.dismiss(key);
      const result = await actions.stopCalf(podId, laneId);
      if (!result.ok) {
        notifier.notify({ kind: 'error', message: result.error.message, key });
        return false;
      }
      notifier.notify({ kind: 'info', message: CALF_STOP_NOTICE, key });
      return true;
    },
    [actions, notifier],
  );
}

/**
 * Returns a function that steers one Calf through `sendToCalf`, `text`
 * passed verbatim. Same shape as `useCalfStop`: the lane's steer key is
 * dismissed first, the action is called once, a failure raises main's message
 * verbatim as an error and resolves `false`, and a success raises
 * `CALF_STEER_NOTICE` as info and resolves `true`. Both notices carry
 * `calfSteerKey(laneId)`.
 */
export function useCalfSteer(): (podId: PodId, laneId: LaneId, text: string) => Promise<boolean> {
  const actions = useWorkspaceActions();
  const notifier = useNotify();

  return useCallback(
    async (podId: PodId, laneId: LaneId, text: string): Promise<boolean> => {
      const key = calfSteerKey(laneId);
      notifier.dismiss(key);
      const result = await actions.sendToCalf(podId, laneId, text);
      if (!result.ok) {
        notifier.notify({ kind: 'error', message: result.error.message, key });
        return false;
      }
      notifier.notify({ kind: 'info', message: CALF_STEER_NOTICE, key });
      return true;
    },
    [actions, notifier],
  );
}
