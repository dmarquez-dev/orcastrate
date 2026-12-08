// frozen: 20261207-1844-open-pod-on-activate, Gate 2
/**
 * CONTRACT 1 - the closed Pod's composer: its state, its prop, its copy and its
 * test id. Declarations only.
 *
 * Source homes. Consumers import these from the source tree and never declare
 * them a second time:
 *   - `src/renderer/src/contracts/renderer-state.ts` (T1 owns it) exports
 *     `PodStartVerb` and carries the amended `ComposerState` below, in place of
 *     the members it amends.
 *   - `src/renderer/src/contracts/renderer-view.ts` (T1 owns it) carries
 *     `ComposerPropsAddition.onStart` as a member of the existing
 *     `ComposerProps`.
 *   - `src/renderer/src/composer/Composer.tsx` (T2 owns it) exports
 *     `COMPOSER_START_TEST_ID`, and `src/renderer/src/composer/index.ts` (T2)
 *     re-exports it beside `COMPOSER_RECONNECT_TEST_ID`.
 *
 * Producers and consumers:
 *   - T1 derives `ComposerState` in `deriveComposer`
 *     (`src/renderer/src/state/workspace-provider.tsx`).
 *   - T2's `Composer` reads `disabledReason` and `startVerb`, and calls
 *     `onStart`.
 *   - T4's `App.tsx` supplies `onStart` and reads `startVerb` to pass the verb
 *     to `usePodStart` (contract 2).
 *   - T6 and T7 assert through `COMPOSER_START_TEST_ID`.
 *
 * Resolved inputs this contract rests on, read at base a1fdaa2:
 *   - A disabled composer keeps its draft visible: the textarea is
 *     `readOnly={state.disabled}` with `value={state.text}`
 *     (`Composer.tsx:266-283`). A closed Pod's composer inherits that.
 *   - `Pod.ccSessionId` is `null` before the Pod's first turn and again after a
 *     rejected resume, until the fresh session's id arrives
 *     (`src/shared/contracts/events.ts:212-217`).
 *   - `deriveSession` derives a Pod the list does not hold with status
 *     `'closed'` (`workspace-provider.tsx:238-240`). That fallback is kept.
 */

import type { PodId } from '../../../../src/shared/contracts/events';
import type { IpcError } from '../../../../src/shared/contracts/ipc';

/** The verb the closed Pod's control shows. Exported by `renderer-state.ts`. */
export type PodStartVerb = 'start' | 'resume';

/**
 * `ComposerState` as amended. Members not mentioned in a docblock below keep
 * their base meaning.
 */
export interface ComposerState {
  podId: PodId;
  text: string;
  /**
   * A `pods.send` issued by `sendComposer` is in flight. `sendComposer` issues
   * no `pods.open` any more, so an open is never what this flag reports. The
   * send button is disabled while true.
   */
  sending: boolean;
  /**
   * The last send failure, the two local refusals of `sendComposer` included
   * (contract 2). Cleared on the next edit or send. A failed Start or Resume is
   * NOT recorded here: it is raised as a notification (contract 2,
   * `usePodStart`).
   */
  error: IpcError | null;
  /** Exactly `disabledReason !== null`. */
  disabled: boolean;
  /**
   * Why the composer is disabled, derived from the Pod row's status:
   *
   *   status 'beached'                         -> 'beached'
   *   status 'closed'                          -> 'closed'
   *   open status with a pending permission    -> 'awaiting-permission'
   *   anything else                            -> null
   *
   * "Open" is `isPodOpen` ('idle', 'running', 'waiting'). A Pod the list does
   * not hold is derived as status 'closed', so it reads 'closed'.
   */
  disabledReason: 'beached' | 'closed' | 'awaiting-permission' | null;
  /**
   * Non-null exactly when `disabledReason === 'closed'`, and null for every
   * other value:
   *   - 'start'  when the Pod row's `ccSessionId` is `null`, and for a Pod the
   *              list does not hold;
   *   - 'resume' when the Pod row's `ccSessionId` is a string.
   *
   * Computed in `deriveComposer` from the Pod row on every derivation. It is
   * never stored: `PodRuntimeState` gains no field for it.
   */
  startVerb: PodStartVerb | null;
}

/** The member T1 adds to the existing `ComposerProps` in `renderer-view.ts`. */
export interface ComposerPropsAddition {
  /**
   * Called when the user activates the Start or Resume control. The composer
   * renders that control while `state.startVerb !== null`, which is exactly
   * while `state.disabledReason === 'closed'`, and for no other state. Its
   * `data-testid` is `COMPOSER_START_TEST_ID`.
   *
   * Activation (a click, or Enter or Space on the focused button) first moves
   * focus to the composer's textarea and then calls `onStart` once. It calls
   * neither `onSend` nor `onReconnect`.
   */
  onStart(): void;
}

/** Exported by `Composer.tsx`, re-exported by `composer/index.ts`. */
export declare const COMPOSER_START_TEST_ID: 'composer-start';

/**
 * The note a closed Pod's composer shows, as the `closed` entry of
 * `DISABLED_COPY` in `Composer.tsx`, so `disabledMessage` returns it for a
 * disabled state whose reason is 'closed'. Rendered verbatim in the existing
 * `composer-disabled-note` element, after its `[!]` marker. Not exported.
 */
export type ClosedNoteCopy = 'This Pod is stopped. Start or resume it before sending a message.';

/**
 * The control's text, which is also its accessible name. Not exported:
 *   startVerb 'start'  -> 'Start'
 *   startVerb 'resume' -> 'Resume'
 */
export type StartControlLabel = { start: 'Start'; resume: 'Resume' };

/*
 * PLACEMENT (decided at Gate 2: mirror Reconnect exactly). The control is a
 * `<button type="button">` rendered at the position the beached Pod's Reconnect
 * takes (`Composer.tsx:301-316` at base): after the `composer-disabled-note`
 * paragraph, before the `composer-error` paragraph and the bottom row. The Send
 * button (`TEST_IDS.composerSend`) stays rendered in the bottom row, disabled,
 * because `disabled` is true. Tab from the read-only textarea reaches the
 * control next.
 *
 * What does not change for a closed Pod: the textarea is focusable and
 * read-only and shows `state.text`; it is described by the note; Enter does
 * not call `onSend`; Esc still calls `onInterrupt`; the slash-command list
 * never opens while `disabled` is true; Reconnect renders only for
 * `disabledReason === 'beached'`.
 */
