sir-sdlc 1.0.62 — Gate 3 report — 20261217-0057-calf-steering

**Decisions needed:** none — D1 is answered (carry the Stopped-label row that E3 deferred, as `spec.md`'s *Not in scope* quotes it), and the 7 section-4 dispositions are answered: 2 fixed in T6 revision rounds 1 and 2, 1 carried to lessons, 4 dropped.

## 2. Acceptance criteria

- **T1** · backend · 36 criteria · 36 met
- **T2** · backend · 41 criteria · 41 met
- **T3** · frontend · 32 criteria · 32 met
- **T4** · frontend · 26 criteria · 26 met
- **T5** · test · 19 criteria · 19 met
- **T6** · backend · 11 criteria · 11 met, C3 as amended by A1, re-verified after revision rounds 1 and 2

45 criteria rest on a demonstration, in 24 rows (where several criteria name one injection, they share a row):

- **T1 C7** · met · injected defect: separator at `calf-relay.ts:47` changed to `'\n'`; scoped run failed on the C2 `toBe` (`calf-relay.test.ts:20`); reverted and read back
- **T1 C13** · met · injected defect: `stopTask: async () => {}` at `sdk-bridge.ts:98`; C11 and C12 tests red; reverted and read back
- **T1 C20** · met · injected defect: deleted `this.#assertRunning('stopAgent');` at `pod-runner.ts:490`; C15 and C16 tests red (`calf-control.test.ts:49`); reverted and read back
- **T1 C21** · met · injected defect: appended `.catch(() => undefined)` at `pod-runner.ts:491`; C17 test red ("resolved instead of rejecting", `:98`); reverted and read back
- **T1 C26** · met · injected defect: `userMessage(framed)` at `pod-runner.ts:508` changed to `userMessage(text)`; C23 test red (`:154`); reverted and read back. T1's five demonstrations rest on the implementer's report, which named site, shape and scoped command for each; the reviewer did not re-inject.
- **T2 C30, C33** · met · injected defect: dictated loop injected after `pod-manager.ts:1213`; first failure `calf-control.test.ts:399`, C30's post-call `toContain('req-consent')`; reverted (`cmp` IDENTICAL)
- **T2 C26, C34** · met · injected defect: append and send swapped (`:1215-1216`); failed at `pod-manager/calf-control.test.ts:127`, C26's assertion; reverted
- **T2 C23, C35** · met · injected defect: raw `text` appended at `:1215`; first failure line 324, C23's assertion; reverted
- **T2 C13, C20, C36** · met · injected defect: "is not running" throw deleted at `:1236`; stopCalf and sendToCalf rows at lines 267 and 280 failed via `expectRefusal` line 122; reverted
- **T3 C5, C6, C7, C23** · met · injected defect: `status === 'running'` clause deleted at `LaneRow.tsx:74` (only occurrence); C5-C7 failed at `:150`; reverted IDENTICAL
- **T3 C4, C24** · met · injected defect: `kind === 'calf'` clause deleted at `LaneRow.tsx:73`; C4 failed at `:132`; reverted IDENTICAL
- **T3 C15, C25** · met · injected defect: `draft.trim()` at `CalfControls.tsx:90`; C15 failed at `:293` (received `"rerun it"`)
- **T3 C17, C26** · met · injected defect, reviewer-reproduced: `setDraft('');` in the `false` branch (`CalfControls.tsx:94`); reviewer re-injected: one failure, C17 at `:334`, `expected '' to be 'rerun it'`. The reviewer also injected `focusNext.current = null` in the `false` branch, which failed at :335.
- **T3 C27** · met · injected defect: `LaneRail.styles.test.ts` passes; `color: #ff0000;` at `LaneRail.module.css:474` failed at `:66` and `:721`; reverted IDENTICAL
- **T4 C4, C18** · met · injected defect: `text.trim()` at `store.ts:959` (only occurrence); C4's test failed at `store.test.ts:1670`; reverted `cmp` 0
- **T4 C8, C19** · met · injected defect: constant message at `calf-actions.ts:55` (in `useCalfStop` only); C8's test failed at :123; reverted `cmp` 0
- **T4 C12, C20** · met · injected defect, reviewer-reproduced: dismiss removed at `calf-actions.ts:52`; reviewer reproduced: 1 failed / 7 passed, C12's test at `calf-actions.test.tsx:175`; reverted `cmp` 0
- **T5 C1, C2, C3, C10** · met · injected defect, reviewer-reproduced: with `onStop={() => {}}` in `App.tsx`, C1 red at `calf-steering.e2e.test.tsx:154` (`expected [] to deeply equal [[ 'pod-bravo','lane-calf-early' ]]`), C2 at :164, C3 at :175; C10 passes `data-routing-mode === 'inline'` at :187 and fails at :194
- **T5 C4, C5, C6, C7, C13** · met · reviewer-reproduced: `App.tsx:236` `onSteerSend={() => Promise.resolve(true)}` (web tsc exit 0); C6's own test red at its first assertion :238, `expected [] to include 'lane is not running'`; under it C4 failed at :210, C5 at :225, and C7's positive control at :257; reverted IDENTICAL
- **T5 C8** · met · injected defect, reviewer-reproduced: `lane.agentId !== null` clause dropped at `LaneRow.tsx:75`: failed at :278
- **T5 C9** · met · injected defect, reviewer-reproduced: `lane.kind === 'calf'` clause dropped at `LaneRow.tsx:73`: failed at :293
- **T5 C11** · met · red step: ordered list at `panes.e2e.test.tsx:308-312`; red step at `733aa02` per the implementer; discrimination under C14
- **T5 C12** · met · injected defect: `toBe(24)` :609, `toBe(21)` :611; implementer's injection at :488
- **T5 C14** · met · reviewer-reproduced: at `LaneRow.tsx:182-189` the `<CalfControls>` mount was replaced with hand-written Steer-then-Stop buttons keeping the test ids (web tsc exit 0); C11's own test failed at `panes.e2e.test.tsx:308`; reverted IDENTICAL. Swapping the buttons at `CalfControls.tsx:122-141` also failed at :308; reverted IDENTICAL

One criterion was amended:

- **T6 C3** · met · amended (A1): the redirect sentence now reads "Steer it and then Stop it" in place of "Stop it and then Steer it"; `D:354-366` carries every clause and `D:361` is the Steer-then-Stop sentence, with `D` the design spec.

Every row lives in `reviews/T1.md` to `reviews/T6.md`.

**Coverage**, as mapped at Gate 2, amended where an amendment changed a contract (none did), and checked at Gate 3: 14 of 15 definition-of-done rows met. All 25 contract rows are `called`, 8 of them `called (test seam)` for the C1 test seams, and every prediction was confirmed. Exceptions:

- **DoD 14** · uncovered at Gate 2, given to the orchestrator (D4) · applied after approval: the records commit's `.sir/backlog.md` hunk removes the "Kept deferred: direct Calf steering" row
- **DoD 15** · uncovered at Gate 2, routed to a Gate 3 human check (D4) · met: H1's four parts passed

**Limits:** none — every verification command ran in the worktree.

**Human checks.** One, H1, as Gate 1 listed: one check of four parts. Gate 1's first part said the lane would close "as stopped", and D2 at Gate 2 changed that to Done. Answered at this gate: (a), (b), (c) and (d) passed, observed against `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261217-0057-calf-steering run dev` at `49dfb28`. The first attempt could not be made. The recipe had the Calf run `sleep 120`, which the Bash tool blocks as a standalone sleep before any permission check, so no card could appear. The answer was taken on a third asking, with the Calf running `node -e "setTimeout(() => console.log('done'), 90000)"` in its place. No note was given on when the Matriarch called `SendMessage`. Revision rounds 1 and 2 changed only the design spec, so nothing H1 observed moved.

H1 · Stop, a steer and a Calf permission prompt, in the real app:

1. Launch `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261217-0057-calf-steering run dev`. It opens your real profile database. This session adds no migration, but the Pod you create is a real row, so delete it afterwards. After the pull request merges, the same check runs from the main checkout as `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`.
2. Create a Pod in a throwaway folder in the `default` permission mode, and press "Show system events" on the Matriarch transcript so system rows are drawn.
3. Ask the Matriarch to dispatch one agent whose only job is to run the Bash command `node -e "setTimeout(() => console.log('done'), 90000)"` in the foreground, not in the background, and report back. A Calf lane opens in the rail, running, with Stop and Steer on its row.
4. (d) The Calf's Bash call raises a permission card in the Calf's own lane. Pass: the card is in that lane, as before this session.
5. (c) With the card still open, press Steer, type `after the sleep, also print the date`, and press Enter. Pass: the input closes, `Sent to the Matriarch to relay` shows, a "You" turn holding the framed relay text appears in the Matriarch transcript, and the card stays open. Note when, if at all, the Matriarch calls `SendMessage`: by D3 it can only do so once its Agent call returns.
6. Allow the card, then press Stop on the Calf row within the 90 seconds.
7. (a) Pass: `Stop requested` shows, and within a few seconds the lane closes and reads "Done" (D2), and its Stop and Steer leave the row.
8. (b) Pass: the Matriarch transcript shows a `task_notification` system row for that task, with status stopped.
9. Fail: the permission card missing or answered by the steer, the steer reaching the Pod composer, no notice, an error notice, or a lane that stays running after Stop.
10. Stop the dev server before you answer the approval, so nothing holds the worktree open when it is removed.

## 3. What ran

- **T1** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · b54a508
- **T2** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · bdddd63
- **T3** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · fc06da4
- **T4** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · 733aa02
- **T5** · sir-test-engineer, then sir-reviewer · test · opus / opus · 1 review · 0 rounds · 0 redispatches · 49dfb28
- **T6** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 3 reviews · 2 rounds · 0 redispatches · 9e937e8, then 08d52b6, then 95b5088

In implementation T6 was dispatched twice. The second dispatch followed E5 and amendment A1, to add the Steer-then-Stop sentence, and was not a crash recovery. T6 ran restricted: it grepped its own two docs only and ran no build, test or injection. T6's revision rounds 1 and 2 were this gate's fix-nows. Revision round 1 reworded "is no way round this" in design spec 5.3 and was committed as `08d52b6`. Its review is the `## Round 2` heading in `reviews/T6.md`, and that review raised the second finding. Revision round 2 reworded the `agent_id` sentence at :220 and was committed as `95b5088`. Its review is `## Round 3`. Both rounds are docs-only. No test reads the design spec (`git grep -l -e orcastrate-design -e protocol-findings feat/calf-steering -- src tests probe` finds only comments), so the suite run at `49dfb28` stands for the code.

Also dispatched: sir-architect for the decomposition (opus), and sir-git for `init-session`, `commit-T1` to `commit-T5`, `commit-T6` (three times) and `amend-T3` (haiku). `amend-T3` rewrote T3's commit message from `2d0f124` to `fc06da4` with the tree unchanged, because the body claimed the prefill callback was removed while `App.tsx` still wired `steerFromLane`.

**Amendments: 1**

- **A1** · `manifest.json` · authorised by E5 · T6 C3 ended "to redirect a running Calf, Stop it and then Steer it, since a stopped agent resumes on receiving `SendMessage`." It now ends "to redirect a running Calf, Steer it and then Stop it: the steer waits in the input stream, the Stop makes the Agent call return, and the Matriarch then relays the steer with `SendMessage`, since a stopped agent resumes on receiving `SendMessage`."

**Change surface:** `56f0720..95b5088` (`git merge-base main feat/calf-steering` to the branch tip), 8 commits, 54 files changed, 3265 insertions, 242 deletions. `git diff 56f0720..95b5088` gives the full diff. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare.

**Backlog citations this diff moved:** T6 moved the design spec's deferred list down 49 lines, so the three "Kept deferred" rows that cite it, `:445`, `:446` and `:451`, take `:494`, `:495` and `:500` in this gate's backlog edit. The fourth row citing it, the Calf-steering row, is removed by DoD 14.

**Record gap:** `log.md` has no `REVIEW T1 round=1` line. The command meant to append it sent its output to `/dev/null`, and `reviews/T1.md` records the round instead.

## 4. Advisory findings

**Contract gaps: 1**

- `src/renderer/src/lanes/CalfControls.tsx:77-80`: pressing Steer again closes the form and clears the draft, where contract C3 says only "toggles" (T3). Re-measured at `49dfb28`: confirmed. Opening always starts from an empty draft (`setDraft('')` at `:82`), so the cleared draft is never visible either way. Dropped.

**Correctness risks: 2**

- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:364-365` at `49dfb28`: "Sending the turn with the SDK's `priority: 'now'` is no way round this" now follows the Steer-then-Stop sentence, so "this" no longer clearly points back to "A steer alone therefore does not redirect a Calf mid-task" (`:360`) (T6). Re-measured at `49dfb28`: confirmed. Fixed now, in revision round 1 (`08d52b6`).
- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:220` at `08d52b6`: `agent_id` "is recorded even though MVP does not yet act on it" is now false, because Stop hands it to `Query.stopTask` and Steer puts it into the relay turn (T6, raised by the review of revision round 1). The sentence was already there at `56f0720`. Fixed now, in revision round 2 (`95b5088`).

Withdrawn after re-measure: T6's second advisory finding said that "Stopping a task that has already finished, or one the CLI does not know, is answered as a success" (`:335-337`) describes a case the user's Stop cannot reach. The manager checks the lane's own status, and a lane stays `running` until the CLI's terminal notification is routed, so a Stop pressed as the task finishes does reach a finished task.

**Session conduct: 4**

- T3 C27 in `manifest.json` cites "the frontend discipline's token rule", and none exists: `grep -c -e token -e Token` on `disciplines/frontend.md` prints 0 (T3 review). The operative checks held. Dropped.
- T4's reviewer left its C20 injection live for about a minute while its background `npm test` ran. That run's only failures were the 5 in T5's two files, so the result was unchanged, but the run was not isolated (T4 review). T5's review ran no unscoped suite while an injection was live. Carried to `.sir/lessons.md`.
- T5 C14 in `manifest.json` names `LaneRow.tsx` as the injection site, but the Stop/Steer order is decided at `CalfControls.tsx:122-141`, as `spec.md`'s Assumptions row already recorded. The reviewer ran a hand-written replacement there and the swap in `CalfControls.tsx` (T5 review). Dropped.
- `log.md` has no `REVIEW T1 round=1` line, because the append command sent its output to `/dev/null` (`reviews/T1.md`). Dropped.

**Test and CI concerns: 2**, in `reviews/T2.md` and `reviews/T4.md`. `reviews/T2.md` also holds two notes, A-3 and A-4, which are observations rather than findings.

**Cosmetics: 2**, in `reviews/T2.md` and `reviews/T5.md`.

## 5. Metrics

- **userInteractions** · 5: the session's stops, which are the pre-session question that picked the backlog row, Gate 1, Gate 2, the E5 escalation, and Gate 3 with its closeout question inside it
- **escalationsRaised** · 5: E1 at Gate 1, E2 to E4 at Gate 2, and E5 during implementation
- **reviewRounds** · 2: T6's revision rounds 1 and 2, this gate's fix-nows
