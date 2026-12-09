sir-sdlc 1.0.62 — Gate 3 report — Small

**Decisions needed:** none blocking — every escalation this session raised (E1, at Gate 1) was answered, and none produced a deferred action reaching the backlog; Gate 3 asks a disposition on 2 findings in section 4.

## 2. Acceptance criteria

- **C1** · met: `ghostRemainder` (Composer.tsx:143-148) returns `''` unless the lowercased name starts with the lowercased text after `/` and slices the original-case name; one ghost renders only when the result is non-empty (:424-431); the tests cover `/c` giving `lear`, `/COM` giving `pact`, and no ghost for `/compact`, located by testid within `TEST_IDS.composer`.
- **C2** · met · reviewer-reproduced: changing the selected row to `rows[0]` at Composer.tsx:193 made Composer.suggestions.test.tsx:658 fail with `expected 'lear' to be 'ompact'`; the test at :675 ("shows on Tab exactly what Tab writes") also failed.
- **C3** · met · reviewer-reproduced: each test first asserts one option open, `selectedIndex()` 0 and the selected name, and each has a positive control; deleting the startsWith line (:146) failed :702 (`/cpt`) and :687 (`/st` alias), both with `expected [...] to have a length of +0 but got 1`.
- **C4** · met: the Esc, blur, Tab-accept (`/compact `), disabled and `/zz` tests each see the ghost before asserting its absence, the disabled one with an enabled render before the `rerender`; `ghosts()` uses `queryAllByTestId(COMPOSER_GHOST_TEST_ID)`, never a `styles.` class, and the C3 injection shows it can fail.
- **C5** · met: the ghost carries `aria-hidden="true"` with no tabindex (Composer.tsx:425) and `pointer-events: none` (Composer.module.css:91); the textarea's aria attributes are unchanged; the test resolves `getByRole('textbox', { name: 'Message this Pod' })` while a ghost shows and checks `aria-autocomplete`, `aria-controls` and `aria-activedescendant`.
- **C6** · met: in `git diff -U0` of the test files the only removed lines are the suggestions header's last line, now continued, and its import line; 13 `it(` added and none removed; Composer.test.tsx is not in the diff; Composer.tsx changes no handler and the full suite passes. The orchestrator ran `git diff -U0 HEAD -- Composer.suggestions.test.tsx Composer.test.tsx Composer.styles.test.ts` and found the same two removed lines.
- **C7** · met: `.ghost` uses the same `--oc-space-2` padding, `--oc-border-hairline solid transparent`, `--oc-font-ui` and `--oc-text-md` as `.input`, with `position: absolute; inset: 0`; the typed text is `color: transparent` and `.ghostRemainder` uses `var(--oc-fg-muted)`; the pinned border list gained exactly one entry (Composer.styles.test.ts:141) and was not loosened, and the styles test passes in the full run.
- **C8** · met: Composer.tsx:46-53 and Composer.suggestions.test.tsx:15-22 state the rule; the hits for `Tab and Enter write` and `writes it` over `src` after the change are Composer.tsx:43 and :50 and Composer.suggestions.test.tsx:15, which stay true because the ghost is visual only, and the rest are in main/, store/ and e2e fixtures and are about other things.
- **C9** · met · reviewer-reproduced: both (a) and (b) reproduced as in C2 and C3, each restore checked with `cmp` against a pre-edit copy and identical.
- **C10** · met: `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate test` printed `RUN v4.1.11 C:/Users/dmarq/Development/Repos/orcastrate`, `Test Files 198 passed (198)`, `Tests 3239 passed (3239)`; `npm --prefix ... run typecheck` (node and web) exited 0; 3239 minus the 13 added `it(` is the implementer's base count of 3226.

**Human checks**

Gate 1 listed one check, H1. One is added, H2, because the reviewer named caret placement and resizing under the overlay, which H1 does not cover. Launch the app from the main checkout, which is on `feat/slash-ghost-text` until this gate closes: `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`, which runs `electron-vite dev`. That command was read from `package.json` and not run, because it would open an Electron window on your desktop. It opens your real profile database, and this session adds no migration. After the merge the same command on `main` shows the same thing.

- **H1** · ghost text lines up and follows the selection
  1. Open a Pod that is running and click into its composer.
  2. Type `/com`. Pass: `/com` followed by muted `pact`, in the same font and on the same baseline, with no doubled or shifted `/com`. Fail: the muted text overlaps, sits on another line, or the typed text moves.
  3. Clear it and type `/c`, then press ArrowDown. Pass: the muted text changes to the rest of the newly highlighted name (for example `lear` to `ompact`).
  4. Press Tab. Pass: the draft becomes `/<name> ` and the muted text disappears.
  5. Type `/cpt`. Pass: the list shows `/compact` but no muted text appears.
- **H2** · the overlay does not get in the way
  1. With a ghost showing, click inside the textarea on and around the ghost, then drag to select. Pass: the caret lands where you clicked and the selection highlight shows. Fail: clicks do nothing or the caret jumps.
  2. Drag the textarea's resize handle. Pass: the box resizes and the ghost stays aligned with the typed text.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · uncommitted until approval

Change surface, working tree against `HEAD`, scoped to the four files handed to the implementer: `git diff --stat HEAD -- src/renderer/src/composer/Composer.tsx src/renderer/src/composer/Composer.module.css src/renderer/src/composer/Composer.suggestions.test.tsx src/renderer/src/composer/Composer.styles.test.ts` gives 4 files changed, 360 insertions and 29 deletions. `git status --short` over the same list shows all four as modified and none untracked. `git diff HEAD -- <that list>` shows the full diff. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare.

## 4. Advisory findings

Correctness risks: 2

- Composer.module.css:80-92: the ghost does not follow the textarea's scroll. If a slash draft overflows the box, the muted remainder would show on the wrong line or not at all. The list opens only for `/` plus non-whitespace, so this is unlikely to be reached.
- Composer.tsx:146-147: `ghostRemainder` slices by `typed.length` after comparing lowercased strings, so a character whose lowercase has a different length (such as `İ`) would offset the remainder by one character. The command names seen so far are ASCII.

Test and CI concerns: 1

- Composer.module.css:80-92: no CSS test ties `.ghost`'s padding, border and font declarations to `.input`'s, or checks `pointer-events: none`, so a later edit to `.input`'s padding would misalign the ghost with every test still green.

Cosmetics: 1

- Composer.module.css:66: the comment says the ghost inherits line height from `.composer`, which declares none. The value comes from body (global.css:33) through `.composer` and `.inputBox`.
