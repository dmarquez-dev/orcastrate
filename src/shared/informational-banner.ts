/**
 * The informational-banner marker, its visible levels and their labels — ONE
 * definition, read by both tsconfig programs (`src/shared/**` is included by
 * `tsconfig.node.json` and `tsconfig.web.json` alike).
 *
 * The lane router stamps the marker on the ONE Matriarch `system` event it
 * produces for a CLI `system` message of subtype `informational` whose level is
 * one of the visible levels below and whose content is a non-empty string. The
 * renderer reads the same marker to draw that event as a banner.
 *
 * Both carriers hold the same marker: `SystemPayload.subtype` and
 * `data.subtypeMarker`. Only the router writes either one; a CLI `system` line
 * whose own subtype equals the marker is refused as `malformed`, and a
 * `subtypeMarker` the CLI sent never survives into stored data.
 *
 * An `info` banner, and a banner at any level not listed below, is never
 * marked.
 *
 * The labels exist so a level is always carried in words as well as colour
 * (frontend discipline, Accessibility floor: "Color is never the only carrier
 * of meaning").
 *
 * WHAT MAY BE IMPORTED HERE: nothing. The module is value-only, performs no
 * I/O and reads no clock or entropy source, which is what lets the lane
 * router's purity test admit it by name.
 */

/** Stamped on both carriers of the event the router produces for a displayable CLI `informational` banner. */
export const INFORMATIONAL_BANNER_SUBTYPE = 'informational_banner' as const;

/**
 * The visible levels, exactly these three, in this order: `notice`,
 * `suggestion`, `warning`. `info` is not a member.
 */
export const INFORMATIONAL_LEVELS = ['notice', 'suggestion', 'warning'] as const;

/** One of the three visible levels. Derived from the tuple, never re-listed. */
export type InformationalLevel = (typeof INFORMATIONAL_LEVELS)[number];

/**
 * EXACT TEXT of each level's label, rendered verbatim: `Notice`, `Suggestion`,
 * `Warning`. Typed by the level union, so an added or removed level fails to
 * compile here.
 */
export const INFORMATIONAL_LEVEL_LABELS: Readonly<Record<InformationalLevel, string>> = {
  notice: 'Notice',
  suggestion: 'Suggestion',
  warning: 'Warning',
};

/**
 * The payload of the stored banner event: `type: 'system'`, on the Matriarch
 * lane.
 *
 * `subtype === data.subtypeMarker === INFORMATIONAL_BANNER_SUBTYPE`. `data` is
 * a NEW object holding every field of the CLI message (with any
 * `subtypeMarker` the CLI itself sent removed) PLUS the router's own
 * `subtypeMarker`. So `data.subtype` is the CLI's own subtype word,
 * `data.level` one of the three visible levels, `data.content` a non-empty
 * string, and `tool_use_id`, `prevent_continuation`, `uuid` and `session_id`
 * are present exactly when the CLI sent them.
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
