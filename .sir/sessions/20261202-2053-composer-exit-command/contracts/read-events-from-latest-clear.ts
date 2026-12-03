/**
 * CONTRACT C2 - ReadEventsRequest.fromLatestClear
 * Defined by T2 (backend). Consumed by T3 (frontend, store.loadMoreEvents).
 *
 * Source home: `src/shared/contracts/ipc.ts`, as a new optional member of the
 * existing `ReadEventsRequest` interface (T2 owns that file). Consumers import
 * `ReadEventsRequest` from there.
 */

import type { LaneId, PodId, Seq } from '../../../../src/shared/contracts/events';

export interface ReadEventsRequest {
  podId: PodId;
  laneId?: LaneId;
  afterSeq?: Seq;
  /** Clamped to 5000 by main. */
  limit?: number;
  /**
   * NEW. When `true` AND `afterSeq` is absent or `0`, main reads as though
   * `afterSeq` were `latestClearSeq(podId) - 1`, so the first returned event
   * is the Pod's latest `/clear` boundary event itself (subject to `laneId`,
   * which filters as it does today).
   *
   *   - The Pod has no `/clear` boundary: identical to the same request
   *     without the flag.
   *   - `afterSeq > 0`: the flag is ignored; the read is exactly the read
   *     without it.
   *   - `false` or absent: today's behaviour, unchanged.
   *   - `hasMore` keeps its existing meaning (more rows past the last returned
   *     `seq`, under the same lane filter).
   *
   * Errors:
   *   - a present value that is not a boolean answers `INVALID_ARGUMENT`
   *     (`requireReadEventsRequest` in `src/main/ipc/validate.ts`), exactly as
   *     a malformed `afterSeq` does today.
   *   - an unknown `podId` answers `NOT_FOUND`, unchanged.
   *
   * The validator rebuilds the request from known keys, so the flag reaches
   * `PodManager.readEvents` only if `requireReadEventsRequest` copies it.
   */
  fromLatestClear?: boolean;
}
