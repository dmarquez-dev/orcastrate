sir-sdlc 1.0.62 — Gate 3 report — Small

**Decisions needed:** none.

## 2. Acceptance criteria

- **C1** · met: one unconditional `useCallback` at `App.tsx:139-145`, before the `if` block, nothing in `Workspace` returns early before it; deps `[actions, jumpPodId]` with `jumpPodId = session?.podId` (`:138`); guards `undefined` and calls `actions.jumpToLane(jumpPodId, laneId)`; both panes get it (`:263`, `:287`); `grep -c useCallback src/renderer/src/App.tsx` prints 2 and the old arrow's text counts 0; `actions` is built once at `store.ts:284` and passed through at `workspace-provider.tsx:146`.
- **C2** · met · red step: `jump-to-lane-identity.e2e.test.tsx` mounts through `mountWorkspace`, a `vi.mock('../transcript/TranscriptPane')` wrapper records the primary pane's `onJumpToLane` and renders the real pane, the test pushes with `api.emit.podEvent` to Bravo's Matriarch lane and waits with `findByText`; positive control at `:238` (`toBeGreaterThan`), identity at `:239` (`toBe`); `TranscriptPane` is not memoized (`TranscriptPane.tsx:61`), so the control is honest. At base, before `App.tsx` changed, only `:239` failed.
- **C3** · met · injected defect, reviewer-reproduced: the `useCallback` turned into a plain arrow failed the test at `:239:31` with "expected [Function jumpToLane] to be [Function jumpToLane] // Object.is equality", the control at `:238` passed, the other two tests passed; reverted, `cmp` IDENTICAL.
- **C4** · met · injected defect, reviewer-reproduced: `actions.jumpToLane(jumpPodId, laneId);` replaced by `void actions;` failed the C4 test at `:259`, through the `not.toBeNull` check in `expectFollowerShowing` at `:201`, while the identity test still passed; reverted, IDENTICAL.
- **C5** · met · injected defect, reviewer-reproduced: dropping the Pod id from the deps failed the test at `:287` post-switch (the implementer's injection, which meets the letter); the reviewer's own injection froze the Pod id in a `useRef` set once when it first becomes defined, deps `[actions]`, and under it the identity test and C4 stayed green and only C5 failed, "the follower pane should be showing explorer: expected null not to be null", at `:201` via `:287`, so the test catches a callback frozen onto the first Pod; reverted, IDENTICAL.
- **C6** · met: `git status --porcelain --untracked-files=all` lists `App.tsx`, the new test file and the session's own `session.json`, nothing else; the session-path grep printed 0 for `App.tsx`'s added diff lines and 0 for the new test file, checked first on three sample lines; `npm run typecheck` exited 0; `npm test` exited 0 with 229 files and 3783 tests passed, the new file running 3 tests.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 revision rounds · not yet committed (one `commit-task` after approval)
- Change surface, against `HEAD`: `git diff --stat HEAD -- src/renderer/src/App.tsx src/renderer/src/__tests__/jump-to-lane-identity.e2e.test.tsx` prints 16 insertions and 4 deletions across 1 tracked file; `git status --short -- <same files>` shows `src/renderer/src/__tests__/jump-to-lane-identity.e2e.test.tsx` untracked, which the diff cannot show and was read directly: 290 lines in 1 new file, 306 lines added in all. The diff is `git diff HEAD -- src/renderer/src/App.tsx`.
- Under PR mode the merge happens on GitHub after this gate, so no local merged-tree comparison is made.
- Backlog: the `20261221-2358-real-session-load` row asking for a stable `jumpToLane` identity is removed, applied after approval: its check, `grep -c useCallback src/renderer/src/App.tsx`, now prints 2 where it printed 0. No other backlog row names a touched file.

## 4. Advisory findings

- test and CI concerns: 1
  - `src/renderer/src/__tests__/jump-to-lane-identity.e2e.test.tsx:287`: the injection that drops the Pod id from the deps also fails C4 at `:259`, because the callback is then created while no Pod is active and stays a no-op, so that injection alone does not show `:287` catches a callback stuck on the wrong Pod; the reviewer's frozen-ref injection under C5 does. The "line 287" failures surface first at `:201`, inside `expectFollowerShowing`.
