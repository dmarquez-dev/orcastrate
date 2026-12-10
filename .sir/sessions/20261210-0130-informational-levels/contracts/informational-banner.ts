// frozen: 20261210-0130-informational-levels, Gate 2
/**
 * CONTRACT 1 — the shared informational-banner module.
 *
 * SOURCE-TREE HOME: `src/shared/informational-banner.ts`, owned by T1. Every
 * consumer imports that file (main: the relative specifier
 * `'../../shared/informational-banner'`; renderer: `'@shared/informational-banner'`).
 * Nothing below is ever re-declared anywhere else.
 *
 * WHAT THE MODULE IS. One definition, read by both tsconfig programs
 * (`src/shared/**` is in `tsconfig.node.json` and `tsconfig.web.json`), of:
 *   - the marker the lane router stamps on a `system`/`informational` banner it
 *     routes for display;
 *   - the three visible levels, in this order;
 *   - each level's label.
 *
 * RULES THE MODULE OBEYS.
 *   - It has NO import statement of any kind (no `import`, no `import type`, no
 *     `export … from`, no `require`, no dynamic `import(`). It performs no I/O
 *     and reads no clock or entropy source. That is what lets
 *     `src/main/lane/purity.test.ts` admit it by name in
 *     `PERMITTED_SHARED_MODULES`.
 *   - It exports exactly the five names declared below and nothing else.
 *   - In its code, each of these seven quoted literals occurs exactly once:
 *     the marker value, the three level values, the three label values. Its
 *     docblocks name them in backticks only, never inside quotes.
 *   - It declares no value holding the CLI's own subtype word for the message
 *     (the `informational` subtype): the word appears once, as the type of
 *     `data.subtype` in `InformationalBannerPayload` below, and nowhere else.
 *     That word is CLI vocabulary, read as a value only by the router, exactly
 *     as `compact_boundary` is.
 *
 * SINGLE-DEFINITION RULE (enforced by T5's guard,
 * `tests/unit/shared/informational-banner-single-definition.test.ts`).
 * No file in `src`, `tests` or `probe` other than the module declares the
 * marker, and none carries it as a quoted literal in CODE (comments are
 * prose and are not scanned), except the files on that guard's exemption
 * list. The exemption list is exactly:
 *   - `src/renderer/src/transcript/transcript-filter.test.ts` — T3 places the
 *     marker's VALUE PIN there (the marker is written into the durable event
 *     record, so a test reading the const on both sides would compare a value
 *     to itself) and its near-miss literals.
 * Every other test reads the const, and builds a near miss from it
 * (`${INFORMATIONAL_BANNER_SUBTYPE}_v2`), never from a literal.
 */

/**
 * Stamped by the lane router on BOTH carriers of the one Matriarch `system`
 * event it produces for a displayable CLI banner: `SystemPayload.subtype` and
 * `data.subtypeMarker`. EXACT VALUE: `informational_banner`.
 *
 * Declared in the source as
 *   `export const INFORMATIONAL_BANNER_SUBTYPE = <the value> as const;`
 */
export declare const INFORMATIONAL_BANNER_SUBTYPE: 'informational_banner';

/**
 * The visible levels, exactly these three, in this order. `info` is NOT a
 * member: an `info` banner, and any level not listed here, is never marked.
 *
 * Declared in the source as a readonly tuple with `as const`.
 */
export declare const INFORMATIONAL_LEVELS: readonly ['notice', 'suggestion', 'warning'];

/** One of the three visible levels. Derived from the tuple, never re-listed. */
export type InformationalLevel = (typeof INFORMATIONAL_LEVELS)[number];

/**
 * Each level's label, in words, exactly: `notice` -> `Notice`,
 * `suggestion` -> `Suggestion`, `warning` -> `Warning`. The level is always
 * carried in words as well as colour.
 *
 * Declared in the source as an object literal whose keys are unquoted
 * identifiers, typed `Readonly<Record<InformationalLevel, string>>`, so an
 * added or removed level fails to compile here.
 */
export declare const INFORMATIONAL_LEVEL_LABELS: Readonly<Record<InformationalLevel, string>>;

/**
 * The payload of the stored banner event, as the router produces it.
 * `type: 'system'`, on the Matriarch lane.
 *
 * `subtype === data.subtypeMarker === INFORMATIONAL_BANNER_SUBTYPE`.
 * `data` is a NEW object holding every field of the CLI message (with any
 * `subtypeMarker` the CLI itself sent removed) PLUS the router's own
 * `subtypeMarker`. So `data.subtype` is the CLI's own `'informational'`,
 * `data.level` one of the three, `data.content` a non-empty string, and
 * `tool_use_id`, `prevent_continuation`, `uuid` and `session_id` are present
 * exactly when the CLI sent them.
 */
export interface InformationalBannerPayload {
  type: 'system';
  subtype: typeof INFORMATIONAL_BANNER_SUBTYPE;
  data: {
    subtypeMarker: typeof INFORMATIONAL_BANNER_SUBTYPE;
    subtype: 'informational';
    level: InformationalLevel;
    content: string;
  } & Record<string, unknown>;
}
