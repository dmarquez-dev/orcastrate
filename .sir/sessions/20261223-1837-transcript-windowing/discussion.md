# Transcript windowing

Window the transcript pane's event list so a long lane renders only the rows near the viewport. The scroll anchor, the bottom pin, Load earlier and its focus rule must keep working.

## Context

- PR mode · gh ready. Preflight at `09c0646` found no CLAUDE.md or auto-memory override of the closeout.
- Source row: `.sir/backlog.md` line 36 (20261221-2358-real-session-load). It reports that with every page loaded, the session with the largest lane puts 1986 rows and up to 12938 elements in the two panes (`docs/real-session-load/findings.md`, Renderer load). Its check, `grep -rnE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso' src/renderer/src/transcript | wc -l`, still printed `0` at `09c0646`, and its control printed `1`.
- The same findings put a session's largest lane at 421 events at p90 and 864 at p99 (`totals.distributions.largestLaneEvents`, figures from 20261221-2358-real-session-load).
- `TranscriptPane.tsx` renders `events.map(...)` into one `<ol>`, keyed by `event.seq` (`:464-478`). Three layout effects keep the reader's place: one follows appended events while pinned (`:268-272`), one restores the anchor row's distance after each same-lane commit (`:282-293`), and one records the anchor (`:300-309`). `readScrollAnchor` binary-searches the `<ol>`'s children and assumes one child per event, in order (`:43-48`, `:236`).
- Load earlier is a single un-keyed button above the list, and focus moves to the `role="log"` scroll container when the button goes away while focused (`:311-334`, `:436-446`).
- No virtualization library is installed. `package.json` lists `react` and `react-dom` 19.2.8 and nothing virtual. `src` has no `findInPage`, and no transcript code calls `scrollIntoView`.
- Lessons that bind this work (`.sir/lessons.md`, by session): 20261223-0012-prepend-scroll-anchor, the renderer has no error boundary and `readScrollAnchor` throws; 20261223-0127-scroll-anchor-search, `stubRowRects` gives every row one height, so tests must use the filter toggle to move rows relative to each other ("such as windowing the event list"); and the 20261207-1804-slash-argument-hint CSS-module Proxy lesson.
- Skipped backlog rows: 28 (blocked on the SDK surface), 29 (watch item), 30, 31 and 35 (kept deferred at the 20261221-1820 triage), 32 (needs other machines), 33 (known limitation, not scheduled) and 34 (needs its own decisions first).

## Decisions

- Track: Standard, confirmed at Gate 1. Branch `perf/transcript-windowing`.
- E1 (reason `ambiguous`: the row says "window or virtualize" and the choice adds a dependency). The question was how the pane should window its rows. Options, ranked:
  1. `@tanstack/react-virtual`. It is headless: it measures rows as they render and gives offsets, while the pane keeps its own `<ol>`, rows, styles and pin and anchor code. It adds a runtime dependency. Evidence: judgment.
  2. A hand-rolled window. Same model with no dependency, but the row measurement, spacer sums and overscan become our own code to test. Evidence: judgment.
  3. CSS `content-visibility` only. The browser skips layout and paint for off-screen rows, but every row stays in React and the DOM, so row 36's element count is unchanged. Evidence: judgment.
  - **Answer: `@tanstack/react-virtual`.** The spec phase carries E1 into `state.json` as resolved, with these options.
- The defaults on the Gate 1 card stand, uncorrected:
  - Windowing engages only above a row threshold, which the spec fixes. Below it, a lane renders every row exactly as today.
  - Rows outside the window leave the DOM. A screen reader and any page text search see only the rendered rows.
  - Store paging is out of scope.
  - A missing anchor row falls back to holding nothing rather than throwing, wherever the window makes its absence a normal state.
- The work and the human check are as the Gate 1 card gave them:
  - Keep the bottom pin on a push.
  - On any other same-lane commit (Load earlier, a filter toggle, a row expanding), hold the topmost row in view at its distance.
  - Keep the Load-earlier focus rule.
  - Move `readScrollAnchor` and `rowToHold` onto the windowed model, keyed by `seq`.
  - Add windowed-path tests that use filter-toggle moves.
  - Close row 36.
  - Run one dev-app human check on the longest lane.
- Spec must confirm, before freezing, that `@tanstack/react-virtual`'s version supports React 19.2.8 and that it installs under the repo's lockfile. Name the installed version in the spec.
