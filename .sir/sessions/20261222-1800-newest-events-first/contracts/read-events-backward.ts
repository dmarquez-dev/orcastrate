// frozen: 20261222-1800-newest-events-first, Gate 2
/**
 * CONTRACT C1 - backward reads on `events.read`
 * Defined by T1 (backend). Consumed by T3 (frontend, `loadMoreEvents` in
 * `src/renderer/src/state/store.ts`).
 *
 * Source home: `src/shared/contracts/ipc.ts`, as two new optional members of
 * the existing `ReadEventsRequest` interface and a reworded docblock on
 * `ReadEventsResponse.hasMore` (T1 owns that file). Consumers import
 * `ReadEventsRequest` and `ReadEventsResponse` from there, never from here.
 *
 * ---------------------------------------------------------------------------
 * THE RANGE. Every read, in either direction, names a range R of the Pod's
 * stored events:
 *
 *   - rows of `podId`, and of `laneId` only when `laneId` is present;
 *   - seq > L, where L is `afterSeq` when it is present and > 0; otherwise,
 *     when `fromLatestClear === true` and the Pod has a `/clear` boundary at
 *     seq c, L is c - 1 (so c itself is in R); otherwise there is no lower
 *     bound. The `fromLatestClear` rule is unchanged: it applies only when
 *     `afterSeq` is absent or 0, whatever `beforeSeq` and `fromNewest` say;
 *   - seq < `beforeSeq` when `beforeSeq` is present; otherwise no upper bound.
 *
 * THE PAGE. `limit` (clamped to 5000 by main, default 500) rows of R:
 *
 *   - `fromNewest` absent or `false`: the `limit` LOWEST-seq rows of R;
 *   - `fromNewest === true`: the `limit` HIGHEST-seq rows of R.
 *
 * Either way `events` is strictly ascending by `seq`. A page is never returned
 * newest-first.
 *
 * `hasMore`:
 *
 *   - `false` whenever `events` is empty;
 *   - `fromNewest` absent or `false`: R holds a row with seq greater than the
 *     last returned seq (so a forward read bounded by `beforeSeq` never reports
 *     a row at or above `beforeSeq`);
 *   - `fromNewest === true`: R holds a row with seq less than the first
 *     returned seq (so a backward read under `fromLatestClear` never reports a
 *     row below the boundary).
 *
 * BACKWARD COMPATIBILITY. A request carrying neither `beforeSeq` nor
 * `fromNewest` (or `fromNewest: false`) is answered exactly as before this
 * contract. The forward `afterSeq` read stays.
 *
 * ERRORS (all through `requireReadEventsRequest` in
 * `src/main/ipc/validate.ts`, which rebuilds the request from known keys and so
 * must copy both new keys, or neither reaches `PodManager.readEvents`):
 *
 *   - `beforeSeq` present and not a positive integer (0, a negative number, a
 *     non-integer, or a non-number) answers `INVALID_ARGUMENT`;
 *   - `fromNewest` present and not a boolean answers `INVALID_ARGUMENT`, as a
 *     non-boolean `fromLatestClear` does;
 *   - an unknown `podId` answers `NOT_FOUND`, unchanged;
 *   - no combination of valid keys is refused. An empty range (for example
 *     `afterSeq >= beforeSeq - 1`) answers `{ events: [], hasMore: false }`.
 *
 * ORDERING AND IDEMPOTENCY. A read writes nothing and may be repeated. The page
 * and its `hasMore` are computed in one synchronous call on main's thread, so
 * no append lands between them.
 *
 * ---------------------------------------------------------------------------
 * THE CONSUMER'S PROTOCOL (T3, `loadMoreEvents`):
 *
 *   - Every request the renderer's backfill issues carries
 *     `fromLatestClear: true` and `fromNewest: true`, and none carries
 *     `afterSeq`.
 *   - The first request for a Pod, made before any page has returned an
 *     event, carries no `beforeSeq` key: `{ podId, limit, fromLatestClear:
 *     true, fromNewest: true }`. It is the activation read, so activation opens
 *     on the newest page.
 *   - Each later request carries `beforeSeq` equal to the LOWEST seq any
 *     successful page has returned for that Pod. A live `podEvent` push never
 *     moves that cursor.
 *   - Exhaustion is a returned page with `hasMore === false`, nothing else. A
 *     call after a failed read re-issues the identical request.
 */

import type { LaneId, NormalizedEvent, PodId, Seq } from '../../../../src/shared/contracts/events';

export interface ReadEventsRequest {
  podId: PodId;
  laneId?: LaneId;
  /** Exclusive lower bound of R. A non-negative integer. Unchanged. */
  afterSeq?: Seq;
  /**
   * NEW. Exclusive upper bound of R: only rows with seq < `beforeSeq`. A
   * positive integer. Omit for no upper bound.
   */
  beforeSeq?: Seq;
  /** Clamped to 5000 by main. Unchanged. */
  limit?: number;
  /** Raises the lower bound to the latest `/clear` boundary, as above. Unchanged. */
  fromLatestClear?: boolean;
  /**
   * NEW. `true` cuts the page from the newest end of R (its highest-seq rows);
   * absent or `false` cuts it from the oldest end, as before. The page is
   * ascending by `seq` either way.
   */
  fromNewest?: boolean;
}

export interface ReadEventsResponse {
  /** Strictly ascending by `seq`. */
  events: NormalizedEvent[];
  /**
   * REWORDED. True when R holds a row beyond the page on the side it was cut
   * away from: above the last returned seq for a page cut from the oldest end,
   * below the first returned seq for a page cut from the newest end. False for
   * an empty page.
   */
  hasMore: boolean;
}
