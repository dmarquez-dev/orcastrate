sir-sdlc 1.0.62 — Gate 3 report — 20261223-1837-transcript-windowing

**Decisions needed:** none blocking — all four escalations were resolved with no deferred action; Gate 3 asks a disposition on 4 findings in section 4, on the spec's one backlog routing, and on one item this gate is the first to see (section 3).

## 2. Acceptance criteria

- **T1** · frontend · 34 criteria · 34 met
- **T2** · test · 43 criteria · 43 met

Not met: none. Three criteria were met after an amendment changed their text:

- **T1 C3** · met · amended (A1): the lockfile adds exactly the two entries and changes the root; every other changed entry differs only in `peer` or `hasInstallScript`. The second census command printed `91 hasInstallScript,peer`, `0` with base on both sides, and `91 hasInstallScript,peer,version` on a control copy with `node_modules/accepts`'s `version` changed.
- **T1 C18** · met · amended (A2): the function bodies inside the braces (base :61-86, :95-99) are byte-identical; the only signature change is base :60's return type, now `TranscriptScrollAnchor`.
- **T2 C13** · met · amended (A3) · reviewer-reproduced: a windowed pin that ignores `atBottomRef` and runs after the restore effect fails at the named distance assertion, W:358 (null vs -20). The in-place form is undone by the restore and caught by C24's test (W:593).

The reviewer reproduced every T2 injection in the real files, one at a time, under the scoped command, reading each revert back. 37 criteria rest on a demonstration, in 34 rows (C13 is above). W is `TranscriptPane.windowed.test.tsx`, U is `transcript-window.test.ts`:

- **T2 C3** · reviewer-reproduced: `flush` throws after `MAX_FLUSH_ROUNDS`; the throw fired under the C15 and C26 injections.
- **T2 C4** · reviewer-reproduced: `restores.splice(restores.length - windows.size)` in `restore()` fails at W:181 ("expected [Function FakeResizeObserver] to be undefined").
- **T2 C5** · reviewer-reproduced: `windowStart={item.start + 1}` fails at W:198 ('21585px' vs '21584px'); the helper-side `+ 0 * scrollTopOf(container)` in the li rect fails at W:202 (21584 vs -1204).
- **T2 C6, C25** · reviewer-reproduced: `>=` in `isTranscriptWindowed` fails at W:220 (data-windowed absence) and at U:52.
- **T2 C7** · reviewer-reproduced: `> TRANSCRIPT_WINDOW_THRESHOLD + 1` fails at W:237 (null vs 'true').
- **T2 C8** · reviewer-reproduced: `overscan: events.length` fails at W:256 ("1000 to be less than or equal to 28"), the upper bound.
- **T2 C9** · reviewer-reproduced: `[...windowRows].reverse().map` fails at W:277 ("530 to be greater than 532").
- **T2 C10** · reviewer-reproduced: `key={item.index}` at the windowed site only fails at W:307, with the index-160 li in place of the index-150 li.
- **T2 C11** · reviewer-reproduced: pin deps `[events, laneId]` fail at W:325 (22864 vs 23000), and the pre-flush W:321 passes.
- **T2 C12** · reviewer-reproduced: `atBottomRef.current && !windowed` fails at W:342 (+0 vs 30388).
- **T2 C14** · reviewer-reproduced: an early return in the windowed restore when no `<li>` for the anchor seq is in the DOM fails at W:378 (null vs -20), and the pre-flush absence check at W:375 passes.
- **T2 C15, C31** · reviewer-reproduced: `event.seq > anchorSeq` fails at W:402 (-444 vs -14) over two row heights, and at U:94 (216 vs 124).
- **T2 C16, C32** · reviewer-reproduced: a `null` return unless an event has exactly the anchor seq fails at W:423 (null vs -20), and at U:98 (null vs 216).
- **T2 C17** · reviewer-reproduced: a restore that returns on any commit whose path changed (`injectedPathRef`) fails at W:442 (null vs -20).
- **T2 C18** · reviewer-reproduced: the base `readScrollAnchor` at both windowed record sites (the scroll handler at `:402` and the record effect at `:470`) fails at W:467 (8726 vs -14), and W:459/461/464 pass first.
- **T2 C19** · reviewer-reproduced: restore deps `[events, laneId]` fail at W:487 (80 vs -20).
- **T2 C20** · reviewer-reproduced: `box.start > viewTop` fails at W:503 (-120 vs -20).
- **T2 C21** · reviewer-reproduced: deleting the `shouldAdjustScrollPositionOnItemSizeChange` override fails at W:524 (`[{top:11620,before:11520}]` vs `[]`), and the recorder's positive control at W:523 passes.
- **T2 C22** · reviewer-reproduced: deleting `loadEarlierHeldFocusRef.current = true` fails at W:550 (activeElement is `<body>`), and W:548/549 pass.
- **T2 C23** · reviewer-reproduced: `key={events.length}` on the button fails at W:568 (a different button node).
- **T2 C24** · reviewer-reproduced: a named throw at `TranscriptPane.tsx:440` fails the test with "Error: injected: windowed restore received null".
- **T2 C26** · reviewer-reproduced: `viewTop - found.box.start` fails at U:60 ({20, 18} vs {20, -18}).
- **T2 C27** · reviewer-reproduced: `box.end >= viewTop` fails at U:67 ({30, -80} vs {40, 12}).
- **T2 C28** · reviewer-reproduced: a named throw on empty `events` fails U:71's `not.toThrow`.
- **T2 C29** · reviewer-reproduced: a named throw at `found === null` fails at U:77.
- **T2 C30** · reviewer-reproduced: a named throw at the box check after `boxAt(mid)` fails at U:87.
- **T2 C33** · reviewer-reproduced: a named throw at `index === -1` fails at U:102.
- **T2 C34** · reviewer-reproduced: a named throw at the box check after `boxAt(index)` fails at U:110.
- **T2 C35** · reviewer-reproduced: `TRANSCRIPT_ROW_GAP_PX = 8` fails at U:181 (12 vs 8).
- **T2 C36** · reviewer-reproduced: `gap: var(--oc-space-2)` in `.events` fails at U:185.
- **T2 C37** · reviewer-reproduced: deleting `overflow-anchor: none` fails at U:189.
- **T2 C38** · reviewer-reproduced: deleting `position: absolute` fails at U:193.
- **T2 C43** · reviewer-reproduced: deleting `inset-inline-start: auto` fails at U:198, and moving the windowed user rule above the base user rule fails at U:201 ("2603 to be greater than 2688").

Every row is in `reviews/T1.md` and `reviews/T2.md`.

**Coverage**, as mapped at Gate 2, amended where an amendment changed a contract, and checked at Gate 3: 12 of 13 definition-of-done rows met, and all 10 contract operations called (9 from `TranscriptPane.tsx`, and `TranscriptRowBox` as a test seam in `transcript-window.test.ts`); the three predicted `called` rows are confirmed. No contract was amended. Exceptions:

- **DoD 13** · uncovered at Gate 2, made the orchestrator's human check H1 by Gate 2 D5 · decided by human check H1.

**Limits:** none — every verification command ran in the worktree.

**Human checks.** Gate 1 listed one; this is it.

- **H1** · a lane above 200 rendered events, in the dev app:
  1. This launch opens your real profile database. The session adds no migration, so nothing in it changes shape. Electron's binary was missing from the worktree (npm skipped its install script), and it was installed there before this gate with `node C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261223-1837-transcript-windowing/node_modules/electron/install.js`.
  2. From a terminal that is not inside the worktree, run `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261223-1837-transcript-windowing run dev`.
  3. Open your longest lane and set the filter to everything. Press Ctrl+Shift+I and check that the events `<ol>` carries `data-windowed="true"`. If it does not, start a Pod in a scratch folder and ask it to make about 110 separate Glob calls for patterns that match nothing, one call each, then use that lane.
  4. Scroll up and down. Pass: once scrolling stops the rows fill the pane with no blank band, and rows never overlap. The scrollbar thumb may shift a little as unseen rows are measured. Fail: a blank band, overlapping rows, or a row that jumps while it is measured.
  5. Find a short message of your own. Pass: it is as wide as its text, at the trailing edge, as on a short lane. Fail: it stretches across the pane or sits at the leading edge.
  6. Scroll up off the bottom, note the row you are reading, and toggle the filter both ways. Pass: that row stays where it was. Fail: it moves away.
  7. Press Load earlier, if it shows. Pass: the row you are reading stays put. This step is observable only on a lane with more than 500 events above `/clear`; otherwise say it was not observable.
  8. At the bottom, let new events arrive: the pane follows them. Scrolled up, it stays put.
  9. Close the app and stop the dev server before you answer the approval. The worktree is removed when the pull request merges. After that, the same check runs from the main checkout with `npm install` and then `npm run dev`.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · b76e6fe
- **T2** · sir-test-engineer, then sir-reviewer · test · opus / opus · 1 review · 0 rounds · 0 redispatches · a87b9c9

Also dispatched: sir-architect for the decomposition (opus), and sir-git for `init-session`, `commit-T1`, `amend-message-T1` and `commit-T2` (haiku). T1's commit message was amended from `a6f8d1a` to `b76e6fe`, with identical content.

**Change surface:** `09c0646..a87b9c9`, from `git merge-base main perf/transcript-windowing` to the branch tip: 2 commits, 10 files changed, 1732 insertions, 63 deletions (`git diff --stat 09c0646..a87b9c9`). The full diff is `git diff 09c0646..a87b9c9`. GitHub performs the merge after this gate, so there is no local merged tree to compare.

**Amendments:** 3.

- **A1** · `manifest.json` · from E2: T1 C3 said the lockfile changes by exactly the two new entries and the root; it now also allows entries whose only changed fields are `peer` or `hasInstallScript`, measured by a second census command.
- **A2** · `manifest.json` · from E3: T1 C18 said the cited ranges (:56-87, :94-100) are unchanged; it now binds the function bodies inside the braces, and lets the signatures name the shared `TranscriptScrollAnchor` type.
- **A3** · `manifest.json` · from E4: T2 C13's demonstration was a windowed pin that ignores `atBottomRef`; it is now one that also runs after the restore effect, and the in-place form is recorded as caught by C24's test.

**First seen at this gate:** `TranscriptPane.tsx:31` imports `TRANSCRIPT_WINDOW_THRESHOLD`, which the pane names only in comments, and `noUnusedLocals` is `false` in both tsconfigs, so nothing flags it. It came in with T1 at `b76e6fe`; the import does not exist at `09c0646`.

## 4. Advisory findings

Correctness risks: 2

- `TranscriptPane.tsx:658`: `key="windowed"` on the windowed `<ol>` remounts every visible row when the rendered count crosses the threshold, which drops a row's local state (an expanded ToolDisclosure) and any focus inside a row at that commit. No criterion forbids it, and it is what makes T1 C10 hold after a crossing.
- `TranscriptPane.tsx:139`: `windowedLayout` calls `getTotalSize()`, which also advances the library's private `_drawnListEnd`. It is harmless while the pane starts no scroll command (T1 C14).

Session conduct: 2

- T1's implementer: its scratch `T1/smoke` holds a `node_modules` junction into the worktree's `node_modules`; do not delete that scratch tree recursively.
- T2's implementer: its report lists 8 failing lines for the record-effect-only injection and leaves out W:307; the reviewer counted 9. The miscount is in the report only, not in any shipped file.

Test and CI concerns: 3, in `reviews/T1.md` and `reviews/T2.md`.

Cosmetics: 1, in `reviews/T1.md`.

## 5. Metrics

- **userInteractions** · 5: Gates 1, 2 and 3, and two escalation asks in the implement phase (E2 with E3, then E4). The closeout question is inside Gate 3.
- **escalationsRaised** · 4: E1 at Gate 1, E2 to E4 in the implement phase.
- **reviewRounds** · 0
