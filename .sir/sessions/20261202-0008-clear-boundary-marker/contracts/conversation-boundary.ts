// frozen: 20261202-0008-clear-boundary-marker, Gate 2
//
// The conversation-boundary marker: the interface between T1 (shared module +
// lane router), T2 (renderer filter + divider) and T3 (single-definition guard).
//
// SOURCE-TREE HOME. Every declaration in sections 1-3 (the four constants and
// the two types) is declared, once, in `src/shared/conversation-boundary.ts`,
// owned by T1. Consumers import THAT
// file (`../../shared/conversation-boundary` from `src/main/lane`,
// `@shared/conversation-boundary` from the renderer). Nothing imports this
// contract, and no shipped file cites it.
//
// The module is value-only: it has no import statement at all, performs no
// I/O, and reads no clock, so `src/main/lane/purity.test.ts` may admit it to
// PERMITTED_SHARED_MODULES.

// ---------------------------------------------------------------------------
// 1. Markers (`SystemPayload.subtype` and `data.subtypeMarker`)
// ---------------------------------------------------------------------------

/** Stamped on the event the router produces for the SDK's top-level `conversation_reset` (/clear). */
export declare const CONVERSATION_CLEARED_SUBTYPE: 'conversation_cleared';

/** Stamped on the event the router produces for an SDK `system` message with subtype `compact_boundary` (/compact, manual or auto). */
export declare const CONVERSATION_COMPACTED_SUBTYPE: 'conversation_compacted';

export type ConversationBoundarySubtype =
  | typeof CONVERSATION_CLEARED_SUBTYPE
  | typeof CONVERSATION_COMPACTED_SUBTYPE;

// ---------------------------------------------------------------------------
// 2. Divider copy (rendered verbatim, settled at Gate 1)
// ---------------------------------------------------------------------------

export declare const CONVERSATION_CLEARED_DIVIDER: 'Conversation cleared';
export declare const CONVERSATION_COMPACTED_DIVIDER: 'Conversation compacted';

// ---------------------------------------------------------------------------
// 3. The stored event the router produces (T1 produces, T2 consumes)
// ---------------------------------------------------------------------------

/**
 * `NewEvent` for a boundary: `type: 'system'`, `laneId` the Matriarch lane,
 * `raw` the CLI message exactly as received (never mutated; it gains no
 * `subtypeMarker` key).
 *
 * BOTH CARRIERS hold the SAME marker: `payload.subtype === data.subtypeMarker`.
 * `data` is every field of the CLI message (as `cliData` returns it) PLUS
 * `subtypeMarker`, built as a NEW object. A `subtypeMarker` the CLI sent is
 * never what is stored: the router's own marker replaces it.
 *
 *   conversation_reset            -> subtype CONVERSATION_CLEARED_SUBTYPE;
 *                                    data keeps `type`, `new_conversation_id`,
 *                                    `uuid`, `session_id`.
 *   system / compact_boundary     -> subtype CONVERSATION_COMPACTED_SUBTYPE;
 *                                    data keeps `type`, `subtype`
 *                                    ('compact_boundary'), `compact_metadata`,
 *                                    `uuid`, `session_id`.
 *
 * ORDERING: exactly ONE event per such message. It never opens, closes,
 * registers or materializes a lane, never emits `malformed`, and leaves
 * `lanes()` unchanged. A `compact_boundary` is routed to the Matriarch lane
 * whatever else it carries.
 */
export interface ConversationBoundaryPayload {
  type: 'system';
  subtype: ConversationBoundarySubtype;
  data: { subtypeMarker: ConversationBoundarySubtype } & Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// 4. Error cases (T1)
// ---------------------------------------------------------------------------

/**
 * A CLI `system` line whose `subtype` EQUALS either marker is refused: ONE
 * `malformed` event on the Matriarch lane, `rawLine` the message
 * `safeStringify`d, and
 *
 *   parseError === `system subtype ${safeStringify(subtype)} is reserved for Orcastrate's conversation-boundary divider`
 *
 * (e.g. `system subtype "conversation_cleared" is reserved for Orcastrate's
 * conversation-boundary divider`). No `system` event is produced for it.
 * A subtype that merely starts with a marker (e.g. `conversation_cleared_v2`)
 * is NOT refused; it is an ordinary CLI subtype.
 *
 * A CLI `subtypeMarker` key on any route other than the two boundary routes is
 * dropped by `cliData` exactly as before, whatever its value, including either
 * boundary marker.
 *
 * (Error cases only: nothing here is a declaration another task imports.)
 */
