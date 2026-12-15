sir-sdlc 1.0.62 — Gate 3 report — Small

**Decisions needed:** none blocking — E1 was answered at Gate 1 with no deferred action, and Gate 3 asks a disposition on 1 finding in section 4.

## 2. Acceptance criteria

- **C1** · met: `refreshPods` (store.ts:690-704) filters `result.value` through `deletedPods` once, then writes that list to `state.pods`, uses it for the first-tab pick (`orderPods(pods)[0]`) and resolves `{ ok: true, value: pods }`; the fail-closed path, the `'loading'` write and the error path are untouched.
- **C2** · met: store.ts:1219 adds `if (this.deletedPods.has(pod.id)) return;` before `update`, so no commit happens and no listener fires; every other line of `applyPod` is unchanged. `openPod` keeps its own check at :806, and its docblock (:794-797) now gives `applyPod`'s own refusal as the reason, which is true.
- **C3** · met: the field docblock (:252-258) names every reference that refuses (patchRuntime, refreshPods, applyPod, and also onPodPermissionMode, openPod, setActivePod); rule 1 (:630-635) now says "defence in depth" and the check at :649 stays. The C3 `git grep` printed nothing (exit 1); the same grep at `HEAD` printed store.ts:630 and :786 (positive control).
- **C4** · met · injected defect, reviewer-reproduced: the test at store.test.ts:2546 holds `pods.list` across a successful delete of pod-2 and asserts `toEqual([ROW_1, ROW_3])` on both `state.pods` (:2557) and the resolved value (:2558).
- **C5** · met · injected defect, reviewer-reproduced: the test deletes the active pod-1 (asserting `activePodId` is null), then resolves `[ROW_3, ROW_1, ROW_2]`, where pod-1 is first by `tabOrder`, and asserts `activePodId` is `'pod-2'` at :2576.
- **C6** · met · injected defect, reviewer-reproduced: the deleted-Pod reconnect test asserts pod-2 is absent at :2611; the near-miss fails the delete with `failInvoke('podDelete', …)`, which returns before the tombstone, and asserts `toContain(resolved)` at :2630. The near-miss passed under injection (c).
- **C7** · met: in pod-permission-mode.test.ts the title (:140) and the precondition (:168, now `.not.toContain('a')`) are rewritten, and the final assertion is `expect(store.getState()).toBe(afterRelease)` (:172); the diff touches only hunks inside that test.
- **C8** · met · injected defect, reviewer-reproduced: all three injections reproduced in the tree, each reverted with `cmp` against a scratch copy exiting 0. (a) `pods: result.value` failed :2557 ("expected [...3 items] to deeply equal [...2 items]"); (b) `orderPods(result.value)[0]` failed :2576 ("expected null to be 'pod-2'"); (c) deleting :1219 failed :2611 ("expected true to be false"), plus the extra update test at :2654. Each first failing line is the assertion the criterion names.
- **C9** · met: `npm --prefix … test` showed RUN `C:/Users/dmarq/Development/Repos/orcastrate` and 206/206 files, 3421/3421 tests passed; `npm --prefix … run typecheck` exited 0 for both the node and web projects.
- **C10** · met: the pipeline printed 0 (predicate checked on 3 sample lines: it counted the 2 that should match); `git status --porcelain --untracked-files=all` lists only the three handed files as modified, plus the untracked session directory.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · uncommitted (Small commits once, after approval)
- Red step (implementer): before store.ts was touched, 5 tests failed (store.test.ts:2557, :2576, :2611, :2654 and pod-permission-mode.test.ts:168) and the near-miss passed.
- Change surface: `git diff --stat HEAD -- src/renderer/src/state/store.ts src/renderer/src/state/store.test.ts src/renderer/src/state/pod-permission-mode.test.ts` prints 3 files changed, 184 insertions(+), 20 deletions(-); `git status --short --` over the same list shows the three as modified and no new file. The full diff is `git diff HEAD --` over that list. Under PR mode GitHub performs the merge.
- Departure from the Gate 1 card: its default "openPod's own tombstone check (:795) and its docblock stay as they are" conflicted with its own work item 3, because the openPod docblock (then :786) gave `applyPod` appending the row as the reason for the check, which the approved `applyPod` guard makes false. C2 keeps the check and rewords that one sentence; it was written into the criteria before dispatch.

## 4. Advisory findings

- session conduct: 1
  - T1: the implementer added a fifth test (a held `pods.update` across a delete, store.test.ts:~2634-2656) that no criterion asks for. It is in an owned file, passes, and failed under injection (c). Scope note only.
- test and CI concerns: 1
  - src/renderer/src/state/pod-permission-mode.test.ts:140: the rewritten test no longer catches the loss of rule 1 (store.ts:649). With :649 deleted the whole file passed (5/5), because Pod `a` is now absent from `pods` and rule 2 returns first at both pushes. C3 only requires that the check stays, and it does; but the defence-in-depth check is no longer guarded by this test. Other files were not surveyed for a test that guards it.
- cosmetics: 1
  - src/renderer/src/state/store.ts:632-633: rule 1's "the row writers already refuse deleted ids" does not cover `onPodStatus` (store.ts:528-537), which writes rows without a tombstone check. Harmless, since it only maps rows already present and cannot re-add one, but the sentence reads as a universal.
