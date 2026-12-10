// frozen: 20261210-0130-informational-levels, Gate 2
/**
 * CONTRACT 3 — the renderer's one decision about informational banners, and
 * the test fixture that builds a router-shaped banner event.
 *
 * SOURCE-TREE HOMES (both owned by T3):
 *   - `informationalBannerOf` and `InformationalBanner`:
 *     `src/renderer/src/transcript/transcript-filter.ts`, exported, and
 *     re-exported from `src/renderer/src/transcript/index.ts` beside
 *     `conversationBoundaryOf`.
 *   - `makeInformationalBannerEvent`:
 *     `src/renderer/src/transcript/test-fixtures.ts`.
 * CONSUMERS: `isHiddenInConversation` (same file) and `TranscriptEventItem`'s
 * `system` case (T4), which imports from `./transcript-filter`; T4's tests
 * import the fixture. Neither consumer re-derives the decision.
 *
 * FILTER (T3). `isHiddenInConversation` gains a FOURTH exemption, one
 * statement of its own, `if (informationalBannerOf(event.payload) !== null)
 * return false;`, beside the three that exist, never folded into them with
 * `||`. In `'conversation'` mode, then, among `system` events that are neither
 * the startup-reconciliation notice nor a conversation boundary, exactly the
 * ones `informationalBannerOf` accepts are shown. `'everything'` mode is
 * unchanged. `system` stays wholly in `PLUMBING_EVENT_TYPES`.
 *
 * ROW (T4). `TranscriptEventItem`'s `system` case asks `informationalBannerOf`
 * FIRST, then `conversationBoundaryOf`, then falls to the generic row, which is
 * unchanged. So `payload.subtype` answers across both predicates: an event
 * whose subtype is a boundary marker is never a banner (rule 2b), and one whose
 * subtype is the banner marker is a banner whatever its data carrier says.
 */

import type { NormalizedEvent, Seq } from '../../../../src/shared/contracts/events';
import type { InformationalLevel } from './informational-banner';

/** What a banner row shows. A NEW object per call; never the stored data. */
export interface InformationalBanner {
  readonly level: InformationalLevel;
  readonly content: string;
}

/**
 * Whether `payload` is an informational banner the lane router marked, and if
 * so its level and content; `null` otherwise. PURE and TOTAL: never throws,
 * never mutates `payload`, for any input including `data` of any type.
 *
 * DECISION, in this order:
 *   1. `payload.type !== 'system'` -> `null`.
 *   2. MARKED? — exact string equality only; a subtype that merely starts with
 *      the marker is not it.
 *      a. `payload.subtype === INFORMATIONAL_BANNER_SUBTYPE` -> marked,
 *         whatever `data.subtypeMarker` holds (the subtype carrier answers).
 *      b. else, if `payload.subtype` equals another Orcastrate marker —
 *         `CONVERSATION_CLEARED_SUBTYPE`, `CONVERSATION_COMPACTED_SUBTYPE` or
 *         `STARTUP_RECONCILIATION_SUBTYPE` — -> `null`, whatever
 *         `data.subtypeMarker` holds (the subtype carrier answers).
 *      c. else marked iff `data` is a non-null object whose own
 *         `subtypeMarker === INFORMATIONAL_BANNER_SUBTYPE` (either carrier is
 *         enough, because requiring both would let a one-sided producer change
 *         silently hide the row).
 *   3. Not marked -> `null`.
 *   4. Marked: `data` must be a non-null object with `data.level` a string
 *      equal to one of `INFORMATIONAL_LEVELS` and `data.content` a string of
 *      length > 0; otherwise `null`. The level is read ONLY after the marker
 *      matched: the CLI's own words (`informational`, a level) never decide
 *      anything on their own, so an unmarked event carrying them is `null`.
 *   5. -> `{ level, content }`.
 *
 * WHY THE FILTER MAY READ IT: the marker is written only by Orcastrate's lane
 * router, whose CLI-borne copies are refused (`routeSystem`) or stripped
 * (`cliData`), so it cannot change without this repository changing it.
 */
export declare function informationalBannerOf(
  payload: NormalizedEvent['payload'],
): InformationalBanner | null;

/**
 * TEST SEAM (T3 writes it, T4 consumes it). A `NormalizedEvent` exactly as the
 * router stores a class-A banner: `type: 'system'`, both carriers holding the
 * marker read from its single definition (never spelled out), `data` holding
 * `type: 'system'`, `subtype: 'informational'`, `level`, `content`,
 * `uuid: 'informational-uuid-<seq>'` and `session_id: 'session-1'`.
 * Its payload is TYPED AS `InformationalBannerPayload` (contract 1), so a
 * change to what the router promises breaks this fixture at compile time.
 * `overrides` is spread over the event last, as in
 * `makeConversationBoundaryEvent`.
 */
export declare function makeInformationalBannerEvent(
  seq: Seq,
  level: InformationalLevel,
  content: string,
  overrides?: Partial<NormalizedEvent>,
): NormalizedEvent;
