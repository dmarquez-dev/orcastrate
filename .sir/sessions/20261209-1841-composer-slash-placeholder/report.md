sir-sdlc 1.0.62 — Gate 3 report — Small

This is the second render of Gate 3, after revision round 1. The first render asked two human checks and three dispositions. H1 passed. On H2 the composer did not resize on a stopped Pod, and you accepted that as expected; you also noted that a stopped Pod with a long draft cannot practically be reached, so scrolling was not observed. You chose fix it now for correctness risk 1 (a click left focus on the last control), and drop for correctness risk 2 (no resize on a stopped composer) and for the session-conduct finding (the cut-off baseline RUN line). The fix added C11 and ran as revision round 1.

## 1. Decisions needed

**D1 (E3):** C11 says the press blurs `document.activeElement` whenever it is an `HTMLElement`. Revision round 1 skips the textarea itself (`Composer.tsx:455`), so a stopped or beached textarea that already has focus keeps it when clicked. Should C11 be amended to match, or should the press apply the literal blur?

- **Keep the exemption and amend C11** ← *recommended*: Enter and Space do nothing on a focused read-only textarea (`handleSend` returns while `blocked`, `Composer.tsx:317`, and `blocked` includes `disabled`, `:240`), so the risk C11 closes cannot occur there. A click on that textarea changes nothing visible, which is what E2 asked for. No file outside the two handed to the implementer changes.
- **Apply the literal blur**: this matches C11 as written. But a click on a focused stopped textarea then drops its ring, `Composer.suggestions.test.tsx:304` (outside the handed files) has to lose its click, and `pod-open.e2e.test.tsx:369-374` stops exercising the textarea's Enter refusal while still passing.

## 2. Acceptance criteria

- **C1** · met: `Composer.tsx:368-376` checks `closedOrBeached` first, then `!state.disabled && commands.length > 0`, then falls back to the long string, and `:458` binds `placeholder={placeholder}`. The three strings match C1 exactly.
- **C2** · met · injected defect, reviewer-reproduced: tests at `Composer.test.tsx:749-776` pin each case to its exact string, and the table at `:690-703` (base `:671-685`) keeps its assertions. Dropping `!state.disabled &&` at `Composer.tsx:372` failed 4 tests, first at `Composer.test.tsx:765` `expect(input().placeholder).toBe(PLACEHOLDER);`.
- **C3** · met · injected defect, reviewer-reproduced, re-checked after revision round 1: replacing `event.preventDefault();` at `Composer.tsx:453` failed the 3 C3 tests first at `Composer.test.tsx:815` `expect(document.activeElement).not.toBe(input());`, and also the 3 C11 tests at `:868`.
- **C4** · met, re-checked after revision round 1: round 1 does not touch Tab or keydown. The Tab test (now `:891-898`) and the Start focus checks at `:643-644` are unchanged and pass.
- **C5** · met: `git diff --stat 6f9dbcc` lists only `Composer.tsx` and `Composer.test.tsx`, and a case-insensitive search of the diff for `outline` finds 0 matches. `Composer.styles.test.ts` passes in the full run.
- **C6** · met: the lines the test diff removes are the two import lines, the `PLACEHOLDER` doc line, the `await user.click(input());` that C6 replaces, and one comment line that is extended. The not-rendered branch at `:268-275` uses `act(() => input().focus())` and asserts `document.activeElement` is the textarea before `{Enter}`. The orchestrator read the test file's `git diff` and found the same.
- **C7** · met: the header states the three placeholder cases (`Composer.tsx:21-29`) and the pointer-press rule, which round 1 extended at `:31-42`. The bottom-row comment at `:358-363` restates the three cases. The `readOnly` comment stays true, and no `placeholder` grep hit is now false.
- **C8** · met · injected defect, reviewer-reproduced, re-checked after revision round 1: (a) still fails first at `:765`. (b) still fails first at C3's `:815`. Every restore was checked with `cmp`.
- **C9** · met, re-checked after revision round 1: `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate test`, with its RUN line naming the repository root, gives `Test Files 198 passed (198)` and `Tests 3271 passed (3271)`, which is 3265 + 6. `npm --prefix … run typecheck` exits 0. Round 0's 3239 baseline came from a run whose RUN line was cut off (finding dropped at the first render).
- **C10** · applied after approval: `.sir/backlog.md:36` is narrowed by removing "changing the Composer placeholder".
- **C11** · not met on its letter, pending D1 · injected defect, reviewer-reproduced: everything holds except the mechanism sentence, because `Composer.tsx:454-455` blurs only when `active !== event.currentTarget`. The tests at `Composer.test.tsx:840-875` focus Reconnect or Start/Resume and assert it is active. They then click the textarea, assert `document.body` is active, press Enter and Space, and assert neither callback ran. Replacing `active.blur();` with `void active;` failed 3 tests, each first at `:868` `expect(document.activeElement).toBe(document.body);`. The exemption tests at `:879-889` fail first at `:888` `expect(document.activeElement).toBe(input());` under the literal blur (reviewer-reproduced). With the literal blur, `Composer.suggestions.test.tsx:305` fails.

**Human checks**

At the first render: H1 passed. H2's resize step failed, accepted as expected for a stopped Pod; its scroll step was not observed, because no practical route reaches a stopped Pod with a long draft. One check is added, H3, because revision round 1 changed what a click does to focus, and jsdom models that through user-event rather than Chromium. Launch as before: `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev` (read from `package.json`, not run). The main checkout is still on `feat/composer-slash-placeholder`, so restart the app if it is still running the round-0 build.

- **H3** · a click on a stopped composer leaves no control armed
  1. Stop a Pod. Press Tab until its Start or Resume button has the focus ring.
  2. Click inside the composer textarea. Pass: no ring on the button or the textarea.
  3. Press Enter, then Space. Pass: the Pod does not start or resume. Fail: it starts.
  4. Optionally repeat on a beached Pod with Reconnect.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 2 reviews · 1 round · uncommitted until approval

Revision round 1 was the Gate 3 fix of correctness risk 1. It re-dispatched the implementer, then the reviewer, both on opus. It added C11 (no escalation), and raised E3 over C11's wording.

Change surface: the working tree against `HEAD`, scoped to the two files handed to the implementer. `git diff --stat HEAD -- src/renderer/src/composer/Composer.tsx src/renderer/src/composer/Composer.test.tsx` gives 2 files changed, 278 insertions and 15 deletions. `git status --short` over the same list shows both as modified and none untracked. `git diff HEAD -- <that list>` shows the full diff. Under PR mode, GitHub performs the merge after this gate, so there is no local merged tree to compare.

## 4. Advisory findings

Session conduct: 1

- T1 revision round 1: the 3 exemption tests at `Composer.test.tsx:879-889` came with no demonstration. The reviewer supplied one: under the literal blur, each fails first at `:888`.

Test and CI concerns: 2

- `Composer.test.tsx:870-873`: no demonstration reaches the Enter and Space assertions (`onStart` and `onReconnect` not called), because every injection that defeats the blur fails first at `:868`. Enter on a focused Start button calls it, so these assertions very likely discriminate, but that has not been shown.
- `src/renderer/src/__tests__/pod-open.e2e.test.tsx:368`: `await user.click(composerInput())` on a now-closed Pod no longer moves focus. The Enter-refused checks at `:370-374` still land on the textarea because the click at `:353`, made while the Pod was open, left focus there.

Decided at the first render (fixed by revision round 1 or dropped):

- `Composer.tsx:439-445`: a click left focus on the last control, so Enter or Space activated it. Fixed now, as C11.
- `Composer.tsx:439-445` with `Composer.module.css:39`: a stopped composer no longer resizes by drag. Dropped, per your H2 answer.
- T1 baseline RUN line cut off by `| tail`. Dropped.
