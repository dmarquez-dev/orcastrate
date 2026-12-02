/**
 * CONTRACT — CLI-added `user` messages after /compact. Frozen at Gate 2.
 *
 * Session 20261202-0224-compact-cli-user-messages. Boundary between T1 (adopts
 * the /compact capture into the corpus) and T2 (the lane router change and its
 * fixture-driven tests), and the persisted event vocabulary T2 adds.
 *
 * DECLARATIONS ONLY. The source-tree home of every runtime value below is
 * named at the value; implementers import from there, never from this file
 * (`.sir/` is not importable).
 *
 * ---------------------------------------------------------------------------
 * §1. The corpus entry T1 delivers and T2 consumes
 * ---------------------------------------------------------------------------
 *
 * File: `tests/fixtures/protocol/07-compact.ndjson`, committed byte-identical
 * to the spec-phase capture (LF only; sha256 of the file
 * 1b09ec6b262327d717197d28b320319176c395f772260dada45defd2fe6ddc5c).
 * Named in `src/shared/contracts/fixture-corpus.md` §1 (additive amendment)
 * and described by one `findings.json` `fixtures[]` entry:
 *
 *   { "file": "07-compact.ndjson", "lines": 20, "turns": 5,
 *     "calvesOpened": 0, "maxDepth": 0, "notes": "<free text>" }
 *
 * `maxDepth` 0 means "no Calf"; the Matriarch is depth 0. T2 reads the file
 * through `tests/router/helpers.ts` (`fixtureLines`, `fixtureMessages`,
 * `replay`) and locates the two CLI-added lines by their flags, never by a
 * hardcoded line number alone.
 *
 * Facts of the capture the routing rule rests on (measured at spec):
 *   line 15  type 'user', parent_tool_use_id null, isSynthetic: true,
 *            isReplay: false, message.content a string (the continuation
 *            summary).
 *   line 16  type 'user', parent_tool_use_id null, isReplay: true, no
 *            isSynthetic key, message.content the string
 *            `<local-command-stdout>Compacted </local-command-stdout>`.
 *   No other `user` line in the capture; no typed prompt is echoed.
 *
 * ---------------------------------------------------------------------------
 * §2. The persisted subtypes T2 adds
 * ---------------------------------------------------------------------------
 *
 * Source-tree home: `src/main/lane/messages.ts`, re-exported from
 * `src/main/lane/index.ts` (the only router module `tests/router/` may
 * import, per `tests/router/hygiene.test.ts`). Neither literal occurs in the
 * installed SDK's `sdk.d.ts` (0 matches at spec), so neither collides with a
 * CLI `system` subtype today.
 */

/** Home: src/main/lane/messages.ts. Stamped for a `user` message with `isSynthetic === true`. */
export declare const SYNTHETIC_USER_MESSAGE_SUBTYPE: 'synthetic_user_message';

/** Home: src/main/lane/messages.ts. Stamped for a `user` message with `isReplay === true` and no `isSynthetic === true`. */
export declare const REPLAYED_USER_MESSAGE_SUBTYPE: 'replayed_user_message';

export type CliUserMessageSubtype =
  | typeof SYNTHETIC_USER_MESSAGE_SUBTYPE
  | typeof REPLAYED_USER_MESSAGE_SUBTYPE;

/**
 * The payload of the event, a `SystemPayload` (`src/shared/contracts/events.ts`)
 * narrowed. Not exported from the source tree as a separate type unless T2
 * chooses to; consumers read it as `SystemPayload`.
 *
 * `data` is `cliData(message)`: every field of the CLI message as received,
 * minus a `subtypeMarker` key if the CLI sent one (so the event can never pose
 * as a conversation-boundary divider). The text lives at
 * `data.message.content`. The event's `raw` is the message as received.
 */
export interface CliUserMessagePayload {
  type: 'system';
  subtype: CliUserMessageSubtype;
  data: unknown;
}

/**
 * ---------------------------------------------------------------------------
 * §3. The routing rule (`LaneRouter.ingest`, `src/shared/contracts/lane-router.ts`)
 * ---------------------------------------------------------------------------
 *
 * Applies to a top-level message with `type === 'user'` ONLY. A message is
 * FLAGGED when `isSynthetic === true` or `isReplay === true` (strict boolean
 * `true`; read from the message's top level, beside `parent_tool_use_id`).
 *
 * R1  An unflagged `user` message routes exactly as at ab5a372: every text
 *     block becomes one `user_message` on its owner lane.
 * R2  A flagged `user` message whose content yields at least one text block
 *     (`readContentBlocks`, so a non-empty string content counts as one)
 *     yields EXACTLY ONE `system` event carrying `CliUserMessagePayload`, in
 *     place of the first text block, and NO `user_message` for any of its text
 *     blocks. Later text blocks of the same message emit nothing further.
 * R3  Subtype: `isSynthetic === true` -> SYNTHETIC_USER_MESSAGE_SUBTYPE,
 *     whatever `isReplay` says; otherwise `isReplay === true` ->
 *     REPLAYED_USER_MESSAGE_SUBTYPE.
 * R4  Lane: the owner lane the message's `parent_tool_use_id` resolves to (the
 *     lane its `user_message` would have gone to), through `emit`, so the
 *     lane_opened-before-use guarantee holds. `null` -> the Matriarch.
 * R5  Every non-text block of a flagged message (`tool_result`, `thinking`,
 *     `tool_use`, `unreadable`) routes exactly as at ab5a372, in block order
 *     relative to the R2 event.
 *
 * ERROR CASES (where implementers diverge):
 * E1  `isSynthetic` / `isReplay` present but not the boolean `true` (`false`,
 *     `'true'`, `1`, `null`, an object) -> unflagged, R1.
 * E2  Both flags `true` -> R3's synthetic subtype; still one event.
 * E3  Flagged, content an empty string or an array with no text block ->
 *     no `system` event; non-text blocks per R5.
 * E4  Flagged, `parent_tool_use_id` names no known lane -> Matriarch (the
 *     router's existing fallback), never dropped.
 * E5  Flagged message carrying a top-level `subtypeMarker` -> stripped from
 *     `data`, kept in `raw`.
 * E6  `ingest` never throws (unchanged contract); no `malformed` is emitted
 *     for a well-formed flagged message.
 *
 * NOT CHANGED: `EventType`, `SystemPayload`, `KNOWN_MESSAGE_TYPES`, the
 * top-level `type` cases of `route`, and `assistant` messages (no flag is read
 * on them). A CLI `system` line whose own subtype equals one of §2's literals
 * is routed as any other `system` subtype (not refused): neither literal
 * renders differently from any other `system` row.
 *
 * CONSUMERS. The renderer reaches these events only as `system` events: hidden
 * by the default 'conversation' filter (`HIDDEN_IN_CONVERSATION`,
 * `src/renderer/src/transcript/transcript-filter.ts`) and drawn as a generic
 * "System: <subtype>" row in 'everything'. No renderer change.
 */
export {};
