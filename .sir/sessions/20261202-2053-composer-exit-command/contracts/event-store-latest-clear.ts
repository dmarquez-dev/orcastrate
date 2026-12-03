/**
 * CONTRACT C1 - EventStore.latestClearSeq
 * Defined by T1 (database). Consumed by T2 (backend, PodManager.readEvents).
 *
 * Source home: `src/shared/contracts/event-store.ts`, inside the existing
 * `EventStore` interface (T1 owns that file). Consumers import the interface
 * from there; nobody re-declares it.
 */

import type { PodId, Seq } from '../../../../src/shared/contracts/events';

export interface EventStoreLatestClearAddition {
  /**
   * The greatest `seq` among the Pod's stored events that mark a `/clear`
   * boundary, or `null` when the Pod has none.
   *
   * An event marks a `/clear` boundary when its `payload.type` is `'system'`
   * and it carries `CONVERSATION_CLEARED_SUBTYPE` (imported from
   * `src/shared/conversation-boundary.ts`, never quoted as a literal) by the
   * same precedence the renderer's `conversationBoundaryOf`
   * (`src/renderer/src/transcript/transcript-filter.ts`) applies: when
   * `payload.subtype` holds a boundary marker it answers; only when it holds
   * none does `payload.data.subtypeMarker` answer. So an event whose
   * `payload.subtype` is `CONVERSATION_COMPACTED_SUBTYPE` is never a `/clear`
   * boundary, whatever `payload.data.subtypeMarker` says.
   *
   * A `/compact` boundary (`CONVERSATION_COMPACTED_SUBTYPE`) is NOT a `/clear`
   * boundary and never contributes.
   *
   * Errors:
   *   - an unknown `podId` is not an error: it returns `null`.
   *   - a database failure throws `EventStoreError` through the store's
   *     existing `guard('latestClearSeq', ...)` wrapper, like every other read.
   *
   * Read-only. Writes nothing, adds no table, no column and no index, and needs
   * no migration.
   */
  latestClearSeq(podId: PodId): Seq | null;
}
