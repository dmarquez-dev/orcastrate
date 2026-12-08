/**
 * The startup-reconciliation marker and its reason sentence — ONE definition,
 * read by both tsconfig programs.
 *
 * WHY THIS FILE EXISTS. The marker had two declarations: the producer's, at
 * `src/main/pod-manager/startup-reconciliation.ts`, and a copy in the
 * renderer's transcript filter. The duplication was deliberate and documented
 * — `tsconfig.web.json` includes only `src/renderer/src/**` and
 * `src/shared/**`, so importing the producer would have pulled main-process
 * code into the renderer program to buy one string. What was NOT sound was the
 * test coverage over it: the filter's copy was pinned against a hard-coded
 * literal and against a fixture whose payload was also hard-coded, so NOTHING
 * IN THE CHAIN READ THE PRODUCER. Renaming the producer's marker to
 * `startup_reconciliation_v2` on that tree left the renderer's transcript tests
 * green while the reconciliation notice went back to being hidden by the
 * default filter — the regression a single definition exists to prevent.
 *
 * `src/shared/**` is included by BOTH `tsconfig.node.json` and
 * `tsconfig.web.json`, which makes it the only place a value can sit and be
 * read by main and renderer alike. The duplication is therefore deleted rather
 * than re-justified, and both sites now re-export this binding.
 *
 * WHY IT IS NOT UNDER `contracts/`. A module belongs under
 * `src/shared/contracts/` when it is the INTERFACE OF A BOUNDARY between a
 * producer and its consumers: such a file opens with a `CONTRACT —` header that
 * names the boundary and declares the file frozen. Holding a runtime value does
 * not keep a module out of `contracts/` — `contracts/ipc.ts` exports
 * `INVOKE_CHANNELS` — but this module is no boundary's interface. No contract
 * declares the marker: `contracts/events.ts` leaves `SystemPayload.subtype` a
 * free string, and this module supplies one value for it that both programs
 * read. So it sits directly under `src/shared/`, outside `contracts/`, with no
 * `CONTRACT` header.
 *
 * WHAT MAY BE IMPORTED HERE: nothing, or `import type` from
 * `src/shared/contracts/**` only. A reach into `src/main/**` or
 * `src/renderer/**` would break whichever program does not include that tree,
 * which is the whole reason the copy existed in the first place.
 */

/**
 * `SystemPayload.subtype` — and `StartupReconciliationData.subtypeMarker` — for
 * the reconciliation notice. A free string by contract (`contracts/events.ts`),
 * so `EventType` and `EVENT_TYPES` are untouched and anything that renders a
 * `system` event today renders this one.
 *
 * The producer stamps it on BOTH carriers; the renderer's filter accepts
 * either, because over-showing the notice is the safe way to be wrong.
 */
export const STARTUP_RECONCILIATION_SUBTYPE = 'startup_reconciliation' as const;

/**
 * EXACT TEXT, rendered verbatim, and pinned by a test.
 *
 * It is a fixed sentence rather than a free string so that two Pods reconciled
 * by the same sweep read identically and so the wording cannot drift. Its last
 * sentence tells the user to start or resume the Pod, in the verbs of what a
 * `'closed'` Pod's composer offers: the composer is read-only with a note, and
 * the Pod runs again only through its Start or Resume control, never through a
 * message (`ComposerState.disabledReason` and `ComposerState.startVerb` in
 * `src/renderer/src/contracts/renderer-state.ts`). Reword it only together
 * with that composer behaviour.
 */
export const STARTUP_RECONCILIATION_REASON =
  'Orcastrate restarted while this Pod was still open. No Claude Code process ' +
  'survives an application restart, so lanes left running were marked ' +
  'Orphaned. Start or resume this Pod to run it again.';
