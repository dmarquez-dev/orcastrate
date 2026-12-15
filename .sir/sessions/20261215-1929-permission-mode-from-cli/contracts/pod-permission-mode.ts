// frozen: 20261215-1929-permission-mode-from-cli, Gate 2
//
// CONTRACT - the CLI-reported permission mode, pushed from main to the
// renderer. Between T1 (main process, the shared IPC contract, the preload
// bridge and the renderer test stub; owner of every source home below) and
// T2 (the renderer workspace store and its tests). Declarations only: the
// product imports the source homes, never this file, and no shipped comment
// cites this file or the session that froze it.

import type { PermissionMode, PodId } from '../../../../src/shared/contracts/events';
// Already declared in ipc.ts and unchanged by this session; imported, not
// re-declared.
import type { Unsubscribe } from '../../../../src/shared/contracts/ipc';

// ---------------------------------------------------------------------------
// 1. The channel. Source home: `EVENT_CHANNELS` in
//    src/shared/contracts/ipc.ts (T1), a new member after `autoModeSupport`.
// ---------------------------------------------------------------------------

/**
 * The one member this session adds to `EVENT_CHANNELS`: key
 * `podPermissionMode`, wire name `'push:podPermissionMode'`. No invoke
 * channel is added, and no existing channel changes name or payload.
 */
export interface EventChannelsAddition {
  readonly podPermissionMode: 'push:podPermissionMode';
}

// ---------------------------------------------------------------------------
// 2. The payload. Source home: src/shared/contracts/ipc.ts (T1), exported
//    beside `PodCommandsPush` and `AutoModeSupportPush`.
// ---------------------------------------------------------------------------

/**
 * One Pod's permission mode, as the CLI running that Pod's session last
 * reported it, after main has written it to the Pod row.
 *
 * WHEN MAIN SENDS IT. Main reads `permissionMode` from every `system`/`init`
 * and every `system`/`status` message of an open Pod's session (the SDK's
 * `SDKSystemMessage.permissionMode` and `SDKStatusMessage.permissionMode?`).
 * It writes the value to the Pod row and then sends exactly one push carrying
 * it, when and only when all of these hold:
 *   - the session is not disposed (the Pod has not been closed, beached or
 *     deleted, and no `deletePod` is under way for it);
 *   - the value passes `isAllowedPermissionMode` (src/main/pod/options.ts),
 *     so it is a string member of `ALLOWED_PERMISSION_MODES`;
 *   - the Pod row exists and its `permissionMode` differs from the value.
 * Otherwise main writes nothing, sends nothing, and logs nothing. In
 * particular: a `system`/`status` with no `permissionMode` (a compacting
 * status) changes nothing; a reported `manual` (accepted by the CLI, absent
 * from the SDK union) or a non-string changes nothing and is not an error.
 *
 * ORCASTRATE'S OWN CHANGES. The CLI reports every change of its mode,
 * including the ones Orcastrate asks for. `pods.update` carrying
 * `permissionMode` writes the row before it applies the mode to the CLI, so
 * the report that follows finds the row equal and changes nothing.
 * `pods.setPermissionMode` writes the row after the CLI accepts the change: a
 * report that arrives after that write changes nothing, and one that arrives
 * before it writes and pushes that same mode once, after which
 * `setPermissionMode`'s own write leaves the mode as it is. Either way the
 * renderer receives at most one push per change, and never a mode other than
 * the one the CLI reported last.
 *
 * THE ROW WRITE KEEPS `lastActiveAt`. A CLI report is bookkeeping, not use of
 * the Pod, so the write passes the row's current `lastActiveAt` rather than
 * letting the store restamp it.
 *
 * ORDERING. The row holds the pushed mode before the push is sent, so a
 * `pods.list` issued after a push is received answers that mode or a later
 * one. Pushes for one Pod arrive in the order main sent them and carry no
 * revision: the latest push is the Pod's current mode. Main sends no push on
 * create, open, reopen or update; the renderer has the mode from the `Pod`
 * those calls return.
 *
 * ERRORS. None cross this channel: the push carries no error envelope. A row
 * write that throws is reported in main as one error-level log naming the
 * step and the Pod id, nothing is pushed for that report, and the session's
 * stream continues.
 */
export interface PodPermissionModePush {
  podId: PodId;
  /** Always a member of `ALLOWED_PERMISSION_MODES`; never `null`. */
  permissionMode: PermissionMode;
}

// ---------------------------------------------------------------------------
// 3. The subscription. Source home: `OrcastrateApi['on']` in
//    src/shared/contracts/ipc.ts (T1); implemented by `createOrcastrateApi`
//    in src/preload/api.ts (T1) and by `stubOrcastrateApi` in
//    src/renderer/src/test-utils/stub-api.ts (T1). T2's workspace store is
//    the only caller.
// ---------------------------------------------------------------------------

/**
 * The member this session adds to `OrcastrateApi['on']`. Subscribes `cb` to
 * `push:podPermissionMode` and returns an `Unsubscribe` that removes exactly
 * that subscription; after it is called `cb` receives nothing more. Delivers
 * each payload unchanged. Never throws.
 */
export interface OnPodPermissionMode {
  podPermissionMode(cb: (p: PodPermissionModePush) => void): Unsubscribe;
}

// ---------------------------------------------------------------------------
// 4. The test seam T2's tests drive. Source home: `StubEmitters` in
//    src/renderer/src/test-utils/stub-api.ts (T1).
// ---------------------------------------------------------------------------

/**
 * `stubOrcastrateApi().emit.podPermissionMode(push)` delivers `push` to every
 * live `on.podPermissionMode` subscriber, synchronously, as the same object,
 * exactly as the other `emit` members do; a subscriber added during the
 * fan-out is not called for the in-flight emit. A stub that is never emitted
 * to delivers nothing. `listenerCount('podPermissionMode')` reports the live
 * subscriber count, as it does for every other key.
 */
export interface StubPodPermissionModeEmit {
  podPermissionMode(push: PodPermissionModePush): void;
}
