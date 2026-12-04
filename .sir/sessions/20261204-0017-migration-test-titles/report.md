sir-sdlc 1.0.62 — Gate 3 report — Small

## 1. Decisions needed

**D1 (E1):** C3 bans "any version number" in the migration-4.test.ts:380 title, but C3's own text asks for the wording "migrating a v3 database". The "v3" names the `makeV3Database` fixture the test starts from, and it is not a count of versions. Is the "v3" allowed?

- **Amend C3 to ban version counts and lists, and record C3 met on the current title** ← *recommended*: the backlog row asks for no "version count that the next migration will falsify", and migration 9 cannot falsify "v3". C3's own required wording contains "v3". This costs one amendment (A1) and no re-dispatch.
- **Keep C3 as written and retitle without a digit**: for example "migrating an earlier-schema database leaves schema_version reading every version up to the current one". This meets the letter of C3 but drops which fixture the test starts from, and costs a re-dispatch and a re-review.

## 2. Acceptance criteria

- **C1** · met: the title at migration-2.test.ts:53 is now "migration 2 widens the permission_mode CHECK to the four modes". It has no "head of the list" and no version count, and the third expect (lines 56-58) asserts that `migration(2)` contains the four-mode CHECK.
- **C2** · met: the title at migration-3.test.ts:226 is now "leaves versions 1 and 2 with their original applied_at". "appends only version 3" is gone, no later version is counted, and the claim is asserted at lines 237-238.
- **C3** · not met on its letter, pending D1: the title at migration-4.test.ts:380 is now "migrating a v3 database leaves schema_version reading every version up to the current one". It drops "appends only version 4" and matches what the expects at 386-393 assert, but "v3" is a version number, which C3's text bans while also asking for that wording.
- **C4** · met: `git diff --numstat` shows `1 1` for each of the three files, and `git diff` shows only the three it() title lines changed, with no assertion line in any hunk.
- **C5** · met · reviewer-reproduced: `git grep -nE "head of the list|appends only version" 5c3d173 -- tests/unit/store` printed 3 matches (m2:53, m3:226, m4:380). The same grep on the working tree printed nothing and exited 1.
- **C6** · met · reviewer-reproduced: `npm --prefix <root> test -- <three files>` printed "Test Files  3 passed (3)" and "Tests  40 passed (40)" (10, 14 and 16 per file). A base count of it() calls (`git grep -cE "^\s*it\(" 5c3d173 -- <three files>`) gave 10/14/16, which agrees with the implementer's before-run of 3 files and 40 tests.

## 3. What ran

- **T1** · sir-test-engineer, then sir-reviewer · test · opus / opus · 1 review · 0 rounds · uncommitted
- Change surface, uncommitted on branch `test/migration-test-titles` against `HEAD` (5c3d173): `git diff --stat HEAD -- tests/unit/store/migration-2.test.ts tests/unit/store/migration-3.test.ts tests/unit/store/migration-4.test.ts` gives 3 files changed, 3 insertions, 3 deletions. `git status --short` over the same paths shows the three files modified and no new file. The full diff is `git diff HEAD -- <those three paths>`.
- Under PR mode GitHub performs the merge after this gate closes, so this report has no local merged-tree comparison.

## 4. Advisory findings

- correctness risks: 1
  - tests/unit/store/migration-2.test.ts:54-55, migration-3.test.ts:234 and 240, migration-4.test.ts:392-393: when migration 9 lands, all three tests go red, because each hardcodes the version list `[1..8]` / `'1,2,3,4,5,6,7,8'` and `CURRENT_SCHEMA_VERSION` 8. The new titles stay accurate through that change; only the assertions need updating. This was true before the session.
- cosmetics: 1
  - tests/unit/store/migration-2.test.ts:53, migration-3.test.ts:226, migration-4.test.ts:380: each new title claims less than its body checks. None mentions the version-list or current-version expects. This is not an overclaim.
