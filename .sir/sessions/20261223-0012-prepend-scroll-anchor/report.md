sir-sdlc 1.0.62 — Gate 3 report — Small

**Decisions needed:** none blocking — Gate 3 asks a disposition on 3 findings in section 4; E1 was answered at Gate 1 with no deferred action.

## 2. Acceptance criteria

- **C1** · met · reviewer-reproduced: `grep -c 'el.scrollHeight - previous.scrollHeight'` prints 1 on the base copy (`git show 5dac3dd:`) and 0 on the current pane; `readScrollAnchor` records the anchor in `handleScroll` (:232) and in the record effect (:270); the hold effect (:251–262) applies it with the same-lane check, the not-at-bottom check and the `>= seq` fallback (:73); `TranscriptEventItem.tsx` is not in `git diff 5dac3dd --name-only` and always renders one `<li>` (:320).
- **C2** · met: the pane docblock paragraph (:90–101), the `lastAnchorRef` docblock (:216–222) and the effect comments (:235–236, :243–250, :264–265) describe the anchor and keep stick-to-bottom, lane switch and focus; the C2 `git diff … | grep -cE` prints 0 (control printed 2 on two planted positives); no other comment or doc in the tree describes the adjustment as the inserted height except `test-fixtures.ts:348`, still true of the prepend test.
- **C3** · met: the four existing tests keep their titles and assertions (`10 * ROW` growth, `200` unchanged on append, pinned at `scrollHeight`, `200` on lane switch); `stubRowRects` in the test file places each row at `CONTAINER_TOP + index * ROW - el.scrollTop` with the container fixed at `CONTAINER_TOP = 40`; `test-fixtures.ts` is not in the diff.
- **C4** · met · red step, reviewer-reproduced: the current test file against the base pane (scratch config, checkout untouched) gave `Tests 3 failed | 34 passed (37)`: (a) `expected -70 to be -20` at :469, (b) `expected -270 to be -20` at :484, (c) `expected -170 to be -20` at :502, each test's final distance assertion; the titles claim only what they check.
- **C5** · met · injected defect, reviewer-reproduced for (ii) and (iv): each site matches one line (:73, :232, :256, :261); (i) `void drift;` at :261: 4 failed, the prepend-growth test at :414 (`expected +0 to be 500`) and (a) at :469; (ii) `void readScrollAnchor;` at :232: 4 failed, prepend-growth at :414 `expected +0 to be 500`; (iii) same-lane check dropped at :256: only the lane-switch test failed, at :455 `expected 700 to be 200`; (iv) `>=` to `===` at :73: only (c) failed, at :502 `expected -170 to be -20`; each revert read back.
- **C6** · met · reviewer-reproduced: after the reverts `npm --prefix … test` gave 231 files and 3815 tests passed, against the implementer's pre-change 231 and 3812; `npm --prefix … run typecheck` exited 0.
- **C7** · met: `git diff 5dac3dd --name-only` lists only the two files; the row-36 grep piped to `wc -l` prints 0, its control prints 1.

**Human checks:** H1, in the dev app on this session's branch. Gate 1 listed H1 with steps (a) to (c); two steps are added: (d), because the reviewer could not rule out the jitter its second correctness risk describes, and (e), because the backlog row names a reflow with no commit, which the Gate 1 defaults said the row would be rewritten to if it still drifts. The launch command is `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev` (`dev` is `electron-vite dev` in `package.json`), read rather than run, since running it opens an Electron window on your desktop. The main checkout is on `fix/prepend-scroll-anchor` with the change uncommitted, so the dev app shows it. It opens the real profile database; this change adds no migration, so nothing in it is changed.

1. Launch the app with the command above and activate a Pod with more than 500 stored events since its latest `/clear`; it opens on its newest events.
2. (a) Scroll to the top and press Load earlier events. Pass: the row that was at the top of the view stays where it was, with the older rows above it out of view. Press it again until the button goes away (the last page): the row you were reading stays at the same height. Fail: the view jumps.
3. (b) Scroll into the middle and toggle the filter to show the hidden events, then back. Pass: each time, the row at the top of the view (or, where the toggle hid it, the next visible one) stays where it was. Fail: the view jumps by the rows shown or hidden.
4. (c) Scroll to the bottom and send a prompt. Pass: the view follows new events to the bottom.
5. (d) Send a prompt that streams many events, and while the lane is working scroll up into the middle and read. Pass: the text you are reading does not snap back or jitter as events arrive. Fail: it twitches back toward an earlier position as you scroll.
6. (e) Scrolled into the middle, resize the window narrower and wider. Pass: the row at the top of the view stays roughly in place. Fail: it drifts away.
7. Quit the app before answering the approval.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 revision rounds · uncommitted until approval
- Change surface: `git diff --stat HEAD -- src/renderer/src/transcript/TranscriptPane.tsx src/renderer/src/transcript/TranscriptPane.test.tsx` at HEAD 5dac3dd on `fix/prepend-scroll-anchor`: 2 files changed, 229 insertions, 47 deletions; `git status --short` over the same two paths shows both modified and no untracked file. The full diff is `git diff HEAD -- src/renderer/src/transcript/TranscriptPane.tsx src/renderer/src/transcript/TranscriptPane.test.tsx`.
- GitHub performs the merge: under PR mode no local merge commit exists to compare trees against.
- Backlog: the 20261222-1800-newest-events-first row asking to anchor the prepend scroll adjustment is done by this diff where H1 (e) passes (its check `grep -n 'el.scrollTop += el.scrollHeight - previous.scrollHeight'` on `TranscriptPane.tsx` prints nothing, printed line 202 at 5dac3dd) and is removed on approval; where (e) drifts it is rewritten to the no-commit reflow case alone · applied after approval. Row 36 (transcript virtualization) names the transcript folder and its check still prints 0, so it is left.

## 4. Advisory findings

- Contract gaps: 1
  - `TranscriptPane.tsx:60` and `:76`: `readScrollAnchor` throws a named error when an `<ol>` child has no event at its index or a row is missing; neither can fire today (`TranscriptEventItem.tsx:320` renders exactly one `<li>`, and the `<ol>` and `events` come from one render), but there is no error boundary under `src/renderer`, so a future item rendering more than one child would unmount the whole renderer from a layout effect, and one rendering `null` would silently map the anchor to the wrong `seq`.
- Correctness risks: 2
  - `TranscriptPane.tsx:55`: `readScrollAnchor` scans rows from the first on every scroll event and every commit, one `getBoundingClientRect` per row above the view, and the record effect (:270) runs even for a reader pinned at the bottom, so on a long lane each streamed commit and each scroll frame reads nearly every row; not measured. A binary search over the rows (their tops are monotonic) closes it.
  - `TranscriptPane.tsx:259` (reasoning only, low confidence): the hold effect runs on every commit, so a scroll whose `scroll` event has not fired yet when an unrelated commit lands (a focus scroll-into-view, or a scroll just before a streamed commit) is reverted to the last recorded anchor; at base this could only happen on a prepend commit. H1 step (d) observes it.
- Test and CI concerns: 1
  - `TranscriptPane.test.tsx` (`stubRowRects`): the geometry stub gives the Load earlier button, the working indicator and the permission slot no height, so no test covers them; by reading, content added below the anchor row leaves the drift at 0, and the button disappearing above the rows is measured and corrected.
