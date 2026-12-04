// frozen: 20261203-1933-remove-fork, Gate 2
//
// CONTRACT C3 - the IPC surface once fork is removed.
// Defined by T2 (backend). Consumed by T3 (frontend): the renderer's stub API
// (`INVOKE_CHANNEL_METHODS` and `stubOrcastrateApi`) and the renderer store,
// which reach main only through `OrcastrateApi`.
//
// Declarations only. SOURCE HOME: `INVOKE_CHANNELS` and
// `OrcastrateApi['pods']` in src/shared/contracts/ipc.ts (T2 owns it). The
// product imports the source home, never this file.

/**
 * The keys of `INVOKE_CHANNELS` after this session: the 23 at b76ddf4 less
 * `podFork`, so 22. Every remaining key keeps its wire name. No channel's value
 * is `'pod:fork'`, and main registers no handler under that name.
 */
export type InvokeChannelKeyAfterForkRemoval =
  | 'podList'
  | 'podCreate'
  | 'podUpdate'
  | 'podDelete'
  | 'podOpen'
  | 'podClose'
  | 'podSend'
  | 'podInterrupt'
  | 'podSetPermissionMode'
  | 'podReconnect'
  | 'podCommands'
  | 'laneList'
  | 'eventsRead'
  | 'permissionRespond'
  | 'dialogPickDirectory'
  | 'appRoutingMode'
  | 'beachcomberScan'
  | 'beachcomberPreview'
  | 'beachcomberTrash'
  | 'helmScopes'
  | 'helmLoad'
  | 'helmSave';

/**
 * The method names of `OrcastrateApi['pods']` after this session: `fork` is
 * removed and nothing replaces it. Every remaining method keeps its signature,
 * return type and error envelope exactly as at b76ddf4.
 *
 * Errors: unchanged for every remaining method. A renderer that still invoked
 * `'pod:fork'` through a raw `ipcRenderer.invoke` would get Electron's
 * no-handler rejection, but no product path does so after T3, and the preload
 * bridge exposes no route to it.
 */
export type PodsApiMethodAfterForkRemoval =
  | 'list'
  | 'create'
  | 'update'
  | 'delete'
  | 'open'
  | 'close'
  | 'reconnect'
  | 'commands'
  | 'send'
  | 'interrupt'
  | 'setPermissionMode';

// REMOVED by T2, none replaced. Listed as a comment, not a declaration,
// because a removed member is not an operation any task calls:
//
//   src/shared/contracts/ipc.ts            INVOKE_CHANNELS.podFork, OrcastrateApi['pods'].fork
//   src/preload/api.ts                     the `pods.fork` bridge method
//   src/main/ipc/handlers.ts               the `pod:fork` handler
//   src/main/pod-manager/pod-manager.ts    PodManagerApi.forkPod, PodManager.forkPod,
//                                          PodManagerDeps.forkSession
//   src/main/pod/index.ts                  the `defaultForkSession` and `ForkSession` re-exports
//   src/main/pod/fork-session.ts           the whole file
