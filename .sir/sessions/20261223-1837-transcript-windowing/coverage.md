# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3.

     Every `|` inside a cell is written `\|` — an evidence cell naming a
     `grep ... | wc -l` otherwise splits the row. After writing, mask every
     `\|` and then check that each data row's field count equals the
     header's: a count that splits on raw bytes counts the escape too and
     rejects a row that renders correctly. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Package at 3.15.4, exact devDependency; lock gains the two dev entries, written by npm | T1 C1, C2, C3 | covered | met (T1 C1, C2 met; C3 met as amended by A1) |
| 2. At or below the threshold, the base DOM; existing pane tests unchanged | T1 C10, C33; T2 C6 | covered | met |
| 3. Above the threshold, window plus overscan only, keyed by `seq`, in order; the user row keeps its base shape | T1 C11, C12, C21; T2 C7, C8, C9, C10, C43 | covered (C21 and C43 from Gate 2 D1) | met |
| 4. Pinned reader stays at the bottom on push and Load earlier (windowed) | T1 C17; T2 C11, C12, C13 | covered | met (T2 C13 as amended by A3) |
| 5. Load earlier holds the topmost row, in or out of the window (windowed) | T1 C16; T2 C14 | covered | met |
| 6. Filter toggle holds the row or its successor, across threshold crossings, with rows moving relative to each other | T2 C15, C16, C17, C18 | covered | met |
| 7. Row growth does not move the topmost row; no library correction | T1 C13, C14; T2 C19, C20, C21 | covered | met |
| 8. Load earlier focus rule on the windowed path | T1 C19; T2 C22, C23 | covered | met |
| 9. Windowed record and restore from the layout by `seq`; every absence holds nothing, each tested; unwindowed helpers unchanged | T1 C7, C8, C15, C16, C18; T2 C24, C25–C34 | covered | met (T1 C18 as amended by A2) |
| 10. Premise comments scoped or reworded; no session citations | T1 C22–C29; T2 C40 | covered | met |
| 11. Backlog row 36 removed by text, the only change; its check prints above 0 | T1 C30, C31, C32 | covered | met |
| 12. Typecheck and full suite (233 files) pass | T2 C41, C42 | covered | met |
| 13. Human check H1 on a lane above 200 rendered rows | orchestrator (a person observes it; no task can) | uncovered. Gate 2 D5 made it the orchestrator's human check H1 at Gate 3, in `npm --prefix <worktree> run dev`, on the user's longest lane if it shows `data-windowed="true"`, otherwise on the recipe Pod (about 110 no-match Glob calls). The Load earlier step is recorded not observable unless the lane has more than 500 events above `/clear`. Evidence site: the H1 answer, recorded in `report.md` and in this row's End state | met (human check H1 answered "Passed" at Gate 3, run with `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261223-1837-transcript-windowing run dev` against `a87b9c9`; the answer did not say whether the Load earlier step was observable) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `TRANSCRIPT_WINDOW_THRESHOLD` | T1 | T1 (pane), T2 C6, C7, C25 | covered | called: `TranscriptPane.tsx` (whole-repo search at `a87b9c9`; the pane imports it at :31 and names it only in comments; the value is read by `isTranscriptWindowed`, `transcript-window.ts:35`) |
| `TRANSCRIPT_WINDOW_OVERSCAN` | T1 | T1 (pane), T2 C8 | covered | called: `TranscriptPane.tsx:294` |
| `TRANSCRIPT_ROW_ESTIMATE_PX` | T1 | T1 (pane), T2 C5, C11 | covered | called: `TranscriptPane.tsx:293` |
| `TRANSCRIPT_ROW_GAP_PX` | T1 | T1 (pane), T2 C35 | covered | called: `TranscriptPane.tsx:295` |
| `isTranscriptWindowed` | T1 | T1 (pane), T2 C25 | covered; predicted called | called: `TranscriptPane.tsx:265`, `:401`; prediction confirmed |
| `TranscriptScrollAnchor` | T1 | T1 (pane), T2 C26–C30 | covered | called: `TranscriptPane.tsx:72`, `:161`, `:383` |
| `TranscriptRowBox` | T1 | T2 C26–C34 | covered | called (test seam): `transcript-window.test.ts`; no application file names it outside its definition file |
| `TranscriptRowBoxAt` | T1 | T1 (pane), T2 C26–C34 | covered | called: `TranscriptPane.tsx:139` |
| `windowedScrollAnchor` | T1 | T1 (pane), T2 C26–C30 | covered; predicted called | called: `TranscriptPane.tsx:164`; prediction confirmed |
| `windowedRowStartToHold` | T1 | T1 (pane), T2 C31–C34 | covered; predicted called | called: `TranscriptPane.tsx:439`; prediction confirmed |

<!-- Gate 3 fill: touched files from `git diff --name-only 09c0646..perf/transcript-windowing`; every pane hit
     is in a T1-owned file absent at base, so each survivor comes from the whole-repo second search
     (`git grep -n -w -e <name> perf/transcript-windowing -- src probe tests`), discarding the definition
     site `transcript-window.ts` and the test files. No row is `not called`, so no positive control was needed. -->
