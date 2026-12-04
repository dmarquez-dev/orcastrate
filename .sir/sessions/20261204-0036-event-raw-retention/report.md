sir-sdlc 1.0.62 — Gate 3 report — 20261204-0036-event-raw-retention

**Decisions needed:** none — the one escalation (E1) was resolved at Gate 1 with no deferred action, and no blocking finding was raised.

## 2. Acceptance criteria

41 criteria across 2 tasks, all met (`validate.mjs criteria` on `manifest.json`: T1 31, T2 10).

- **T1** · database · 31 criteria · 31 met
- **T2** · test · 10 criteria · 10 met

Criteria resting on a demonstration: 7, in 7 demonstrations, each in the review file's own words.

- **T1 C10** · met · reviewer-reproduced: `WHERE raw <> 'null'` at schema.ts:1080 (`MIGRATION_9`) gives 1 failed / 6 passed, "leaves no events row with raw IS NOT NULL…" (`expected 1 to be +0`). Reverted.
- **T1 C11** · met · reviewer-reproduced: appending `ALTER TABLE events DROP COLUMN raw;` gives 2 failed / 5 passed: the C7 DDL test, and the C5 test with `no such column: raw`. Reverted and `cmp` identical.
- **T1 C12** · met · reviewer-reproduced: `DELETE FROM events WHERE raw IS NOT NULL;` gives 1 failed / 6 passed, the C6 test (`expected [ …(2) ] to deeply equal [ …(5) ]`). Reverted and `cmp` identical; the read-back is `1080:UPDATE events SET raw = NULL WHERE raw IS NOT NULL;`.
- **T1 C15** · met · reviewer-reproduced: putting the base raw column, placeholder and binding back into `SqliteEventStore.insertOne` (sqlite-event-store.ts:366-376) gives 2 failed / 24 passed, the C13 and C14 tests. Restored and `cmp` identical.
- **T1 C18** · met · reviewer-reproduced: re-adding the decode in `toEvent`, raw in `EventRow` and raw in `EVENT_COLUMNS` gives 1 failed / 25 passed, the C17 test. Both files restored and `cmp` identical.
- **T1 C19** · met · reviewer-reproduced: the `_omitted` destructure return at sqlite-event-store.ts:378 gives 2 failed / 24 passed, both "…carries the very raw it was given" tests. Restored and `cmp` identical; the read-back is `378: return { ...event, id: row.id, seq: row.seq };`.
- **T2 C4** · met · reviewer-reproduced, injected defect: `ae87642` was injected at :77, the only `a38c934` site. The C2 command exited 1, with `migration 9` and the not-vacuous test both failing on `could not read MIGRATION_9 from the shipped schema.ts blob` (`Tests  2 failed | 9 passed (11)`). The line was reverted and `cmp` against the pre-injection copy exited 0.

Every row is in `reviews/T1.md` and `reviews/T2.md`.

**Coverage** as mapped at Gate 2 and checked at Gate 3: definition-of-done rows 1-14 met by join; the three contract rows confirmed their predictions (`MIGRATION_9` applied through `MIGRATIONS`; `appendMany` and `readEvents` called (pre-existing) from `pod-manager.ts`). One exception:

- **Row 15** (backlog row :38 removed) · uncovered at Gate 2, accepted as the orchestrator's row (D2) · pending (removed by the Gate 3 backlog edit after approval); its settled value lands in `coverage.md`, and the grep result is recorded there.

**Limits:** none — every verification command ran in the worktree.

## 3. What ran

- **T1** · sir-database-engineer, then sir-reviewer · database · opus / opus · 1 review · 0 rounds · 0 redispatches · a38c934
- **T2** · sir-test-engineer, then sir-reviewer · test · opus / opus · 1 review · 0 rounds · 0 redispatches · d751f51

T1 was first committed as 618fc30 and then amended with a message-only change; a38c934 is the commit on the branch. `sir-git` ran on haiku for init-session and the three commit dispatches.

Change surface: `5fe4e18..d751f51` on `chore/event-raw-retention` (merge-base with `main` to the branch tip), 2 commits, 19 files changed, 476 insertions, 79 deletions. The full diff is `git diff 5fe4e18..d751f51`. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare.

## 4. Advisory findings

- test and CI concerns: 2, in `reviews/T2.md` (A1, A2).

## 5. Metrics

- **userInteractions** · 3 (Gate 1, Gate 2, Gate 3; the closeout question is inside Gate 3, and log lines from before 1.0.42 counted the push separately)
- **escalationsRaised** · 1
- **reviewRounds** · 0
