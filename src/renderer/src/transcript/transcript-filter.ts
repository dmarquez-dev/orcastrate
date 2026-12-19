/**
 * The transcript noise filter.
 *
 * A RENDER FILTER and nothing else. Routing, storage, `highWaterSeq` and
 * `unreadEventCount` are all untouched: a hidden event still arrived, still
 * persisted, and still counts as unread, or a user would clear a badge by
 * toggling a filter.
 *
 * The evidence this is sized against: the 2026-08-20 first run stored 109
 * events in one Pod, 53 of them `system`, against 11 `assistant_text`.
 */

import {
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
  type ConversationBoundarySubtype,
} from '@shared/conversation-boundary';
import type { EventType, NormalizedEvent } from '@shared/contracts/events';
import {
  INFORMATIONAL_BANNER_SUBTYPE,
  INFORMATIONAL_LEVELS,
  type InformationalLevel,
} from '@shared/informational-banner';
import { STARTUP_RECONCILIATION_SUBTYPE } from '@shared/startup-reconciliation-notice';

// ---------------------------------------------------------------------------
// 1. The three sets. Exhaustive over `EventType`, PROVED BELOW.
// ---------------------------------------------------------------------------

/*
 * WHY EACH SET IS DECLARED TWICE.
 *
 * The frozen contract annotates every one of the three as `readonly
 * EventType[]`, and that annotation WIDENS the element type: with it,
 * `(typeof CONVERSATION_EVENT_TYPES)[number]` is `EventType`, so the
 * `Exclude` below collapses to `never` no matter what the arrays actually
 * contain and the guard proves nothing. That is the same class of inert guard
 * that `_UncoveredAtSchemaHead` in `src/main/store/schema.ts` used to be
 * (before it was routed through `_AssertNever`), arriving by a different
 * route.
 *
 * So the literal tuple is bound to a module-private const first — the
 * `as const satisfies readonly EventType[]` spelling `schema.ts` already uses
 * for its pinned migration lists — and the EXPORTED name carries the
 * contract's declared type verbatim. Consumers see exactly the contract's
 * type (so `CONVERSATION_EVENT_TYPES.includes(someEventType)` still
 * type-checks); the guard sees the literals.
 */

const CONVERSATION = [
  'user_message',
  'assistant_text',
  'tool_use',
  'tool_result',
] as const satisfies readonly EventType[];

const DIAGNOSTIC = ['error', 'malformed'] as const satisfies readonly EventType[];

const PLUMBING = [
  'thinking',
  'system',
  'lane_opened',
  'lane_closed',
  'permission_request',
  'permission_decision',
] as const satisfies readonly EventType[];

/**
 * The conversation. Visible in both filter states.
 *
 * `tool_use` is here rather than in the plumbing set because it is where the
 * inline dispatch card renders — filtering it would strip the
 * causality the card exists to preserve.
 *
 * AMENDED 2026-08-21:
 * `permission_request` and `permission_decision` LEFT this set for the plumbing
 * set, taking it from six members to four. THE USER'S REASON: a permission
 * raises a real confirmation prompt — the permission card, in the pane's own
 * `permissionSlot`, which they must answer before the turn continues. The
 * transcript row beside it is a second copy of something they have already been
 * made to look at.
 */
export const CONVERSATION_EVENT_TYPES: readonly EventType[] = CONVERSATION;

/**
 * DIAGNOSTICS. Visible in both filter states, and NOT members of the plumbing
 * set. A diagnostic the user cannot see without first knowing to go looking
 * for it is a silent drop in every way that matters to the person using the
 * app, whatever the code does.
 */
export const DIAGNOSTIC_EVENT_TYPES: readonly EventType[] = DIAGNOSTIC;

/**
 * PLUMBING. Hidden by default, revealed by the toggle.
 *
 * `system` is the measured problem. `thinking` is model internals rather than
 * what the model said. `lane_opened` / `lane_closed` are lane bookkeeping the
 * rail already reports, with the lane's status, where the user is already
 * looking.
 *
 * THAT JUSTIFICATION HAS A LIMIT, AND `isDeliberateStopNotice` IS WHERE IT
 * ENDS. It holds for `lane_opened`, and for a `lane_closed` reading `done` or
 * `orphaned`: a Calf finishing its own work happens dozens of times a session,
 * and an orphaned lane is a recovery state the startup-reconciliation notice
 * already explains in words. It FAILS for a deliberate stop, because the rail
 * reports a STATUS and the user's question is about an EVENT — "I pressed
 * Stop; did anything happen?" A rail row that reads Stopped is the same shape
 * whether the stop landed a second ago or was already true when the window
 * opened, so it cannot answer that question, and the transcript is the only
 * place that can. So `lane_closed` STAYS in this set, wholly and in place, and
 * the one payload that reports a deliberate stop, whichever of its sources
 * wrote it, is exempted by the predicate instead. See `isDeliberateStopNotice`.
 *
 * `permission_request` / `permission_decision` JOINED THIS SET on 2026-08-21.
 * THEY MOVE, THEY ARE NOT DROPPED: every member of the frozen `EventType`
 * union must stay RENDERABLE, and both still render through
 * `TranscriptEventItem`'s existing cases, revealed by the toggle at their
 * original `seq` position, interleaved. NOTHING WAS DELETED FROM
 * `TranscriptEventItem`, and THE PERMISSION CARD IS UNAFFECTED — hiding the
 * transcript ROW does not hide the PROMPT.
 */
export const PLUMBING_EVENT_TYPES: readonly EventType[] = PLUMBING;

/**
 * Every `EventType` not claimed by exactly one of the three sets.
 *
 * EXHAUSTIVENESS IS A COMPILE-TIME PROPERTY, NOT A COUNT.
 */
type _UnpartitionedEventType = Exclude<
  EventType,
  (typeof CONVERSATION)[number] | (typeof DIAGNOSTIC)[number] | (typeof PLUMBING)[number]
>;

/**
 * The guard that actually fires.
 *
 * SPELLED AS A GENERIC CONSTRAINT ON PURPOSE, and NOT as
 * `const x: _Unpartitioned[] = []`. An empty array literal is assignable to
 * ANY array type, so the array form is satisfied vacuously and never fails —
 * which is how `_UncoveredAtSchemaHead` in `src/main/store/schema.ts` was
 * once spelled, until a probe proved by experiment that
 * it did not fire (it has since been routed through `_AssertNever` there
 * too). Routing the `Exclude` through `T extends never`
 * leaves no value to be vacuously empty: a non-`never` argument is rejected at
 * the type level.
 *
 * A thirteenth `EventType` must break `typecheck:web` HERE.
 */
type _AssertNever<T extends never> = T;
export type _EventTypesArePartitioned = _AssertNever<_UnpartitionedEventType>;

/**
 * And the other direction: no type may appear in TWO sets. `Extract` of any
 * pair must be `never`, or an event would be both conversation and plumbing
 * and the "partition" would only be a cover.
 */
export type _EventTypeSetsAreDisjoint = _AssertNever<
  | Extract<(typeof CONVERSATION)[number], (typeof DIAGNOSTIC)[number] | (typeof PLUMBING)[number]>
  | Extract<(typeof DIAGNOSTIC)[number], (typeof PLUMBING)[number]>
>;

/*
 * THIS GUARD WAS SEEN TO FIRE, not assumed to. Probe run 2026-08-20, in this
 * file, against a local `EventType | 'thirteenth_event_type'`:
 *
 *   _AssertNever<Exclude<_Local, ...>>   ->  TS2344: Type
 *     '"thirteenth_event_type"' does not satisfy the constraint 'never'.
 *   const x: Exclude<_Local, ...>[] = [] ->  NO ERROR AT ALL.
 *
 * The second line is the spelling `_UncoveredAtSchemaHead` in
 * `src/main/store/schema.ts` had at the time. It is why this file does not
 * use it.
 *
 * RE-PROVED 2026-08-21, BECAUSE THE TUPLE CONTENTS CHANGED. A guard that held
 * over a 6/2/4 partition is not thereby known to hold over a 4/2/6 one, and a
 * guard nobody watched fire is the defect class this project has now shipped
 * three times. Three throwaway probes, `tsc --noEmit --strict --ignoreConfig`,
 * over copies of this exact region with the CURRENT tuples:
 *
 *   A. 13-member local union       -> TS2344: Type '"thirteenth_event_type"'
 *                                    does not satisfy the constraint 'never'.
 *                                    (raised by `_EventTypesArePartitioned`)
 *   B. `tool_use` in TWO sets,
 *      union fully covered         -> TS2344: Type '"tool_use"' does not
 *                                    satisfy the constraint 'never', raised by
 *                                    `_EventTypeSetsAreDisjoint` ALONE. The
 *                                    cover guard stayed silent. COVER IS NOT A
 *                                    PARTITION.
 *   C. `const x: _Unpartitioned[] = []`
 *      over probe A's union        -> exit 0, NO ERROR AT ALL.
 */

// ---------------------------------------------------------------------------
// 2. The filter
// ---------------------------------------------------------------------------

/**
 * Which events a pane is currently rendering.
 *
 *   'conversation' — the default. Renders the conversation, the diagnostics,
 *                    the startup-reconciliation notice (see
 *                    `isStartupReconciliationNotice`), the deliberate-stop
 *                    notice (see `isDeliberateStopNotice`), the
 *                    conversation-boundary divider for /clear and /compact
 *                    (see `conversationBoundaryOf`) and the informational
 *                    banner (see `informationalBannerOf`). Those last FOUR are
 *                    payload-scoped exemptions, not whole types: `system` and
 *                    `lane_closed` are otherwise hidden here.
 *   'everything'   — renders all twelve types. Identical to today's behaviour.
 */
export type TranscriptFilterMode = 'conversation' | 'everything';

export const DEFAULT_TRANSCRIPT_FILTER: TranscriptFilterMode = 'conversation';

/**
 * The hidden set, as a Set for O(1) membership. Keyed on the event TYPE.
 * Subtypes are the CLI's vocabulary and it changes them; a filter keyed on one
 * of those would rot silently. The blanket rule stands for every subtype the
 * CLI owns, and none of the four exemptions below keys on one: the first reads
 * a marker Orcastrate's own boot sweep writes, the second reads
 * `LaneStatus`, a `CHECK`-constrained column in this repository's own schema,
 * the third reads a marker Orcastrate's own lane router writes, and the fourth
 * reads another marker that same router writes. The third is close to the
 * line, because it marks something the CLI reports (`conversation_reset` on
 * /clear, a `compact_boundary` subtype on /compact) — and it still keys on none
 * of the CLI's words: a bare `conversation_reset` or `compact_boundary` subtype
 * is hidden like any other. The fourth is closer still, because after its
 * marker matches it reads the CLI's own `level` and `content` to draw the
 * banner. It reads them ONLY after that marker matched, so the CLI's words
 * never decide anything on their own: a bare `informational` subtype is hidden
 * like any other, whatever its level. The rule is not "look at no payload ever"
 * — it is "never key on a vocabulary someone else can change under us", and
 * every one of the four honours it.
 */
const HIDDEN_IN_CONVERSATION: ReadonlySet<EventType> = new Set<EventType>(PLUMBING);

/**
 * `SystemPayload.subtype` and `StartupReconciliationData.subtypeMarker` for the
 * startup-reconciliation notice.
 *
 * RE-EXPORTED, NOT DECLARED. This used to be a deliberate copy of the
 * producer's const, justified by `tsconfig.web.json` including only
 * `src/renderer/src/**` and `src/shared/**`. The justification was sound and
 * the copy still had to go: no test in this program ever read the producer, so
 * a rename there left every renderer suite green while the notice went back to
 * being hidden by the default filter. The marker now has a single definition
 * under `src/shared/**`, which BOTH tsconfig programs include, so the filter
 * reads the very binding the boot sweep writes.
 *
 * Imported through the `@shared/*` path mapping, which `tsconfig.web.json`
 * declares — the main-process side of the same module takes the relative
 * specifier instead, because `tsconfig.node.json` declares no `paths`.
 */
export { STARTUP_RECONCILIATION_SUBTYPE };

/**
 * ONE OF THE PLACES FILTERING LOOKS AT `payload` CONTENTS — the others are
 * `isDeliberateStopNotice`, added 2026-08-26, `conversationBoundaryOf`, which
 * reads a marker the lane router writes, and `informationalBannerOf`, which
 * reads another marker the lane router writes. THE FIRST TWO DIFFER IN KIND,
 * and the difference is the whole of why each is permissible: THIS one reads a
 * MARKER WRITTEN BY ORCASTRATE'S OWN BOOT SWEEP, a string with one producer in
 * this repository; the stop notice reads a SCHEMA-CONSTRAINED ENUM, a
 * `CHECK`-constrained `LaneStatus` column this repository defines. None of the
 * four keys on a subtype the CLI owns, which is the only thing the blanket
 * rule forbids.
 *
 * AMENDED 2026-08-20 BY USER DECISION. A `system` event bearing
 * the `startup_reconciliation` marker is treated as DIAGNOSTIC and is visible
 * in BOTH modes, exactly as `error` and `malformed` are.
 *
 * WHY THIS ONE IS PERMISSIBLE. The no-subtype-special-casing rule exists because
 * subtypes are the CLI's vocabulary and the CLI changes them under us. That
 * rationale does not reach this marker: it is written by ORCASTRATE'S OWN
 * startup sweep (`pod-manager.ts` `#appendReconciliationEvents`), so it cannot
 * change without this repository changing it.
 *
 * WHY IT IS WORTH AN EXCEPTION. The notice is the only explanation a user ever
 * gets for why their lanes read Orphaned after a relaunch, and it was
 * deliberately made a durable transcript row rather than a
 * dismissible banner for exactly that reason. Hidden by default it sits behind
 * a toggle at the one moment it matters most: the first render after a
 * relaunch.
 *
 * BOTH CARRIERS ARE ACCEPTED, and that is the SAFE DIRECTION, not laxity. The
 * producer stamps the marker twice — once as `payload.subtype` and once as
 * `data.subtypeMarker` — so requiring both would let a one-sided producer
 * change silently HIDE the notice, which is the failure this exemption exists
 * to prevent. Accepting either can only over-show.
 */
export function isStartupReconciliationNotice(payload: NormalizedEvent['payload']): boolean {
  if (payload.type !== 'system') return false;
  if (payload.subtype === STARTUP_RECONCILIATION_SUBTYPE) return true;
  const data: unknown = payload.data;
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { subtypeMarker?: unknown }).subtypeMarker === STARTUP_RECONCILIATION_SUBTYPE
  );
}

/**
 * THE SECOND PLACE FILTERING LOOKS AT `payload` CONTENTS, added 2026-08-26.
 * A `lane_closed` whose status is
 * `'stopped'` is visible in `'conversation'` mode. `'done'` and `'orphaned'`
 * are not.
 *
 * WHY THIS ONE IS PERMISSIBLE. `payload.status` is not a CLI subtype. It is
 * `LaneStatus`, a `CHECK`-constrained column in this repository's own schema,
 * so it cannot change without a migration in this repository — a STRONGER
 * guarantee than the startup-reconciliation marker enjoys, not a weaker one.
 * A `'stopped'` `lane_closed` comes from one of two sources: a Pod closed with
 * the lane still running (`PodManager.#stopRunningLanes`), or a Calf whose
 * task was stopped, by the user's Stop on its rail row or by the Matriarch's
 * own TaskStop. The stream does not tell those two Calf stops apart, so a stop
 * row shows in conversation mode for each.
 *
 * WHY IT IS WORTH AN EXEMPTION. `lane_closed` is plumbing because lane
 * bookkeeping is routine — but a deliberate stop is not routine and is not
 * bookkeeping. Before this exemption the default transcript answered "I
 * pressed Stop; what happened?" with nothing at all. That was the defect. A
 * stop the Matriarch made on its own shows the same row, because nothing in
 * the payload separates it from the user's, and the row still marks WHEN the
 * lane stopped, which the rail's status cannot.
 *
 * WHY IT IS NARROW ON PURPOSE. Un-hiding `lane_closed` wholesale would put a
 * row in the transcript every time a Calf finished — dozens a session — which
 * is precisely the chatter this filter exists to remove, and it would tell the
 * user nothing the rail is not already showing them.
 */
export function isDeliberateStopNotice(payload: NormalizedEvent['payload']): boolean {
  if (payload.type !== 'lane_closed') return false;
  return payload.status === 'stopped';
}

/** The conversation-boundary markers, each read from its single shared definition. */
const CONVERSATION_BOUNDARY_MARKERS: readonly ConversationBoundarySubtype[] = [
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
];

/**
 * THE THIRD PLACE FILTERING LOOKS AT `payload` CONTENTS. Which conversation
 * boundary this event marks — a /clear or a /compact, manual or automatic — or
 * `null` when it marks none. A `system` event bearing either marker is visible
 * in `'conversation'` mode, and `TranscriptEventItem` draws it as a divider
 * through THIS function, so the filter and the row cannot disagree about which
 * events are boundaries.
 *
 * WHY THIS ONE IS PERMISSIBLE. The field it reads is written only by
 * Orcastrate's own lane router, on its `conversation_reset` and
 * `compact_boundary` routes. Every CLI-borne copy of either carrier is kept out
 * by that same router: a CLI `system` line whose subtype equals a marker is
 * refused as `malformed` (`routeSystem`), and a `subtypeMarker` key the CLI
 * sent is stripped from stored `data` (`cliData`). So the value cannot change
 * without this repository changing it. The CLI's own words for the same
 * moments — `conversation_reset`, `compact_boundary` — are NOT read here; a
 * `system` event carrying only those is hidden like any other CLI subtype.
 *
 * WHY IT IS WORTH AN EXEMPTION. The row answers "where did the conversation
 * reset?" — the point above which the model no longer holds the transcript in
 * its context. Nothing else in the UI shows that: the rail reports lanes, not
 * conversations, and the rows on either side of a /clear look like any other
 * turn. Hidden by default, the transcript reads as one unbroken conversation
 * that the model has in fact forgotten half of.
 *
 * EXACT MATCH ONLY. A subtype that merely starts with a marker is an ordinary
 * CLI subtype and is not a boundary.
 *
 * BOTH CARRIERS ARE ACCEPTED, as `isStartupReconciliationNotice` accepts both
 * of its own: the router stamps the marker twice, and requiring both would let
 * a one-sided producer change silently hide the divider. When the two
 * disagree, the `subtype` carrier answers.
 */
export function conversationBoundaryOf(
  payload: NormalizedEvent['payload'],
): ConversationBoundarySubtype | null {
  if (payload.type !== 'system') return null;
  const bySubtype = CONVERSATION_BOUNDARY_MARKERS.find((marker) => payload.subtype === marker);
  if (bySubtype !== undefined) return bySubtype;
  const data: unknown = payload.data;
  if (typeof data !== 'object' || data === null) return null;
  const carried = (data as { subtypeMarker?: unknown }).subtypeMarker;
  return CONVERSATION_BOUNDARY_MARKERS.find((marker) => carried === marker) ?? null;
}

/**
 * The Orcastrate markers other than the banner's, each read from its single
 * shared definition. A `system` event whose `subtype` holds one of these is
 * never a banner, whatever its `data` carrier says.
 */
const OTHER_ORCASTRATE_MARKERS: readonly string[] = [
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
  STARTUP_RECONCILIATION_SUBTYPE,
];

/**
 * What a banner row shows. A NEW object per call; never the stored data.
 *
 * `stopped` is `true` exactly when the stored `data` has an OWN data property
 * `prevent_continuation` whose value is the boolean `true` — the CLI's word
 * that execution stops after this message (a Stop hook denied continuation,
 * say). It is `false` for every other value or shape of that field: `false`,
 * absent, the string `"true"`, the number `1`, a property inherited through
 * the prototype, or an own getter (which is never run).
 */
export interface InformationalBanner {
  readonly level: InformationalLevel;
  readonly content: string;
  readonly stopped: boolean;
}

/**
 * THE FOURTH PLACE FILTERING LOOKS AT payload CONTENTS. Whether this event is
 * an informational banner the lane router marked, and if so its level and
 * content; `null` otherwise. A `system` event it accepts is visible in
 * `'conversation'` mode, and `TranscriptEventItem` draws it as a banner
 * through THIS function, so the filter and the row cannot disagree about
 * which events are banners. PURE and TOTAL: it never mutates `payload`, and
 * it returns `null` rather than throwing for `data` of any type. It reads only
 * OWN fields of `data`, through their property descriptors, so reading never
 * runs a getter.
 *
 * DECISION, in this order: not `system` -> `null`. Then MARKED? The `subtype`
 * carrier holding the banner marker -> marked. Else the `subtype` carrier
 * holding another Orcastrate marker (a conversation boundary, the
 * startup-reconciliation notice) -> `null`. Else marked exactly when `data`
 * is an object whose own `subtypeMarker` is the banner marker. Not marked ->
 * `null`. Marked: `data.level` must equal one of `INFORMATIONAL_LEVELS` and
 * `data.content` must be a non-empty string, or `null`. Then `{ level,
 * content, stopped }`, where `stopped` is `true` exactly when `data` has an
 * own data property `prevent_continuation` holding the boolean `true` (read
 * through its descriptor, so an own getter is never run and reads as
 * `false`), and `false` otherwise. `stopped` is read last and never decides
 * whether the result is `null`.
 *
 * WHY THIS ONE IS PERMISSIBLE. The marker it reads is written only by
 * Orcastrate's own lane router, on its route for a CLI `informational` banner
 * at a visible level with non-empty content. Every CLI-borne copy of either
 * carrier is kept out by that same router: a CLI `system` line whose subtype
 * equals the marker is refused as `malformed` (`routeSystem`), and a
 * `subtypeMarker` key the CLI sent is stripped from stored `data` (`cliData`).
 * So the marker cannot change without this repository changing it. The CLI's
 * own words — the `informational` subtype, a level, `prevent_continuation` —
 * are read ONLY after the marker matched, never to decide whether it matched:
 * an unmarked `informational` event, whatever its level, is hidden like any
 * other CLI subtype.
 *
 * WHY IT IS WORTH AN EXEMPTION. The banner is what the CLI shows the user
 * when it has something to say outside the turn — most pointedly a
 * UserPromptSubmit hook's block reason, which explains why a prompt the user
 * sent produced no turn. Hidden by default, that reason is invisible:
 * the prompt appears to have gone nowhere, and nothing else in the UI says why.
 *
 * EXACT MATCH ONLY. A subtype or a `subtypeMarker` that merely starts with the
 * marker is not the marker, and a level outside `INFORMATIONAL_LEVELS` (`info`
 * among them) is never shown.
 *
 * BOTH CARRIERS ARE ACCEPTED, as `isStartupReconciliationNotice` and
 * `conversationBoundaryOf` accept both of their own: the router stamps the
 * marker twice, and requiring both would let a one-sided producer change
 * silently hide the banner. Accepting either can only over-show. When the two
 * disagree, the `subtype` carrier answers: the banner marker there makes a
 * banner whatever `data.subtypeMarker` holds, and another Orcastrate marker
 * there makes `null` whatever `data.subtypeMarker` holds.
 */
export function informationalBannerOf(
  payload: NormalizedEvent['payload'],
): InformationalBanner | null {
  if (payload.type !== 'system') return null;
  const data: unknown = payload.data;
  const fields = typeof data === 'object' && data !== null ? data : null;
  const bySubtype = payload.subtype === INFORMATIONAL_BANNER_SUBTYPE;
  if (!bySubtype && OTHER_ORCASTRATE_MARKERS.includes(payload.subtype)) return null;
  const byData = fields !== null && ownField(fields, 'subtypeMarker') === INFORMATIONAL_BANNER_SUBTYPE;
  if (!bySubtype && !byData) return null;
  if (fields === null) return null;
  const level = INFORMATIONAL_LEVELS.find((visible) => visible === ownField(fields, 'level'));
  if (level === undefined) return null;
  const content = ownField(fields, 'content');
  if (typeof content !== 'string' || content.length === 0) return null;
  const stopped = ownField(fields, 'prevent_continuation') === true;
  return { level, content, stopped };
}

/** An OWN field of `fields`, read from its property descriptor, so no getter runs. */
function ownField(fields: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(fields, key)?.value;
}

/**
 * Whether 'conversation' mode hides this event.
 *
 * NOTE WHAT DID *NOT* CHANGE, AND STILL HAS NOT. `system` and `lane_closed`
 * are both still wholly members of `PLUMBING_EVENT_TYPES`; the three sets
 * still partition `EventType` and both `_AssertNever` guards above are
 * untouched and still hold. The partition is over the TYPE. What the
 * exemptions change is this PREDICATE — "hidden" is now "the type is plumbing
 * AND the event is not the reconciliation notice, not a conversation
 * boundary, not an informational banner and not a deliberate stop" rather
 * than "the type is plumbing". No guard was loosened to make room for any of
 * them, because none of them was ever about payload contents.
 *
 * THE FOUR EXEMPTIONS ARE CHECKED INDEPENDENTLY, none aware of the others,
 * and this is spelled as one statement per exemption rather than an `||`
 * chain so that a fifth has exactly one obvious place to go. Anyone adding
 * one owes the same argument each of the four gives: that the field it reads
 * belongs to this repository, and that the row it reveals answers a question
 * the rest of the UI cannot. The third gives it this way: the marker it reads
 * is written only by the lane router, whose CLI-borne copies are refused
 * (`routeSystem`) or stripped (`cliData`), and the divider answers "where did
 * the conversation reset?", which nothing else in the UI shows. The fourth
 * gives it the same way: the banner marker is written only by that router,
 * whose CLI-borne copies of it are refused and stripped alike, and the CLI's
 * level is read only after that marker matched; the banner answers "why did
 * my prompt produce nothing?" — a UserPromptSubmit hook's block reason —
 * which nothing else in the UI shows.
 */
function isHiddenInConversation(event: NormalizedEvent): boolean {
  if (!HIDDEN_IN_CONVERSATION.has(event.payload.type)) return false;
  if (isStartupReconciliationNotice(event.payload)) return false;
  if (conversationBoundaryOf(event.payload) !== null) return false;
  if (informationalBannerOf(event.payload) !== null) return false;
  return !isDeliberateStopNotice(event.payload);
}

/**
 * PURE, TOTAL, ORDER-PRESERVING. Returns a NEW array; never mutates `events`.
 *
 * The output is a SUBSEQUENCE of the input — same relative order, `seq` still
 * ascending, nothing re-sorted, no duplicates introduced — which is what keeps
 * the frozen ORDERING AND DEDUPE GUARANTEE (`renderer-state.ts`) intact.
 *
 * An event whose `payload.type` is in none of the three sets is RENDERED, not
 * hidden: unreachable while the union is partitioned, and the safe direction
 * if it ever is not.
 */
export function filterTranscriptEvents(
  events: readonly NormalizedEvent[],
  mode: TranscriptFilterMode,
): NormalizedEvent[] {
  if (mode === 'everything') return events.slice();
  return events.filter((event) => !isHiddenInConversation(event));
}

/** How many of `events` `mode` would hide. `events.length - filtered.length`. */
export function hiddenEventCount(
  events: readonly NormalizedEvent[],
  mode: TranscriptFilterMode,
): number {
  return events.length - filterTranscriptEvents(events, mode).length;
}
