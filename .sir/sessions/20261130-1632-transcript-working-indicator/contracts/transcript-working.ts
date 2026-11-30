/**
 * CONTRACT: transcript-working (session 20261130-1632-transcript-working-indicator)
 *
 * The boundary between T1 (which renders the transcript's working indicator)
 * and T2 (which tests it end to end through the assembled App without having
 * seen T1's markup). Declarations and rules only.
 *
 * ---------------------------------------------------------------------------
 * 1. THE TEST ID — a declaration that ships, so it has a source home.
 * ---------------------------------------------------------------------------
 *
 * SOURCE HOME: `src/renderer/src/contracts/renderer-view.ts`, appended by T1 as
 * a new exported const object after `TRANSCRIPT_FILTER_TEST_IDS`, following the
 * precedent of `PANE_TEST_IDS` and `TRANSCRIPT_FILTER_TEST_IDS`. `TEST_IDS`
 * itself is not edited. Every consumer imports it from that file; nobody
 * re-declares it, and this file is not importable.
 */
export declare const TRANSCRIPT_WORKING_TEST_IDS: {
  /**
   * The working indicator inside a transcript pane. NOT suffixed: each pane
   * renders at most one, so a consumer scopes it with
   * `within(<pane element>)`, the pane being `TEST_IDS.transcriptPrimary` or
   * `TEST_IDS.transcriptSplit`.
   */
  readonly transcriptWorking: 'transcript-working';
};

/*
 * ---------------------------------------------------------------------------
 * 2. WHEN THE ELEMENT EXISTS
 * ---------------------------------------------------------------------------
 *
 * Inside a transcript pane, an element carrying
 * `data-testid={TRANSCRIPT_WORKING_TEST_IDS.transcriptWorking}` is in the DOM
 * IF AND ONLY IF the pane shows a lane (`lane !== null`) and that lane is
 * WORKING. Otherwise there is no such element in that pane — not hidden by
 * CSS, not empty: absent.
 *
 * WORKING is decided from the lane's rail row (`LaneRowVm`, the same row the
 * lane rail renders), by exactly these rules:
 *
 *   W1. Matriarch row (`isMatriarch === true`): working iff
 *       `podStatus === 'running'`. The lane's own `status` is never consulted
 *       for the Matriarch — `LaneStatus.running` is a lifetime flag and stays
 *       `running` for the Pod's whole life.
 *   W2. Calf row (`isMatriarch === false`): working iff `status === 'running'`.
 *   W3. In both cases, NOT working while `awaitingPermission === true`.
 *
 * A pane whose lane has no rail row reads as not working.
 *
 * ---------------------------------------------------------------------------
 * 3. (Not part of this contract.) Placement is T1's own acceptance criterion
 *    C13; no task across this boundary reads it. Numbering below is kept.
 * ---------------------------------------------------------------------------
 *
 * ---------------------------------------------------------------------------
 * 4. WHAT IT SAYS
 * ---------------------------------------------------------------------------
 *
 * A4.1 TEXT ALTERNATIVE. The element contains a text node reading exactly
 *      `${title} is working`, where `title` is the pane's existing title as
 *      `TranscriptPane.tsx` computes it at base (`:173-178`): `'Matriarch'` for
 *      the Matriarch, `lane.subagentType ?? 'Calf'` for a Calf. That text is
 *      visually hidden (the transcript stylesheet's existing `.srOnly` rule)
 *      and is NOT inside an `aria-hidden` subtree, so
 *      `within(indicator).getByText('Matriarch is working')` finds it.
 * A4.2 THE VISIBLE MARKS (the ellipsis) are inside an `aria-hidden="true"`
 *      subtree and carry no text a screen reader would read twice.
 * A4.3 The indicator is not a button and takes no focus (no `tabIndex`).
 *
 * Motion (the animation and its reduced-motion static form) is deliberately
 * NOT part of this contract: jsdom applies no stylesheet, so no consumer across
 * this boundary can observe it. It is T1's own acceptance criteria.
 *
 * ---------------------------------------------------------------------------
 * 5. ERROR CASES
 * ---------------------------------------------------------------------------
 *
 * (The no-lane and no-rail-row cases are T1's own acceptance criteria, C12 and
 * C22; no task across this boundary reads them.)
 * E3. `TranscriptPaneProps.working` omitted by a caller: treated as `false`.
 *     (The prop is optional for the same compile-time reason `onHide` is: the
 *     existing test renders of `TranscriptPane` do not pass it. The App passes
 *     it for BOTH panes; T2's end-to-end tests are what make an omission there
 *     a failure.)
 */
export {};
