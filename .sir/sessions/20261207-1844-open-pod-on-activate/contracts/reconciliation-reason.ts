// frozen: 20261207-1844-open-pod-on-activate, Gate 2
/**
 * CONTRACT 3 - the startup-reconciliation notice's last sentence follows the
 * composer. Declarations only.
 *
 * Source home: `src/shared/startup-reconciliation-notice.ts` (T5 owns it). Its
 * docblock (lines 49-59 at base a1fdaa2) ties the last sentence to the closed
 * Pod's composer as it stood at base (enabled, and a message opened the Pod),
 * and says to reword it only together with that composer behaviour. This session changes that behaviour, so the sentence changes with
 * it.
 *
 * Decided at Gate 2: the last sentence becomes "Start or resume this Pod to
 * run it again.", using the closed Pod's control's own verbs.
 *
 * The first two sentences are unchanged, character for character. Main reads
 * the value through `STARTUP_RECONCILIATION_REASON` at
 * `src/main/pod-manager/pod-manager.ts:348` (unchanged). The value is written
 * into each new reconciliation event's data; events already stored keep the
 * sentence they were written with.
 *
 * Verbatim pins that follow it: `tests/unit/pod-manager/startup-reconciliation.test.ts`
 * and `src/renderer/src/transcript/startup-reconciliation.test.tsx` (T5);
 * `src/renderer/src/__tests__/relaunch.e2e.test.tsx` and
 * `src/renderer/src/__tests__/message-alerting.e2e.test.tsx` (T7).
 */

export declare const STARTUP_RECONCILIATION_REASON:
  'Orcastrate restarted while this Pod was still open. No Claude Code process survives an application restart, so lanes left running were marked Orphaned. Start or resume this Pod to run it again.';
