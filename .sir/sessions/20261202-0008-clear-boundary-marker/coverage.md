# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Single shared definition, no imports | T1 (C1, C2); T3 (E5, E6) | covered | met (T1 C1, C2; T3 E5, E6) |
| 2. /clear stored with cleared marker on both carriers | T1 (C3, C5, C10) | covered | met (T1 C3, C5, C10) |
| 3. /compact stored with compacted marker, compact_metadata kept | T1 (C4, C6, C11) | covered | met (T1 C4, C6, C11) |
| 4. CLI system line bearing a marker is malformed | T1 (C7, C8; control C9) | covered | met (T1 C7, C8, C9) |
| 5. CLI subtypeMarker cannot pose as a boundary | T1 (C10, C11, C12) | covered | met (T1 C10, C11, C12) |
| 6. Router pure; PERMITTED_SHARED_MODULES names the module | T1 (C13) | covered | met (T1 C13) |
| 7. Third independent exemption shows marker-bearing events | T2 (D1-D3, D5-D7, D9, D10) | covered | met (T2 D1-D3, D5-D7, D9, D10) |
| 8. Unmarked CLI vocabulary stays hidden | T2 (D4, D8) | covered | met (T2 D4, D8) |
| 9. Divider copy and separator row | T2 (D11-D15) | covered | met (T2 D11-D15) |
| 10. Earlier rows above, no truncation, not counted hidden | T2 (D16, D17) | covered | met (T2 D16, D17) |
| 11. Falsified pins rewritten | T1 (C3, C10); T2 (D8) | covered | met (T1 C3, C10; T2 D8) |
| 12. Single-definition guard | T3 (E1-E8) | covered | met (T3 E1-E8) |
| 13. No new EventType, no migration | orchestrator: no task can prove an absence across the range | uncovered; orchestrator (accepted at Gate 2, D2), evidence `git diff --stat d77d027..<tip> -- src/shared/contracts src/main/store` prints nothing, positive control the same command with `src/main/lane` added prints that path; recorded in this cell at Gate 3 | met (orchestrator's row): `git -C <repo> diff --stat d77d027..feat/clear-boundary-marker -- src/shared/contracts src/main/store` printed nothing at tip `01bec63`; the control adding `src/main/lane` printed 3 files (`lane-router.test.ts`, `lane-router.ts`, `purity.test.ts`), 229 insertions, 28 deletions |
| 14. Repo-wide typecheck and full suite | T3 (E9, E10); scoped T1 C17, T2 D22 | covered | met (T3 E9, E10; T1 C17; T2 D22) |
| 15. No .sir/sessions path or session id in src/tests/probe | T1 (C16); T2 (D21); T3 (E11) | covered | met (T1 C16; T2 D21; T3 E11) |
| 16. H1: /clear and /compact each show one divider in a dev-build Pod | orchestrator: human check | uncovered; orchestrator (accepted at Gate 2, D2), observed by the user in `npm --prefix <worktree> run dev` (real profile DB, no migration, so no schema change); result recorded in the Gate 3 report | met (human check H1): observed by the user against `npm --prefix <worktree> run dev`, one "Conversation cleared" and one "Conversation compacted" divider with earlier rows above; the CLI's compact summary rendering as "You" turns was seen too and carried to the backlog (pre-existing at d77d027) |
| 17. Backlog F2 removed | orchestrator: the Gate 3 backlog edit | uncovered; orchestrator (accepted at Gate 2, D2), end state `removed at Gate 3` read from the records commit's `.sir/backlog.md` diff, not `met` before approval | removed at Gate 3: the F2 row is deleted from `.sir/backlog.md` in the records commit's diff (applied after approval) |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `CONVERSATION_CLEARED_SUBTYPE` | T1 | T2 | covered, predicted called | applied: read only from data positions, the `CONVERSATION_BOUNDARY_MARKERS` list (`src/renderer/src/transcript/transcript-filter.ts:320-323`, read by `conversationBoundaryOf`) and the `DIVIDER_COPY` map keys (`TranscriptEventItem.tsx:43-46`); prediction refuted |
| `CONVERSATION_COMPACTED_SUBTYPE` | T1 | T2 | covered, predicted called | applied: the same two data positions, `transcript-filter.ts:320-323` and `TranscriptEventItem.tsx:43-46`; prediction refuted |
| `ConversationBoundarySubtype` | T1 | T2 | covered, predicted called | called: `src/renderer/src/transcript/transcript-filter.ts:360` (`conversationBoundaryOf`'s return type) and `TranscriptEventItem.tsx:57` (`ConversationDivider`'s prop); prediction confirmed |
| `CONVERSATION_CLEARED_DIVIDER` | T1 | T2 | covered, predicted called | applied: a `DIVIDER_COPY` map value (`src/renderer/src/transcript/TranscriptEventItem.tsx:44`), read by `ConversationDivider`; prediction refuted |
| `CONVERSATION_COMPACTED_DIVIDER` | T1 | T2 | covered, predicted called | applied: a `DIVIDER_COPY` map value (`TranscriptEventItem.tsx:45`), read by `ConversationDivider`; prediction refuted |
| `ConversationBoundaryPayload` | T1 | T2 | covered, predicted called | called: `src/main/lane/lane-router.ts:999` (`boundaryPayload`'s return type), found by the whole-repo fallback after the first search left only the test fixture `test-fixtures.ts:196`; absent at base `d77d027`; prediction confirmed |
