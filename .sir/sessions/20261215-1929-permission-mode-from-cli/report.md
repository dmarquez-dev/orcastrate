sir-sdlc 1.0.62 — Gate 3 report — 20261215-1929-permission-mode-from-cli

**Decisions needed:** none. Both escalations were resolved with no deferred action: E1 at Gate 1, and E2 by amendment A1. Gate 3 asks a disposition on the 2 items the spec routed to the backlog, listed in section 3.

## 2. Acceptance criteria

- **T1** · backend · 27 criteria · 27 met
- **T2** · frontend · 18 criteria · 18 met

Below, 13 criteria in 12 rows carry a demonstration tag or an amendment. The verdicts are quoted from the review files.

- **T1-C5** · met · amended (A1, by E2: for a delivery to an open session, `push:podEvent` rises by exactly 1, the ingest's push; C15 and C16 keep whole-record equality): "`deliver`/`withIngestPush` (test :133-150) apply the +1 `push:podEvent` exception to the open-session cases only. C15 (:315) and C16 (:334) compare the whole record."
- **T1-C18** · met · red step: "In the implementer's `S/c18-red.txt` (RUN line names W), C6, C7, C14 and C17 fail on their row assertions (:149, :171, :186, :200 in the file as it stood then). Those assertions are unchanged in the final file. The run's other six failures came from C5's pre-amendment wording."
- **T1-C19** · met · injected defect, and (d) reviewer-reproduced: "All seven sites are named by exact text, and (g) names both disposed sites. Every run used the scoped single-file command." To reproduce (d), the reviewer deleted the `isAllowedPermissionMode` return. C9 and C10 then failed on the log assertion with `updatePod: CHECK constraint failed: permission_mode IN (...)`, and C8 failed on the push record (3 failed, 9 passed). Both files were restored and checked with `cmp` (exit 0).
- **T2-C2** · met · red step, reviewer-reproduced: "With it removed, workspace-provider.test.tsx fails at :227:32 with `expected +0 to be 1`." The file passes after the change, unmodified.
- **T2-C5** · met · reviewer-reproduced: each clause was shown to discriminate by its own injection, run alone. Changing Pod a's title fails `toEqual` at :98:23. Cloning the other rows fails Pod b's `toBe` at :99:31. An added `pods.commands` call fails the call-length map at :101:30.
- **T2-C6, T2-C11(a)** · met · injected defect: "Injection (a) removed store.ts:647. The C6 test then failed with a throw, not on state identity: `TypeError: Cannot read properties of undefined (reading 'permissionMode')`."
- **T2-C7, T2-C11(b)** · met · injected defect: under inject-b2 (store.ts:644 removed), the pre-release check (:163) and the precondition (:169) pass. The soft check (:174) fails. The last hard assertion (:175) fails with `expected 'bypassPermissions' to be 'default'`.
- **T2-C8, T2-C11(c)** · met · injected defect: "Injection (c) removed store.ts:648, and the C8 test failed on identity at test.ts:135:30."
- **T2-C9** · met · red step, reviewer-reproduced: "After two `start()` calls `listenerCount` is 1, after `stop()` it is 0, and a push after `stop()` keeps `toBe` (test.ts:181-194). Without the subscription the test fails at :186:52."
- **T2-C10** · met · red step: "Red run: the C5 test fails at :97 with `expected 'default' to be 'plan'`, and the C9 test fails at its listenerCount assertion with `expected +0 to be 1`."
- **T2-C12** · met · red step: "The red run fails on the badge-present `findByTestId` with `Unable to find ... pod-tab-bypass:pod-mode`."
- **T2-C13** · met · red step: "The absence is not vacuous: the red run found the real badge span under the same testId."

Every row is in `reviews/T1.md` and `reviews/T2.md`.

**Coverage**, as mapped at Gate 2, amended where an amendment changed a contract, and checked at Gate 3: 24 of 26 definition-of-done rows are met, and all 3 contract operations are called. A1 changed a criterion, not a contract.
- Row 25 · uncovered at Gate 2, D1 gave it to the orchestrator · applied after approval: F5 is removed from `.sir/backlog.md` in the records commit.
- Row 26 · uncovered at Gate 2, D1 gave it to the orchestrator · decided by human check H1.
- `emit.podPermissionMode` · `called (test seam)`: `pod-permission-mode.test.ts:91` and `pod-permission-mode.e2e.test.tsx:47`. It is a test-stub member, so it has no application caller. The `called` prediction is confirmed.

**Limits:** none. Every verification command ran in the worktree.

**Human checks.** Gate 1 listed one human check, and this gate asks for that one.

- **H1** · open. A Bypass Pod's tab badge follows plan mode in and out, across a reopen.
  1. Launch the session's build with `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261215-1929-permission-mode-from-cli run dev`. The command comes from `package.json`'s `dev` script (`electron-vite dev`). It was read, not run, because running it opens a window on your desktop. It opens your real profile database, so the Pod you create is a real row. This session adds no migration. After the merge, the same check runs as `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`.
  2. Create a throwaway Pod in **Bypass permissions** mode on a scratch folder. Pass: its tab shows the bypass badge.
  3. Ask the agent to call the `EnterPlanMode` tool. Pass: the badge disappears without a reload. Fail: the badge stays.
  4. Close the Pod and open it again. Pass: the badge stays absent, because the row now says `plan`. Fail: the badge returns.
  5. Ask the agent to finish its plan and call `ExitPlanMode`, and allow the card if one appears. Pass: the badge reappears, because the CLI restores the pre-plan mode, `bypassPermissions`. Fail: no badge.
  6. If the agent will not call `EnterPlanMode`, the check is *not observable*, not failed.
  7. Delete the throwaway Pod. Stop the dev server before you answer the approval, because `finish` removes the worktree after the merge.

## 3. What ran

- **T1** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · 7414e61
- **T2** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · e135d73
- Other dispatches:
  - sir-architect (opus) did the decomposition.
  - sir-git (haiku) ran `init-session`, `commit-T1` and `commit-T2`.
  - T1 was dispatched a second time after E2's amendment. T2 was sent back once before its review, to make C11(b) meet its letter under every reading. Neither was a crash.
- Amendment (1): A1, from E2, changed `manifest.json` T1-C5.
  - Before: "'pushes nothing' means the whole `h.attemptedCounts()` record (helpers.ts:353-360) is equal before and after the delivery."
  - After: "the same, except that for a delivery to an open session (C8-C13) `push:podEvent` rises by exactly 1 (`guard('ingest', ...)`, pod-manager.ts:1441 at 63c504a); C15 and C16 keep whole-record equality."
- Change surface:
  - `63c504a..e135d73` on `fix/permission-mode-from-cli`: 2 commits, 16 files changed, 820 insertions, 8 deletions (`git diff --stat 63c504a..e135d73`).
  - The full diff is `git diff 63c504a..e135d73`.
  - Under PR mode no local merge is made. GitHub performs the merge after this gate closes, so there is no merged-tree comparison here.
- Backlog on approval:
  - Row F5 (20261112-2120-composer-slash-autocomplete) is removed, because this session's definition of done covers it.
  - The moved-citation sweep found no other row that cites a file this diff touched.
- Spec routing, two items the spec's *Not in scope* sent to this gate. Both were re-measured at `e135d73`:
  - **S1**: `refreshPods` writes a `pods.list` answer unfiltered. An answer requested before a delete and received after it re-lists the deleted Pod's tab. T2's tests work around this and do not fix it.
  - **S2**: stale channel counts. Three of the four sites the spec named are still stale:
    - `store.test.ts:558`, "all five channels", where the store now subscribes eight;
    - `panel-store.test.ts:682`, "the other five", where `EVENT_CHANNELS` now has nine keys;
    - `tests/unit/pod-manager/helpers.ts:308`, "a sixth method", where `Pushes` now has eight.

    The fourth, `render.test.tsx:31`, is accurate: its minimal provider wires exactly the five channels it names (`render.test.tsx:45-49`). It is dropped from the row.

## 4. Advisory findings

- test and CI concerns: 2, in `reviews/T1.md` and `reviews/T2.md`.

## 5. Metrics

- **userInteractions** · 4: Gate 1 with E1 inside it, Gate 2, the E2 escalation, and this gate. The closeout question is part of this gate.
- **escalationsRaised** · 2
- **reviewRounds** · 0
