# Transcript windowing

Window the transcript pane's event list with `@tanstack/react-virtual`, so a lane with more than 200 rendered events puts only the rows near the viewport in the DOM, while the bottom pin, the scroll anchor, Load earlier and its focus rule keep working.

## Context

- `TranscriptPane.tsx` renders every loaded event of its lane as one `<li>` in one `<ol>` (`:464-478` at `09c0646`). With every page loaded, the session with the largest lane puts 1986 rows and up to 12938 elements in the two panes (`docs/real-session-load/findings.md:325`). Across the corpus, a session's largest lane is 421 events at p90 and 864 at p99 (`findings.md:51`).
- Three layout effects keep the reader's place: the pin (`:268-272`), the restore (`:282-293`) and the record (`:300-309`). `readScrollAnchor` (`:56-87`) and `rowToHold` (`:94-100`) read the DOM and assume one `<li>` per event, throwing a named error otherwise. Windowing breaks that premise by design.
- Load earlier is one un-keyed button above the list. Focus moves to the `role="log"` scroll container when the button stops rendering while it holds focus (`:311-335`, `:436-446`).
- Source row: `.sir/backlog.md` row 36, from 20261221-2358-real-session-load. Gate 1 chose `@tanstack/react-virtual` (E1).

## Definition of done

1. `@tanstack/react-virtual` 3.15.4 is a devDependency pinned exactly, and `package-lock.json` gains exactly that package and `@tanstack/virtual-core` 3.22.2 as dev entries, written by npm.
2. A lane whose rendered event count is at or below `TRANSCRIPT_WINDOW_THRESHOLD` (200) renders the base DOM: one `<li>` per event, with no windowing attribute, no inline style and no spacer. Every existing test that mounts the pane passes unchanged.
3. Above the threshold, only the window's rows plus `TRANSCRIPT_WINDOW_OVERSCAN` (10) on each side are in the DOM, keyed by `seq` and in `seq` order. The user's own row keeps its base shape there: as wide as its content, up to its base `max-width`, at the trailing edge.
4. On the windowed path, a pinned reader stays at the bottom after a push and after Load earlier, including when the pushed row measures taller than the estimate.
5. On the windowed path, a reader who is not pinned keeps the topmost row in view at its distance across Load earlier, even when that row is outside the window after the prepend.
6. On the windowed path, a filter toggle keeps the topmost row in view, or the next higher `seq` when that row is filtered out, at its distance. This holds in both directions of a threshold crossing, and the tests show it with rows that move relative to each other.
7. On the windowed path, a row growing above, or at, the topmost row in view does not move that row. The library writes no position correction.
8. Load earlier's focus rule holds on the windowed path.
9. On the windowed path, the anchor is recorded and restored from the virtualizer's layout, keyed by `seq`. Every absence (no events, no row in view, no box, no `seq` at or above the anchor) holds nothing and throws nothing, and each has its own test. The unwindowed path keeps the base helpers and their named errors.
10. Every comment in `TranscriptPane.tsx` that states the one-`<li>`-per-event premise is scoped to the unwindowed path or reworded for both paths. Shipped comments cite no session, task or `.sir/` path.
11. Backlog row 36 is removed by its text. It is the only change to `.sir/backlog.md`, and its own check (`grep -rnE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso' src/renderer/src/transcript | wc -l`) prints a number above 0 at the tip.
12. `npm --prefix <worktree> run typecheck` exits 0, and `npm --prefix <worktree> test` exits 0 with `Test Files  233 passed (233)`.
13. Human check H1, in `npm --prefix <worktree> run dev`, which opens the real profile database (this session adds no migration). It runs on the user's longest lane if that lane's events list carries `data-windowed="true"` in DevTools. Otherwise it runs on a recipe Pod: started in a scratch folder and asked to make about 110 separate Glob calls for patterns that match nothing, one call each, which gives over 200 rows. The predicted appearance:
    - While scrolling up and down, rows fill the pane with no blank band once scrolling stops, and rows never overlap.
    - A short message of your own is as wide as its text, at the trailing edge, as on a short lane.
    - The scrollbar thumb may shift a little as unseen rows are measured.
    - Toggling the filter leaves the row being read where it was.
    - Pressing Load earlier also leaves that row where it was (observable only on a lane with more than 500 events above `/clear`).
    - At the bottom, the pane follows new events. Scrolled up, it stays put.

## Scope

T1 installs the package, ships `transcript-window.ts`, builds the windowed path in `TranscriptPane.tsx` and `TranscriptEventItem.tsx`, adds the three windowed rules to `Transcript.module.css` (the third keeps the user's row content-width at the trailing edge, Gate 2 D1), rewords the premise comments, and removes backlog row 36. T2 adds a jsdom geometry and `ResizeObserver` helper and the windowed tests, and runs the repo-wide gates.

T1's install is a full `npm --prefix <worktree> install --save-dev --save-exact @tanstack/react-virtual@3.15.4` in the worktree, network and postinstall scripts included (Gate 2 D3). T1 reports whether `node_modules/electron/path.txt` exists afterwards, since H1 runs the dev app from the worktree. The main checkout needs `npm install` after the merge.

### Not in scope

- Store paging. The store still holds every loaded event, and only the DOM is windowed.
- Windowing below the threshold, and any change to the unwindowed DOM or behaviour.
- Page text search and screen-reader access to rows outside the window. Gate 1 accepted that those see only the rendered rows.
- Live-region announcements of rows that mount on scroll (Gate 2 D4: accepted). At Gate 3 this is carried to `.sir/backlog.md` as: "On the windowed transcript path (above 200 rendered events), rows that mount as the reader scrolls enter the `role="log" aria-live="polite" aria-relevant="additions"` scroll container in `src/renderer/src/transcript/TranscriptPane.tsx`, so a screen reader may announce them as new events. This has not been tested with a screen reader. Decide whether pushed events get their own announcer, or whether the windowed path stops announcing."
- Any change to `TranscriptPaneProps`, the scroll container's attributes, or the Load earlier control.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Does `@tanstack/react-virtual` support React 19.2.8 and install under the lockfile? | Yes, at 3.15.4 with `@tanstack/virtual-core` 3.22.2. | 3 | `npm view @tanstack/react-virtual` gives peerDependencies `react` and `react-dom` `^16.8.0 \|\| ^17.0.0 \|\| ^18.0.0 \|\| ^19.0.0`. `npm --prefix <worktree> install --dry-run --save-exact @tanstack/react-virtual@3.15.4` exited 0, planned both packages, and reported no peer error (npm 11.21.3). |
| Which `package.json` section holds it? | `devDependencies`, exact. | 1 | The renderer is bundled whole: `electron.vite.config.ts:33-45` has no externalize plugin, and `react`/`react-dom` are devDependencies (`package.json:40-41`). `electron-builder.yml:7-9` packs `out/**` and `package.json`. `.npmrc` sets `save-exact=true`. |
| What is the threshold? | 200 rendered events, windowed strictly above. | 1 | The largest pane mount in the existing suite is 128 events (`TranscriptPane.test.tsx:574-588`, found by a probe over the full suite), so no existing test crosses it. The p90 largest lane is 421 (`findings.md:51`). |
| What overscan and row estimate? | 10 rows each side, and 64 px for an unmeasured row. | 4 | Judgment. A measured row replaces the estimate. |
| What gap between windowed rows? | 12 px, mirroring `--oc-space-3`. | 1 | `tokens.css:191`, and `.events` uses `gap: var(--oc-space-3)` (`Transcript.module.css:136`). Absolutely positioned rows take no flex gap, so the virtualizer's `gap` supplies it. T2 C35 pins the equality. |
| What decides the path? | The filtered rendered count (`events.length`), on every render. | 1 | Gate 1 default. `events` is `filterTranscriptEvents(view.events, filterMode)` (`TranscriptPane.tsx:176-179`). |
| Does the unwindowed path still throw on a missing row? | Yes, unchanged. There, a missing row is a defect. | 1 | The Gate 1 default limits "hold nothing" to where the window makes absence normal. Frontend fragment rule on indexed access. |
| Can the tasks run concurrently? | No. T2 depends on T1. | 1 | T1's `npm install` creates the worktree's `node_modules` (`.gitignore:4`), which every vitest and tsc run resolves from. |
| Does the pane's scroll handler record before the library's scroll listener re-renders? | Yes. React's `onScroll` listener is attached when the element is created, before the library attaches its own in a layout effect, so the anchor is fresh when the virtualizer's commit runs the restore. | 4 | Judgment. If it did not hold, every windowed scroll would be undone, and T2 C13–C15 would fail. |
| Should browser scroll anchoring be off for windowed rows? | Yes, `overflow-anchor: none` on `.eventsWindowed`. | 4 | Judgment: the pane's restore is the only position writer (contract §4). |
| Does jsdom provide layout or `ResizeObserver`? | Neither. T2's helper stubs both, and the library skips observing without `ResizeObserver`. | 1 | `grep -c ResizeObserver node_modules/jsdom/lib/jsdom/living/interfaces.js` printed 0 (control `MutationObserver` printed 1). See virtual-core `src/index.ts:769-771`. |
| Where do the new tests live? | `src/renderer/src/transcript/`, beside the pane tests, with a non-test helper. | 1 | `hygiene.test.ts:120` (`TESTS_ROOT` is `__tests__`). Precedent for a helper that imports no vitest: `transcript/test-fixtures.ts`. |

## Contracts

- [`contracts/transcript-window.ts`](contracts/transcript-window.ts) holds the four constants, `isTranscriptWindowed`, the anchor and box types, `windowedScrollAnchor` and `windowedRowStartToHold`, with every `null` case.
- [`contracts/windowed-pane.md`](contracts/windowed-pane.md) covers the path choice, both DOM shapes, the virtualizer options, the pane as the only scroll writer, the windowed record, restore and pin, the absence table, what stays unchanged, and the library's DOM reads for the jsdom stubs.

## Open questions

None outside Gate 2's decisions.
