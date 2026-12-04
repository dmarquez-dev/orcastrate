// frozen: 20261203-1933-remove-fork, Gate 2
//
// CONTRACT C1 - the Pod record once fork is removed.
// Defined by T1 (database). Consumed by T2 (backend: main-side Pod literals
// and every reader of `EventStore` Pod rows) and T3 (frontend: the renderer's
// stub Pod factory and every renderer reader of `Pod`).
//
// Declarations only. SOURCE HOME: `interface Pod` in
// src/shared/contracts/events.ts (T1 owns it). The product imports the source
// home, never this file. The types named here are the ones that file already
// exports.

import type { PermissionMode, PodId, PodStatus, Timestamp } from '../../../../src/shared/contracts/events';

/**
 * `Pod` after this session: exactly these ten members, in this order. The two
 * ancestry members `forkedFromPodId` and `forkedFromCcSessionId` are REMOVED,
 * not made optional and not renamed: no `Pod` value, literal, mapper or test
 * fixture carries either key after this session.
 *
 * Every existing member keeps its type, nullability and docblock unchanged.
 *
 * Errors: none. A plain record. A store read (`getPod`, `listPods`,
 * `createPod`, `updatePod`) returns an object whose own enumerable keys are
 * exactly these ten (`toPod` in src/main/store/rows.ts maps no other key),
 * so a consumer that spreads a `Pod` carries no ancestry key forward.
 */
export interface PodAfterForkRemoval {
  id: PodId;
  title: string;
  cwd: string;
  ccSessionId: string | null;
  permissionMode: PermissionMode;
  envOverrides: Record<string, string>;
  tabOrder: number;
  status: PodStatus;
  createdAt: Timestamp;
  lastActiveAt: Timestamp;
}

// REMOVED by T1, none replaced. Listed as a comment, not a declaration,
// because a removed member is not an operation any task calls:
//
//   src/shared/contracts/events.ts       Pod.forkedFromPodId, Pod.forkedFromCcSessionId
//   src/shared/contracts/event-store.ts  ForkPodInput, EventStore.forkPod
//   src/main/store/rows.ts               PodRow.forked_from_pod_id, PodRow.forked_from_cc_session_id
//   src/main/store/sqlite-event-store.ts SqliteEventStore.forkPod and the file-local
//                                        helpers only it calls (parentsFirst, remapPayloadLanes)
