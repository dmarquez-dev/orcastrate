// frozen: 20261217-0057-calf-steering, Gate 2
/**
 * CONTRACT C3 - the Calf controls in the lane rail, and the notices their
 * outcomes raise. Declarations only.
 *
 * Boundaries:
 *   - T3 (implementer: the rail row and its inline Steer input) -> T4
 *     (consumer: `App.tsx` wires the two rail callbacks) and T5 (consumer:
 *     the e2e suites drive the controls by these test ids and names).
 *   - T4 (implementer: the outcome hooks) -> T5 (consumer: the e2e suites
 *     assert these notices and keys).
 *
 * Source homes:
 *   - `LaneRailProps` and `CALF_CONTROL_TEST_IDS`:
 *     `src/renderer/src/contracts/renderer-view.ts` (T3). The Steer toggle keeps
 *     `TEST_IDS.laneRowSteer` (`'lane-row-steer'`); `TEST_IDS` itself does not
 *     change.
 *   - The rail row: `src/renderer/src/lanes/LaneRow.tsx` (T3). Its draft and
 *     open/closed state live in a component of their own,
 *     `src/renderer/src/lanes/CalfControls.tsx` (T3), because
 *     `LaneRow.source.test.ts` bars `useState`, `useReducer`, `useEffect`,
 *     `useLayoutEffect` and `useSyncExternalStore` from `LaneRow.tsx`.
 *   - The notices, keys and hooks: `src/renderer/src/lanes/calf-actions.ts`
 *     (T4), beside the pattern of `src/renderer/src/pods/pod-lifecycle-actions.ts`.
 *
 * Resolved inputs, read at base 56f0720:
 *   - Steer is offered today when `lane.agentId !== null`
 *     (`src/renderer/src/lanes/LaneRow.tsx:66`), as a sibling button after the
 *     select button (`:173-182`).
 *   - `LaneRowVm.agentType` is `lane.subagentType ?? 'matriarch'`
 *     (`src/renderer/src/contracts/renderer-state.ts:338-339`).
 *   - `LaneStatus` is `'running' | 'done' | 'orphaned' | 'stopped'`
 *     (`src/shared/contracts/events.ts:122`).
 *   - In `'inline'` routing mode no follower pane opens for a Calf
 *     (`showLane` in `src/renderer/src/state/store.ts`), so a control that
 *     must work in both modes belongs on the rail row, which both modes draw.
 *   - The notification region replaces a live item carrying the same `key`
 *     (`src/renderer/src/notifications/types.ts`, `NotificationRequest.key`).
 */

import type { LaneId, PodId } from '../../../../src/shared/contracts/events';

// ---------------------------------------------------------------------------
// 1. Rail props (T3 declares, T4 wires)
// ---------------------------------------------------------------------------

/**
 * `LaneRailProps` loses `onSteer` and gains the two members below; `rows`,
 * `onSelect` and `routingMode` are unchanged. `LaneRowProps` takes the same
 * two callbacks in place of its `onSteer`.
 */
export interface LaneRailPropsCalfControls {
  /** Called once per activation of a row's Stop button, with that row's lane id. No confirmation step. */
  onStop(laneId: LaneId): void;
  /**
   * Called once per submitted steer, with the row's lane id and the input's
   * draft VERBATIM (not trimmed). Resolves `true` when the steer was sent and
   * `false` when it failed; it never rejects. The row uses the answer to
   * close the input (`true`) or keep it open with the draft (`false`).
   */
  onSteerSend(laneId: LaneId, text: string): Promise<boolean>;
}

// ---------------------------------------------------------------------------
// 2. What the row draws
// ---------------------------------------------------------------------------

/**
 * Exported from `renderer-view.ts` beside `PANE_TEST_IDS`. Rendered BARE (no
 * `:<laneId>` suffix), like `laneRowSteer`; a suite scopes them with
 * `within(<the lane-row:<laneId> element>)`.
 */
export declare const CALF_CONTROL_TEST_IDS: {
  readonly stop: 'lane-row-stop';
  readonly steerForm: 'lane-row-steer-form';
  readonly steerInput: 'lane-row-steer-input';
  readonly steerSend: 'lane-row-steer-send';
  readonly steerCancel: 'lane-row-steer-cancel';
};

/**
 * THE CONTROLLABLE ROW, and the rules of what it draws. Declared as a type so
 * the rules have a home; nothing implements this name.
 *
 * WHO GETS THE CONTROLS. A row draws Stop and Steer if and only if ALL of:
 *   `row.lane.kind === 'calf'`, `row.lane.status === 'running'` and
 *   `row.lane.agentId !== null`.
 * Any other row - the Matriarch, a Calf at 'done' / 'orphaned' / 'stopped', a
 * Calf with no agent id - draws neither, and no form. This narrows base's
 * Steer condition, which looked only at `agentId`.
 *
 * ORDER. Inside the row's `<li>`, after the select button: the Stop button,
 * then the Steer button, then (while open) the form.
 *
 * STOP. A native `<button type="button">` with visible text `Stop`, test id
 * `CALF_CONTROL_TEST_IDS.stop`. Each activation calls `onStop(laneId)` once.
 *
 * STEER. A native `<button type="button">` with visible text `Steer`, test id
 * `TEST_IDS.laneRowSteer`, carrying `aria-expanded` (`'true'` while the form is
 * open, `'false'` otherwise) and, while open, `aria-controls` naming the
 * form's `id`. Activation toggles the form. It never writes the Pod composer.
 *
 * THE FORM, rendered only while open, test id `CALF_CONTROL_TEST_IDS.steerForm`:
 *   - a single-line text input, test id `steerInput`, whose accessible name is
 *     exactly `Message for <row.agentType>`;
 *   - a submit button, visible text `Send`, test id `steerSend`;
 *   - a `type="button"` button, visible text `Cancel`, test id `steerCancel`.
 * Opening moves focus into the input, with the draft empty.
 * Send is disabled while the draft is empty or whitespace-only, and while a
 * submitted steer is pending. Enter in the input submits exactly as Send does,
 * and does nothing while Send is disabled.
 * Submitting calls `onSteerSend(laneId, draft)` once, `draft` verbatim. While
 * it is pending a second submit makes no call.
 *   - resolves `true`  -> the form closes, the draft is cleared, focus moves
 *                         to the Steer button;
 *   - resolves `false` -> the form stays open, the draft is unchanged, focus
 *                         stays in the input.
 * Cancel, or Escape in the input -> the form closes, the draft is cleared,
 * focus moves to the Steer button, and no callback is called.
 * A row that stops qualifying (its lane leaves 'running') drops its controls
 * and any open form with them.
 */
export type CalfControlRules = never;

// ---------------------------------------------------------------------------
// 3. Outcome notices (T4 declares, T5 asserts)
// ---------------------------------------------------------------------------

/** The info notice a successful stop raises. */
export declare const CALF_STOP_NOTICE: 'Stop requested';

/** The info notice a successful steer raises. */
export declare const CALF_STEER_NOTICE: 'Sent to the Matriarch to relay';

/** The notification key for one lane's stop outcome: `'calf-stop:' + laneId`. */
export declare function calfStopKey(laneId: LaneId): string;

/** The notification key for one lane's steer outcome: `'calf-steer:' + laneId`. */
export declare function calfSteerKey(laneId: LaneId): string;

/**
 * Returns a function that stops one Calf through `WorkspaceActions.stopCalf`.
 * Each call: dismisses `calfStopKey(laneId)` first; calls the action once;
 * failure -> raises `{ kind: 'error', message: <IpcError.message verbatim>,
 * key: calfStopKey(laneId) }` and resolves `false`; success -> raises
 * `{ kind: 'info', message: CALF_STOP_NOTICE, key: calfStopKey(laneId) }` and
 * resolves `true`. Never rejects. Called below `WorkspaceProvider` and
 * `NotificationProvider`.
 */
export declare function useCalfStop(): (podId: PodId, laneId: LaneId) => Promise<boolean>;

/**
 * Returns a function that steers one Calf through `WorkspaceActions.sendToCalf`,
 * with the same shape as `useCalfStop`: dismiss `calfSteerKey(laneId)` first;
 * one action call with `text` verbatim; failure -> error notice carrying the
 * `IpcError.message` verbatim, keyed `calfSteerKey(laneId)`, resolves `false`;
 * success -> info `CALF_STEER_NOTICE`, same key, resolves `true`. Never rejects.
 */
export declare function useCalfSteer(): (
  podId: PodId,
  laneId: LaneId,
  text: string,
) => Promise<boolean>;
