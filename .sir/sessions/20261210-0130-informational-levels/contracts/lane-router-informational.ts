// frozen: 20261210-0130-informational-levels, Gate 2
/**
 * CONTRACT 2 — what the lane router stores for a CLI `system` message whose
 * subtype is `informational`, or whose subtype poses as the banner marker.
 *
 * PRODUCER: `routeSystem` in `src/main/lane/lane-router.ts` (T2). No new
 * public operation: the router is still reached only through the existing
 * `LaneRouter.ingest` (`src/shared/contracts/lane-router.ts`), and its
 * signature does not change. What this contract freezes is the OUTPUT for each
 * input class, because the renderer (T3's predicate and fixture, T4's row)
 * builds against exactly that shape.
 *
 * The CLI message is the SDK's `SDKInformationalMessage`
 * (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`, declared after
 * `SDKHookStartedMessage`): `type: 'system'`, `subtype: 'informational'`,
 * `content: string`, `level: 'info' | 'notice' | 'suggestion' | 'warning'`,
 * optional `tool_use_id`, optional `prevent_continuation`, `uuid`,
 * `session_id`. The router validates it; it never trusts it.
 *
 * ORDERING. Inside `routeSystem` the class C check runs with the other
 * refused-subtype checks, before any route that could store a `system` event
 * for the line. Class A is decided before the ordinary `system` route. Every
 * subtype other than `informational` and the marker routes exactly as at base.
 * Routing the same message twice produces equal output (no clock, no entropy:
 * the purity rule).
 */

import type { NewEvent } from '../../../../src/shared/contracts/events';
import type { InformationalBannerPayload } from './informational-banner';

/**
 * INPUT CLASS A — DISPLAYABLE BANNER.
 * `subtype === 'informational'` AND `level` is a string equal to one of
 * `INFORMATIONAL_LEVELS` AND `content` is a string of length > 0
 * (whitespace counts: `' '` is non-empty, as in the `local_command_output`
 * route).
 *
 * OUTPUT: exactly ONE event, and nothing else:
 *   - `type: 'system'`, `laneId` the Matriarch lane, ALWAYS — `tool_use_id`
 *     is kept in `data` and is NOT used to resolve a lane, even when it names
 *     a registered Calf's dispatch;
 *   - `payload` is an `InformationalBannerPayload` (contract 1);
 *   - `raw` is the message object exactly as received: never mutated, never
 *     gains a `subtypeMarker` key;
 *   - `data` is a NEW object (not the message), built from the same
 *     `cliData` the ordinary route uses, so a `subtypeMarker` the CLI sent is
 *     replaced by the router's own;
 *   - it opens, closes, registers or materializes no lane, emits no
 *     `malformed`, no `lane_opened`, no `lane_closed`, and leaves `lanes()`
 *     unchanged. It is pushed the way the `compact_boundary` event is, not
 *     through `emit`, so it never counts as Matriarch text.
 *   - `prevent_continuation` is kept in `data` and not acted on.
 */
export type DisplayableBannerOutput = readonly [
  NewEvent & { type: 'system'; payload: InformationalBannerPayload },
];

/**
 * INPUT CLASS B — NOT DISPLAYABLE.
 * `subtype === 'informational'` and ANY of: `level` is `'info'`; `level` is a
 * string outside the three; `level` is absent or not a string; `content` is
 * absent, empty, or not a string.
 *
 * OUTPUT: exactly as at base — ONE Matriarch `system` event whose
 * `payload.subtype` is `'informational'` and whose `data` is `cliData(message)`:
 * no `subtypeMarker` key in `data` (a CLI-sent one, whatever its value, is
 * stripped as at base), and the marker nowhere in the payload. No other event.
 */
export type NotDisplayableOutput = readonly [
  NewEvent & { type: 'system'; payload: { type: 'system'; subtype: 'informational'; data: unknown } },
];

/**
 * INPUT CLASS C — POSES AS THE MARKER (the error case).
 * A CLI `system` line whose own `subtype` EQUALS `INFORMATIONAL_BANNER_SUBTYPE`
 * exactly.
 *
 * OUTPUT: exactly ONE Matriarch `malformed` event and no `system` event.
 * Its `rawLine` is `safeStringify(message)` and its `parseError` is EXACTLY
 *   `system subtype ${JSON.stringify(INFORMATIONAL_BANNER_SUBTYPE)} is reserved for Orcastrate's informational banner`
 * i.e. the text `system subtype "informational_banner" is reserved for
 * Orcastrate's informational banner`. Never thrown: a malformed line is an
 * expected failure, returned as an event, as the existing refused subtypes
 * (the startup-reconciliation marker, both conversation-boundary markers) are.
 */
export type PosesAsMarkerOutput = readonly [NewEvent & { type: 'malformed' }];

/**
 * INPUT CLASS D — NEAR MISS.
 * A subtype that merely STARTS WITH the marker (`${INFORMATIONAL_BANNER_SUBTYPE}_v2`)
 * is an ordinary CLI subtype: ONE Matriarch `system` event carrying that
 * subtype, exactly as any unknown subtype is routed at base.
 */
export type NearMissOutput = readonly [NewEvent & { type: 'system' }];
