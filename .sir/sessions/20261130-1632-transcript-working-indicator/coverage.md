# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Matriarch present while Pod `running` | T2 D2; T1 C2, C8 | covered | met (T2 D2, T1 C2, C8 met in `reviews/T2.md`, `reviews/T1.md`) |
| 2. Matriarch absent once Pod leaves `running`, lane still `running` | T2 D3; T1 C2, C4 | covered | met (T2 D3, T1 C2, C4) |
| 3. Calf present while lane `running`, Pod not running | T2 D4; T1 C9 | covered | met (T2 D4, T1 C9) |
| 4. Calf absent once lane stops | T2 D5 | covered | met (T2 D5) |
| 5. Hidden while a permission request is pending (Calf and Matriarch) | T2 D6, D7; T1 C2, C3 | covered | met (T2 D6, D7, T1 C2, C3) |
| 6. Hiding follows the request, returns on resolve | T2 D8 | covered | met (T2 D8) |
| 7. Derived at one site; transcript reads the rail's row value | T1 C1, C5, C22; T2 D9, D10 | covered | met (T1 C1, C5, C22, T2 D9, D10) |
| 8. After the last rendered event, transcript only | T1 C13 | covered | met (T1 C13) |
| 9. Animated by a per-module `@keyframes` | T1 C17 | covered | met (T1 C17) |
| 10. Reduced motion: animation `none` | T1 C18, C20 | covered | met (T1 C18, C20) |
| 11. Reduced motion: static form, not nothing | T1 C19, C21 | covered | met (T1 C19, C21) |
| 12. Text alternative; marks `aria-hidden`; no focus | T1 C8, C14 | covered | met (T1 C8, C14) |
| 13. Lane rail unchanged | orchestrator | uncovered — orchestrator's (accepted at Gate 2, D3), by construction: no task can run git. Evidence at Gate 3: `git -C <main checkout> diff --stat 2f5aa32..<tip> -- src/renderer/src/lanes/LaneRow.tsx src/renderer/src/lanes/LaneRail.tsx src/renderer/src/lanes/LaneRail.module.css` prints nothing; recorded in the report | met — orchestrator's own row: that command at tip `389534e` printed nothing; control: the same command with `src/renderer/src/lanes/test-fixtures.ts` added printed `1 file changed, 9 insertions(+), 1 deletion(-)` |
| 14. No migration | orchestrator | uncovered — orchestrator's (accepted at Gate 2, D3). Evidence at Gate 3: `git -C <main checkout> diff --name-only 2f5aa32..<tip> -- src/main/store` prints nothing; recorded in the report | met — orchestrator's own row: that command at tip `389534e` printed nothing; control: the same command over `src/renderer/src/state` listed 3 files |
| 15. Typecheck and full suite exit 0 | T1 C23, C24; T2 D14, D15 | covered | met (T1 C23, C24, T2 D14, D15) |
| 16. H1a human check: ellipsis appears and clears over a Matriarch turn | orchestrator | uncovered — human check (accepted at Gate 2, D3), asked at Gate 3; state: a Matriarch turn running in `npm --prefix <worktree> run dev` (real profile database) | met — human check H1a passed at Gate 3, run against the worktree (`npm --prefix <worktree> run dev`) at `389534e` |
| 17. H1b human check: reduce-motion shows a static ellipsis | orchestrator | uncovered — human check (accepted at Gate 2, D3), asked at Gate 3; state: the H1a run with Windows Animation effects off | met — human check H1b passed at Gate 3, run against the worktree (`npm --prefix <worktree> run dev`) at `389534e`, Animation effects off |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `TRANSCRIPT_WORKING_TEST_IDS.transcriptWorking` (§1) | T1 (`renderer-view.ts:502`) | T2 (D1–D8, D12) | covered · predicted `called` | called — `src/renderer/src/transcript/TranscriptPane.tsx:301`, found by the whole-repo fallback (the file is T1's, beside the definition), absent at base `2f5aa32`; prediction confirmed |
| §2 presence rules W1–W3 | T1 (`lane-working.ts:18`) | T2 (D2–D8) | covered | applied — `isLaneWorking` (`src/renderer/src/state/lane-working.ts:21-23`), set on every rail row at `src/renderer/src/state/workspace-provider.tsx:303` |
| §4 text `${title} is working` | T1 (`TranscriptPane.tsx`) | T2 (D2, D4) | covered | applied — `src/renderer/src/transcript/TranscriptPane.tsx:307` |
| §5 E3 omitted `working` reads false | T1 (`TranscriptPane.tsx`) | T2 via App (D10) | covered | applied — `working = false` default at `src/renderer/src/transcript/TranscriptPane.tsx:63` |
