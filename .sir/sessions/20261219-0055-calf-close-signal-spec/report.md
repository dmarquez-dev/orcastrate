sir-sdlc 1.0.62 — Gate 3 report — Small

**Decisions needed:** none blocking — Gate 3 asks a disposition on 1 finding in section 4.

## 2. Acceptance criteria

- **C1** · met: the word diff against `ff0ec22` changes only the last sentence of the section 8 row at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:456`, from "no terminal `system`/`task_updated`." to "no terminal `system`/`task_updated` or `system`/`task_notification`.", and every other sentence of the row is byte-identical. The reviewer checked the condition against the code: `onTurnBoundary` orphans only Calves still `running`, and a lane closed by `task_notification` alone is `done` or `stopped`.
- **C2** · met · reviewer-reproduced: bullet lines `:469-:475` name both close signals and attribute the `task_notification` close to the synthetic tests in `src/main/lane/lane-router.test.ts` (`:608`, `:628-629` and `:648` assert a running Calf closed by `task_notification`). The fixture reason was confirmed two ways: a structural census found 7 of 7, with a near-miss control predicting and printing `total=3 preceded=1`, and a replay of all 8 fixtures through the real router printed `lane_closed on task_notification=0 on task_updated=7`, with fixture 03 minus its terminal `task_updated` as the positive control printing `on task_notification=1`. The bullet's other claims are kept per the word diff.
- **C3** · met: every line of the bullet (`:466-:478`) is at most 79 wide (79, 73, 71, 67, 77, 79, 69, 78, 76, 79, 79, 75, 79), raw and CR-stripped widths agreeing. Lines `:466-:469` are untouched, and `:470-:478` are a greedy fill from the insertion point to the end of the paragraph; the reviewer read "only as far as the insertion forces" that way, since keeping the old breaks would have needed a short "The" line.
- **C4** · met: `git grep -n -e "system./.task_updated" -- docs/superpowers/specs/2026-08-18-orcastrate-design.md` prints the same 3 hits at base and in the working tree (`:171`, `:456`, `:470`), and all 3 now name `system`/`task_notification`. `:173` and `:177`, where `task_updated` has no `system/` prefix, are near-misses that correctly do not match. A three-needle census found no other sentence that states a Calf close signal with only `task_updated`.
- **C5** · met: `git diff --stat ff0ec22` gives 1 file, 10 insertions and 6 deletions, and the word diff touches only `:456` and `:470-:478`. `git status --porcelain` shows that file modified and the untracked session directory, nothing else.
- **C6** · applied after approval: the 20261218-2305-calf-stopped-status row asking for this change is removed from `.sir/backlog.md` in this session's commit, and the `.sir/log.md` line names it as closed.

## 3. What ran

- **T1** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · not committed yet (the one commit follows approval)
- Gate 1: Small, confirmed, with no decision batched. The default that section 9 attributes the `task_notification` close to the synthetic tests, not to fixture replay, stood.
- Change surface: `git diff --stat HEAD -- docs/superpowers/specs/2026-08-18-orcastrate-design.md` gives 1 file changed, 10 insertions and 6 deletions. `git status --short --` over the same file shows it modified and no new file. The full diff is `git diff HEAD -- docs/superpowers/specs/2026-08-18-orcastrate-design.md`.
- Backlog citations this diff moved: the spec grew by 4 lines above its deferred list, so the three 20261105-0107-design-decisions-sweep "Kept deferred" rows citing it are re-cited in this session's commit, `:503` to `:507`, `:504` to `:508` and `:509` to `:513` (read with `sed -n '505,514p'` on the working tree). No other row names the touched file.
- Under PR mode, GitHub performs the merge after this gate, so there is no local merged tree to compare.

## 4. Advisory findings

**Session conduct: 1**

- T1 review: the reviewer was not handed the implementer's report, so it could not judge whether the implementer's scratch writes stayed in its own scratch directory. The orchestrator listed that directory: it holds exactly the three files the implementer reported, `check.py`, `design-before.md` and `notif.py`.

**Test and CI concerns: 1**

- `tests/router/lifecycle.test.ts:143-164`: nothing pins the new universal "in every capture a `task_notification` follows its own task's terminal `task_updated`" directly. A future capture whose `task_notification` closed a lane would fail this per-fixture status check, which expects `orphaned` where there is no terminal `task_updated`, so the claim would go stale loudly rather than silently.

**Cosmetics: 1**

- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:473-474`: "in every capture under `tests/fixtures/protocol/` a `task_notification` follows its own task's terminal `task_updated`" is true but reads as if every capture holds one. Only 5 of the 8 `.ndjson` captures carry a `task_notification` (01, 02, 03, 05, 06), so the claim is vacuously true for 04, 07 and 08.
