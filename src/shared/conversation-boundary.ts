/**
 * The conversation-boundary markers and their divider copy — ONE definition,
 * read by both tsconfig programs (`src/shared/**` is included by
 * `tsconfig.node.json` and `tsconfig.web.json` alike).
 *
 * The lane router stamps a marker on the ONE Matriarch `system` event it
 * produces for a conversation boundary: the SDK's top-level
 * `conversation_reset` message (/clear) and an SDK `system` message whose
 * subtype is `compact_boundary` (/compact, manual or automatic). The renderer
 * reads the same markers to draw a divider in the transcript instead of an
 * ordinary system line.
 *
 * Both carriers hold the same marker: `SystemPayload.subtype` and
 * `data.subtypeMarker`. Only the router writes either one; a CLI `system` line
 * whose own subtype equals a marker is refused as `malformed`, and a
 * `subtypeMarker` the CLI sent never survives into stored data.
 *
 * WHAT MAY BE IMPORTED HERE: nothing. The module is value-only, performs no
 * I/O and reads no clock, which is what lets the lane router's purity test
 * admit it by name.
 */

/** Stamped on the event the router produces for the SDK's top-level `conversation_reset` (/clear). */
export const CONVERSATION_CLEARED_SUBTYPE = 'conversation_cleared' as const;

/** Stamped on the event the router produces for an SDK `system` message with subtype `compact_boundary` (/compact, manual or auto). */
export const CONVERSATION_COMPACTED_SUBTYPE = 'conversation_compacted' as const;

export type ConversationBoundarySubtype =
  | typeof CONVERSATION_CLEARED_SUBTYPE
  | typeof CONVERSATION_COMPACTED_SUBTYPE;

/** EXACT TEXT of the transcript divider for a cleared conversation, rendered verbatim. */
export const CONVERSATION_CLEARED_DIVIDER = 'Conversation cleared' as const;

/** EXACT TEXT of the transcript divider for a compacted conversation, rendered verbatim. */
export const CONVERSATION_COMPACTED_DIVIDER = 'Conversation compacted' as const;

/**
 * The payload of the stored boundary event: `type: 'system'`, `laneId` the
 * Matriarch lane. The event's `raw`, as the router produces it, is the CLI
 * message exactly as received (never mutated; it gains no `subtypeMarker`
 * key); the store does not keep `raw`, so it travels only on the live event.
 *
 * `payload.subtype === data.subtypeMarker`. `data` is every field of the CLI
 * message PLUS `subtypeMarker`, built as a NEW object; a `subtypeMarker` the
 * CLI sent is replaced by the router's own.
 *
 *   conversation_reset            -> subtype CONVERSATION_CLEARED_SUBTYPE;
 *                                    data keeps `type`, `new_conversation_id`,
 *                                    `uuid`, `session_id`.
 *   system / compact_boundary     -> subtype CONVERSATION_COMPACTED_SUBTYPE;
 *                                    data keeps `type`, `subtype`
 *                                    ('compact_boundary'), `compact_metadata`,
 *                                    `uuid`, `session_id`.
 *
 * Exactly one event per such message. It never opens, closes, registers or
 * materializes a lane, never emits `malformed`, and leaves `lanes()` unchanged.
 */
export interface ConversationBoundaryPayload {
  type: 'system';
  subtype: ConversationBoundarySubtype;
  data: { subtypeMarker: ConversationBoundarySubtype } & Record<string, unknown>;
}
