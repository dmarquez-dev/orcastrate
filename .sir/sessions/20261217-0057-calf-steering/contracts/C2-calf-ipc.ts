// frozen: 20261217-0057-calf-steering, Gate 2
/**
 * CONTRACT C2 - stopping and steering a Calf over IPC. Declarations only.
 *
 * Boundary between T2 (implementer: `PodManager`, the IPC handlers, the
 * preload bridge and the renderer's stub API) and T4 / T5 (consumers: the
 * renderer's actions, and the suites that drive them through the stub).
 *
 * Source homes, every one owned by T2:
 *   - The two channel keys: `INVOKE_CHANNELS` in `src/shared/contracts/ipc.ts`.
 *   - The two bridge members: `OrcastrateApi['pods']` in the same file;
 *     implemented in `src/preload/api.ts`.
 *   - The handlers: `src/main/ipc/handlers.ts`, calling two new
 *     `PodManagerApi` members in `src/main/pod-manager/pod-manager.ts`.
 *   - The stub: `INVOKE_CHANNEL_METHODS` and `stubOrcastrateApi` in
 *     `src/renderer/src/test-utils/stub-api.ts`.
 *
 * Resolved inputs, read at base 56f0720:
 *   - `pod:interrupt` is `INVOKE_CHANNELS.podInterrupt`
 *     (`src/shared/contracts/ipc.ts:101`) and `pods.interrupt` its bridge member
 *     (`:563`). `IpcErrorCode` already has every code used below (`:77-86`).
 *   - `PodManager.send` appends the typed text as a Matriarch-lane
 *     `user_message` through `#appendUserPrompt`, which persists, pushes and
 *     arms the pending-echo record, and only then calls `runner.send`
 *     (`src/main/pod-manager/pod-manager.ts:1119-1123`, `:1140-1168`).
 *   - A Pod with no live session is refused as `IpcFailure('NOT_RUNNING',
 *     'Pod <podId> is not open')` (`#requireSession`, `:1773-1779`).
 *   - `toIpcError` keeps an `IpcFailure`'s code, maps `PodRunnerError`
 *     `NOT_RUNNING` to `NOT_RUNNING`, a `RangeError` to `INVALID_ARGUMENT`, and
 *     anything else to `INTERNAL`, with the error's message in every case
 *     (`src/main/ipc/errors.ts:89-112`).
 *   - `requireText` refuses a non-string or `''` as INVALID_ARGUMENT
 *     (`src/main/ipc/validate.ts:62-67`); it does not refuse whitespace.
 */

import type { LaneId, PodId } from '../../../../src/shared/contracts/events';
import type { IpcResult } from '../../../../src/shared/contracts/ipc';

// ---------------------------------------------------------------------------
// 1. Channels
// ---------------------------------------------------------------------------

/**
 * Added to `INVOKE_CHANNELS`, immediately after `podInterrupt` and in this
 * order. No push channel is added.
 */
export interface InvokeChannelsAddition {
  readonly podStopCalf: 'pod:stopCalf';
  readonly podSendToCalf: 'pod:sendToCalf';
}

// ---------------------------------------------------------------------------
// 2. The bridge
// ---------------------------------------------------------------------------

/** Added to `OrcastrateApi['pods']`. Both resolve and never reject. */
export interface PodsApiAddition {
  /**
   * Stops one running Calf: main calls `PodRunner.stopAgent(<the lane's
   * agentId>)`. Resolves `{ ok: true, value: undefined }` when the SDK
   * acknowledges. It writes no row, appends no event, pushes nothing, changes
   * no lane or Pod status and settles no permission request: the lane closes
   * later, through the existing routing, when the CLI reports the task's
   * terminal status.
   *
   * ERRORS, as `{ ok: false, error }`, the first that holds:
   *   INVALID_ARGUMENT  `podId` or `laneId` is not a non-empty string
   *   NOT_RUNNING       no live session for `podId` (also when no Pod row has
   *                     that id, as `send` answers), message
   *                     `Pod <podId> is not open`
   *   NOT_FOUND         no lane `laneId`, or the lane belongs to another Pod:
   *                     `no lane <laneId> in Pod <podId>`
   *   INVALID_ARGUMENT  the lane's `kind` is not `'calf'`:
   *                     `lane <laneId> is not a Calf lane`
   *   INVALID_ARGUMENT  the lane's `agentId` is null:
   *                     `lane <laneId> has no agent id`
   *   INVALID_ARGUMENT  the lane's `status` is not `'running'`:
   *                     `lane <laneId> is not running`
   *   NOT_RUNNING       the runner rejected `NOT_RUNNING`
   *   (classified)      any other runner/SDK rejection, through `toIpcError`
   *                     (a plain `Error` is INTERNAL carrying its message)
   * The lane is read from the store (`EventStore.getLane`), so `agentId` and
   * `status` are the persisted values the renderer's rail also shows.
   */
  stopCalf(podId: PodId, laneId: LaneId): Promise<IpcResult<void>>;

  /**
   * Asks the Matriarch to relay `text` to one running Calf. In order:
   *   1. the checks `stopCalf` makes, with the same codes and messages, plus
   *      `text` not a non-empty string -> INVALID_ARGUMENT (handler);
   *   2. `text` whitespace-only -> INVALID_ARGUMENT `text must not be blank`
   *      (checked after the lane checks);
   *   3. `calfRelayPrompt(lane.agentId, text)` (contract C1) is appended as a
   *      `user_message` on the Pod's Matriarch lane through the SAME path
   *      `send` uses, so it is persisted, pushed to renderers and recorded as
   *      a pending echo exactly as a typed prompt is, and renders as the
   *      user's own turn;
   *   4. `runner.sendToAgent(lane.agentId, text)` is called ONCE, with `text`
   *      verbatim (the runner applies the same framing);
   *   5. a resolved `{ supported: false }` -> UNSUPPORTED
   *      `this Pod cannot relay a message to agent <agentId>`; a rejection is
   *      classified as for `stopCalf`.
   * The append precedes the runner call for the reason `send` gives: the
   * prompt must take a lower `seq` than anything the turn it causes produces.
   * A failure at step 4 or 5 leaves the appended row in place, as `send`
   * does. `text` is never trimmed, normalised or rewritten.
   *
   * CONSENT (design spec 5.3, Security constraint). Nothing on this path
   * reads, answers, settles or aborts a pending permission request: the
   * session's pending map is untouched, no `push:permissionResolved` is
   * emitted, and a Calf's open prompt stays open until `permission:respond`
   * answers it, whatever `text` says.
   */
  sendToCalf(podId: PodId, laneId: LaneId, text: string): Promise<IpcResult<void>>;
}

// ---------------------------------------------------------------------------
// 3. The stub API (renderer tests)
// ---------------------------------------------------------------------------

/**
 * Added to `INVOKE_CHANNEL_METHODS` in `src/renderer/src/test-utils/stub-api.ts`.
 * `stubOrcastrateApi()` gains `pods.stopCalf` and `pods.sendToCalf`, each
 * resolving `{ ok: true, value: undefined }` by default, recording its
 * arguments in `api.calls.podStopCalf` / `api.calls.podSendToCalf`, and
 * honouring `failInvoke` / `failAllInvokes` and per-method overrides exactly as
 * every other channel does.
 */
export interface InvokeChannelMethodsAddition {
  readonly podStopCalf: readonly ['pods', 'stopCalf'];
  readonly podSendToCalf: readonly ['pods', 'sendToCalf'];
}
