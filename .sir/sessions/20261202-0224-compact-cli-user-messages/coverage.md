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
| D1 07 committed byte-identical, no unredacted path | T1 (C1, C3) | covered | met — T1 C1, C3 met (21/21) |
| D2 fixture-corpus.md §1 names 07 and the script, additively | T1 (C4, C5) | covered | met — T1 C4, C5 met |
| D3 corpus README Files row and provenance for 07 | T1 (C9, C10) | covered | met — T1 C9, C10 met |
| D4 findings.json `fixtures[]` entry for 07, rest unchanged | T1 (C6, C7, C8) | covered | met — T1 C6, C7, C8 met |
| D5 capture-compact.mjs committed as-is, documented in probe/README.md | T1 (C2, C11, C12) | covered | met — T1 C2, C11, C12 met |
| D6 corpus census tests pass with seven captures, not weakened for 01–06 | T1 (C13–C21) | covered | met — T1 C13–C21 met |
| D7 replaying 07 yields 0 `user_message`; lines 15 and 16 each one `system` event | T2 (C2, C3, C4) | covered | met — T2 C2, C3, C4 met (20/20) |
| D8 unflagged `user` text still yields `user_message` | T2 (C5, C6) | covered; wording replaces discussion.md's "in the same capture", chosen at Gate 2 (D2: the 7 Calf prompts of 01–06 plus a hand-built unflagged prompt) | met — T2 C5, C6 met |
| D9 only strict boolean `true` reroutes | T2 (C7, C8, C17) | covered | met — T2 C7, C8, C17 met |
| D10 mixed and edge cases | T2 (C9–C13, C16, C18) | covered | met — T2 C9–C13, C16, C18 met |
| D11 full suite and typecheck exit 0 | T2 (C19, C20) | covered | met — T2 C19, C20 met |
| H1 `/compact` in a dev-build Pod shows no "You" row below the divider | human check | covered by observation; state: a Pod with at least three prior turns, action: send `/compact` | met — human check H1 passed at Gate 3, observed in the dev build launched as `npm --prefix <worktree> run dev` from the session worktree |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| §1 07 corpus entry (fixture plus `findings.json` entry) | T1 | T2 (C2–C4, C14 replay it) | covered | applied — read as data by the corpus replay (`tests/router/corpus.test.ts`) and by `COMPACT_FIXTURE` at `tests/router/cli-user-messages.test.ts:36`; a fixture has no call site |
| §2 `SYNTHETIC_USER_MESSAGE_SUBTYPE`, `REPLAYED_USER_MESSAGE_SUBTYPE` | T2 | T2 (`lane-router.ts` stamps them; its test reads them) | covered by its own defining task; kept as persisted vocabulary (Gate 2 D1); predicted `called` | called — `src/main/lane/lane-router.ts:990-991` (fallback search, absent at base); prediction confirmed |
| §3 routing rule, `LaneRouter.ingest` | T2 | T2 (`tests/router/cli-user-messages.test.ts`); product caller `pod-manager.ts:1508`, unchanged | covered; predicted `called` | called (pre-existing) — `src/main/pod-manager/pod-manager.ts:1508` (fallback search, present at `ab5a372`); prediction confirmed |
