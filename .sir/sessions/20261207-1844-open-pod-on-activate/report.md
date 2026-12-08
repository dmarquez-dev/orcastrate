sir-sdlc 1.0.62 — Gate 3 report — 20261207-1844-open-pod-on-activate

**Decisions needed:** none blocking — all five escalations are resolved (E5 by amendment A1) with no deferred action, and both blocking findings closed within their revision rounds. Gate 3 asked a disposition on 5 findings in section 4 (a sixth there is withdrawn), on 1 item first seen at this gate (section 3) and on 1 note added to human check H2 (section 2); each answer is shown beside its item.

## 2. Acceptance criteria

107 criteria, 107 met (`validate.mjs criteria` over `manifest.json`). Every row is in `reviews/T1.md` to `reviews/T7.md`.

- **T1** · frontend · 23 criteria · 23 met
- **T2** · frontend · 16 criteria · 16 met
- **T3** · frontend · 8 criteria · 8 met
- **T4** · frontend · 11 criteria · 11 met
- **T5** · backend · 9 criteria · 9 met
- **T6** · test · 19 criteria · 19 met
- **T7** · test · 21 criteria · 21 met

**Amended criterion (1):**

- **T5 C6** · met · amended (A1) · injected defect, reviewer-reproduced: base last sentence put back at `notice.ts:64`; the unit test failed on the literal at `startup-reconciliation.test.ts:141:39`; the renderer file passed 3 of 3. A1 changed C6 from "both files failing" to the unit test file alone, the renderer file being a local-literal wording pin by design.

**Demonstrations (40 criteria in 33 rows, each in the review file's words; seven T7 criteria appear twice, under the injection they failed and with their own evidence):**

- **T1 C4** · injected defect, reviewer-reproduced: `workspace-provider.tsx:399` `? 'closed'` -> `? null` failed `a Pod listed as closed derives the composer state the contract states` (9 failed, 32 passed of 41); reverted and read back.
- **T1 C5** · injected defect, reviewer-reproduced: swapping `'resume'`/`'start'` at `workspace-provider.tsx:407-408` failed `reads start for a closed Pod with no session id and resume for one with a session id, in one reply` (`expected 'resume' to be 'start'`, 3 failed of 41); reverted and read back.
- **T1 C10** · injected defect, reviewer-reproduced: deleting the refusal block at `store.ts:838-845` failed `issues no IPC and resolves the NOT_RUNNING refusal` at `closed-pod-start.test.ts:133` (`podSend` length 1); reverted and read back.
- **T1 C17** · injected defect, reviewer-reproduced: removing the tombstone guard at `store.ts:756` failed the delete-while-pending test at `closed-pod-start.test.ts:267:65` (Pod present), positive control at :232 still passed (1 failed, 15 passed of 16); reverted and read back.
- **T2 C5** · injected defect, reviewer-reproduced: swapping the labels at `Composer.tsx:82-83` gave `Tests 2 failed | 33 passed (35)`, both label cases failing; reverted, `cmp` matched.
- **T2 C6** · injected defect, reviewer-reproduced: widening `Composer.tsx:356` with `|| state.disabledReason === 'beached'` gave `1 failed | 34 passed (35)` (`renders no Start or Resume control for beached`); reverted, `cmp` matched.
- **T2 C11** · injected defect, reviewer-reproduced: removing `inputRef.current?.focus();` from `handleStart` only gave `1 failed | 34 passed (35)`, failure at `Composer.test.tsx:526` (button where the textarea was expected); reverted, `cmp` matched.
- **T3 C2** · injected defect, reviewer-reproduced: `actions.openPod(` -> `actions.reconnectPod(` at `:116` gave `Tests 6 failed | 5 passed (11)`, this test with `expected [] to deeply equal [ [ 'pod-listed' ] ]`; revert `cmp_exit=0`.
- **T3 C3** · injected defect, reviewer-reproduced: swapping the prefixes at `:124-125` gave `Tests 2 failed | 9 passed (11)`, the two verb cases; revert `cmp_exit=0`.
- **T3 C4** · injected defect, reviewer-reproduced: key -> `'pod-close'` at `:118` only gave `Tests 2 failed | 9 passed (11)`, the two failure-path cases, `+ "key": "pod-close"`; revert `cmp_exit=0`.
- **T3 C5** · injected defect, reviewer-reproduced: moving the dismiss after `openPod` at `:115-116` gave `Tests 1 failed | 10 passed (11)`, this test; revert `cmp_exit=0`.
- **T4 C2** · injected defect, reviewer-reproduced: `App.tsx:304` -> `void reconnectPod(podId);` made the command exit 1, `Tests 3 failed (3)`; reverted, `cmp` IDENTICAL. All three fail on the notice assertion (`:99`, `:122`); two extra reviewer injections showed the call-count assertions can fail.
- **T6 C2, C3, C8, C11, C13, C14** · injected defect, reviewer-reproduced, under T6 C17(a): `workspace-provider.tsx:398-399` `status === 'closed' ? 'closed'` -> `? null`; C18 command exit 1, `Test Files 4 failed (4)`, `Tests 18 failed | 38 passed (56)`. Reverted; `cmp` against the snapshot 0.
- **T6 C4, C8** · injected defect, reviewer-reproduced, under T6 C17(b): `App.tsx:304` `void startPod(podId, verb);` -> `void reconnectPod(podId);`; exit 1, `Test Files 3 failed | 1 passed (4)`, `Tests 11 failed | 45 passed (56)`. Reverted; `cmp` against the snapshot 0.
- **T6 C17** · injected defect, reviewer-reproduced: injections (a) and (b) above, one live at a time, output kept in `reviews/T6.md`.
- **T6 C16** · reviewer-reproduced: `LC_ALL=C.UTF-8 grep -ciE '<pattern>'` printed `:0` on each of the four files; on the base copies (`git show 3791ccb:`) 0, 1, 2, 1, as predicted.
- **T6 C19** · injected defect: typecheck exit 0; the implementer's removal of `startVerb: null,` gave TS2741 at wording `:252` and the owned-file grep 1 (positive control).
- **T7 C1** · red step, reviewer-reproduced: `driveEveryAffordance` calls `clickIfPresent(user, watch, COMPOSER_START_TEST_ID)` before typing and sending; the podOpen sweep case passes; under C16 it fails "podOpen was never invoked".
- **T7 C2** · red step, reviewer-reproduced: podSend sweep case passes; red at base (`red-step.txt:147`); fails under C16.
- **T7 C3** · red step, reviewer-reproduced: podClose sweep case passes; red at base (`red-step.txt:128`); fails under C16.
- **T7 C9** · red step: message-alerting `:573-575` and relaunch `:141-144` give exactly `contracts/reconciliation-reason.ts:28`, as literals; the verbatim-notice test was red at base (`red-step.txt:2390`).
- **T7 C4, C6, C8, C10, C12, C13, C14, C16** · injected defect, reviewer-reproduced, under T7 C16: `workspace-provider.tsx:399` `? 'closed'` -> `? null`; C18 command exit 1, `Test Files 4 failed (4)`, `Tests 14 failed | 101 passed (115)`. Revert: restored with Edit; `cmp` against the snapshot exit 0.
- **T7 C5** · reviewer-reproduced: after create `podOpen` `[]`, after Start length 1, after send `podSend` length 1 and `podOpen` still 1; fails under C16 at `:890`.
- **T7 C7** · reviewer-reproduced: new test at `:317`, fixture `ccSessionId: 'cc-session-alpha'`, control `Resume`, literal `Pod resumed: Alpha`, `opens === 1`; fails under C16.
- **T7 C11** · reviewer-reproduced: new test at relaunch `:581`: control click, `world.calls.podOpen` `[RELAUNCHED_ID]`, textarea writable, no note, no control, Send enabled; fails under C16.
- **T7 C15** · reviewer-reproduced: describe renamed at pod-stop `:913`; `podOpen` `[]` after stop, Start, `world.calls.podOpen` `[stoppedPod]`; fails under C16.
- **T7 C4** · reviewer-reproduced, after revision round 1: the comment at `:704-722` now describes only the test it heads (`:723-744`).
- **T7 C6** · reviewer-reproduced: `message-alerting.e2e.test.tsx:287` checks control `Start`, `expectNotification('info', 'Pod started: Alpha')` as a literal, `opens === 1`, exactly 1 viewport item.
- **T7 C8** · reviewer-reproduced: E2 at `:439` checks the error notification by exact text, `queryByTestId('composer-error')` null, `expectNoAlertInPodHeader()`.
- **T7 C10, C12, C13** · reviewer-reproduced: renamed at relaunch `:506`, `:678`, `:752`; each asserts `expectClosedComposer('Start')`.
- **T7 C14** · reviewer-reproduced: renamed at pod-stop `:595`; readOnly true, `CLOSED_NOTE`, control `Start`, Send disabled.
- **T7 C17** · reviewer-reproduced: `LC_ALL=C.UTF-8` census printed nothing, exit 1; the control file matched 2 lines, including an upper-case one only `-i` catches; `Composer.tsx` count is 1; `git grep -niE '<pattern>' a1fdaa2 -- src tests` printed 24 lines in 13 files at base.
- **T7 C21** · reviewer-reproduced: printed nothing, exit 1; the control matched its 2 must-match lines and not the near-miss.

**Coverage** — as mapped at Gate 2, with no contract amended, and checked at Gate 3 (`coverage.md`):

- 22 of 23 definition-of-done rows `met`, and all 13 contract operations reached: 6 `called`, 3 `called (pre-existing)`, 1 `called (test seam)`, 3 `applied`; every Gate 2 prediction confirmed. A `called` row means something calls the operation, not that a user can reach it.
- **DoD 22** · uncovered at Gate 2, the orchestrator's (Gate 2 D3c) · applied after approval: the backlog row "Open a closed Pod when its tab is activated" is removed in the records commit.
- **DoD 23** · uncovered at Gate 2, the orchestrator's (Gate 2 D3c) · met: human check H1 passed, below.
- **`COMPOSER_START_TEST_ID`** · called (test seam): no application code outside `Composer.tsx` and `composer/index.ts` reads it; 10 test files do.

**Limits:** none — every verification command ran in the worktree.

**Human checks (2).** Gate 1 listed one (H1); one is added, H2, because T2's reviewer asked for the control's look and focus ring, which no test can see. No human check is open in `.sir/backlog.md`.

**Results:** H1 passed. H2 passed, with a note: hide Send while the Pod is not running and put the Start or Resume button in its place. That reverses Gate 2 D1 (E4); read back at this gate and **carried** to the backlog as its own work. Both were taken against the launch in step 1 as given.

The worktree is removed when this gate's closeout runs, so the worktree command below is live only until you answer. After the merge, run the same check from the main checkout with `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`.

1. Close any running Orcastrate. Launch the session's build with `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261207-1844-open-pod-on-activate run dev` (the `dev` script, `electron-vite dev`, read from `package.json`, not run by the session because it opens a window on your desktop). It opens your real profile database. This session adds no migration, and nothing is written until you click the control in step 3, which starts that Pod's real Claude Code process.
2. **H2.** The active Pod comes back closed after the restart. Its composer is read-only, with the note `This Pod is stopped. Start or resume it before sending a message.`, and below the note a button reading `Resume` (or `Start` for a Pod that has never run a turn). Send is still shown, disabled. **Pass:** the button is sized to its label with Send's look, as Reconnect is on a beached Pod; click into the textarea and press Tab, and the button shows a visible focus ring. **Fail:** a full-width or unstyled button, or no visible focus.
3. **H1.** Click the button. **Pass:** a notification reads `Pod resumed: <title>` (or `Pod started: <title>`), the note and the button go away, the composer becomes writable with the cursor already in it, and typing `/` with no click shows the slash-command list. Nothing is sent. **Fail:** no command list, focus left on the button, or any message sent.
4. Before you answer the approval: type `/exit` and press Enter in the Pod you started, so the next launch writes no "Orphaned" startup notice into it; close the app; stop the dev server in its terminal (Ctrl+C). A running server holds the worktree folder open.

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · fee5d87
- **T2** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · f866d16
- **T3** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · dc12f2e
- **T4** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 2 reviews · 1 round · 0 redispatches · 3791ccb, then 57c4e6e (revision round 1: T7 C17's census hit the comment at `App.tsx:309`; comment reworded)
- **T5** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · 8861646 (committed as 1be5e8f, message amended)
- **T6** · sir-test-engineer, then sir-reviewer · test · opus / opus · 2 reviews · 1 round · 0 redispatches · 647d4c8, then e6ef37c (revision round 1, chosen at Gate 3: the `wording.e2e.test.tsx` header and its "USER-VISIBLE STRINGS" block rewritten, comment-only)
- **T7** · sir-test-engineer, then sir-reviewer · test · opus / opus · 2 reviews · 1 round · 0 redispatches · 93c1c59 (revision round 1: blocking B1, the whole comment above the Start-failure test replaced)

Also dispatched: sir-architect (opus) once for the decomposition, and sir-git (haiku) eleven times: `init-session` and ten commit operations.

**Amendments (1):**

- **A1** · `manifest.json`, authorized by E5 · before: "T5 C6: run the command and report both files failing on the literal" · after: "report the unit test file `tests/unit/pod-manager/startup-reconciliation.test.ts` failing on the literal; the renderer file, a local-literal wording pin that never reads the constant, is not expected to fail."

**Change surface:** `a1fdaa2..e6ef37c`, 9 commits, 30 files changed, 1861 insertions, 605 deletions (`git diff --shortstat a1fdaa2..feat/open-pod-on-activate`, tip `e6ef37c`). The full diff is `git diff a1fdaa2..e6ef37c`. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare with the branch tip.

**First seen at this gate:** `src/renderer/src/__tests__/permissions.e2e.test.tsx:74` (`badges the asking Pod while another Pod is active…`) timed out at the 5000 ms default once in four full-suite runs, in the run that took about 1.9x the others (`reviews/T7.md`, C19 note). The session touches no file it shares, and it passed in the other three runs. Disposition: **carried** to the backlog.

## 4. Advisory findings

Contract gaps: 1

- `.sir/sessions/20261207-1844-open-pod-on-activate/contracts/start-actions.ts:104,107` (T3 A1): the contract exports the types `PodStartNotice` and `PodOpenKey`, but its source-homes list names no file for them, and T3 declared neither in source; the hook uses the literal values. Disposition: **dropped**.

Correctness risks: 3

- `src/renderer/src/composer/Composer.tsx:356` (T2 A1): the Start control renders on `state.startVerb !== null`, not on `disabledReason === 'closed'`, so a contract-breaking state (non-null `startVerb` with another reason) would show it. The contract's `onStart` docblock names this condition. Disposition: **dropped**.
- `src/shared/startup-reconciliation-notice.ts:29-30` (T5 A1): the file header names an earlier session (`2026-10-09-orcastrate-guard-hardening`), against the project lesson that docblocks name no session. Predates the task, outside the diff. Disposition: **carried** to the backlog.
- `src/renderer/src/__tests__/wording.e2e.test.tsx:6-10` (T6 A1): the header still says the strings asserted are contract constants, "never against a literal retyped in this file"; T6 adds more retyped literals (`CLOSED_SENTENCE`, `START_NAME`, `RESUME_NAME`), so the header is further from true. Staleness predates T6. Disposition: **fixed now**, T6 revision round 1 (`e6ef37c`), passed its re-review with 0 blocking.

Session conduct: 2

- T2 A2, withdrawn at Gate 3: the reviewer read a hashed `_start_` class in the C11 failure output as lesson 59 (CSS modules are a Proxy) not holding. Re-measured: `vitest.config.ts` sets no `css`, and vitest's transform for an unprocessed CSS module (`node_modules/vitest/dist/chunks/cli-api.CnMVyzaz.js:10042-10044`) returns a Proxy whose every key yields a `stable`-strategy string, which is the hashed name seen. Lesson 59 holds; not asked.
- T4 A1: the injection T4 C2 prescribes (`onStart` calls reconnect) is caught first by the notice assertion, so the criterion's own demonstration never reaches the call-count assertions at `pod-start.app.test.tsx:101-102` and `:124-125`; T7's review found the same masking under T7 C16 for C4, C6 and C8. Disposition: **carried**, to `.sir/lessons.md` at wrap.

Test and CI concerns: 7, in `reviews/T1.md`, `reviews/T4.md`, `reviews/T6.md` (one from the revision round's re-review) and `reviews/T7.md`.

Cosmetics: 2, in `reviews/T6.md` (from the revision round's re-review) and `reviews/T7.md`.

## 5. Metrics

- **userInteractions:** 5 — Gate 1, the E2 ask in discuss, Gate 2, the E5 ask in implement, and this gate, counted as it is presented. The closeout question is inside this gate; log lines from before 1.0.42 counted a push question separately.
- **escalationsRaised:** 5 — E1 to E5; none raised by this gate.
- **reviewRounds:** 3 — revision round 1 of T4, T6 (chosen at this gate) and T7, the sum of section 3's rounds.
