sir-sdlc 1.0.62 — Gate 3 report — 20261202-2053-composer-exit-command

## 1. Decisions needed

**D1:** append the event-retention row that E3 deferred (definition-of-done 25)? E3 stored no options, so its deferred action is offered as written:

- **Append as written** ← *recommended*: `2026-12-03 20261202-2053-composer-exit-command Add retention to the profile database's events table. /clear now hides earlier rows without deleting them, and the profile measured at Gate 1 held raw at about 1.7 times payload (17,351,826 against 10,254,363 bytes) with one day adding 25 MB. Two routes: stop storing raw beside payload, or prune events older than a cutoff. Recommended: first list what reads OrcaEvent.raw (git grep -nw raw -- src), and drop raw if nothing outside debugging needs it. Check, read-only on the profile db: SELECT sum(length(payload)), sum(length(raw)), count(*) FROM events.` It carries E3's condition into work a later session can route, with its own measurement inlined.

Gate 3 also asks a disposition on 5 findings in section 4.

## 2. Acceptance criteria

- **T1** · database · 10 criteria · 10 met
- **T2** · backend · 11 criteria · 11 met
- **T3** · frontend · 16 criteria · 16 met
- **T4** · frontend · 17 criteria · 17 met
- **T5** · frontend · 15 criteria · 15 met, C8 as amended by A1
- **T6** · test · 17 criteria · 17 met

86 of 86 met. 29 criteria rest on a demonstration, in 27 rows:

- **T1 C6** · met · reviewer-reproduced, injected defect: `MAX(` → `MIN(` at line 558 only → `expected 2 to be 4` (and `expected 1 to be 3` cross-Pod), 2 failed / 7 passed; restored, `cmp` exit 0
- **T1 C7** · met · reviewer-reproduced, injected defect: `clearedMarker: CONVERSATION_CLEARED_SUBTYPE` → `CONVERSATION_COMPACTED_SUBTYPE` at line 567 (the only bind) → `expected 4 to be 2`, `expected 2 to be null`, 7 failed / 2 passed; restored, `cmp` exit 0
- **T2 C2** · met · injected defect, reviewer-reproduced: implementer deleted `req.fromLatestClear = fromLatestClear;` at validate.ts:209, and separately `if (false && …)` in `readEvents`, each → 3 failed / 7 passed; reviewer reproduced with `afterSeq = clearSeq` at the same `readEvents` site → 3 failed / 7 passed (`expected 5 to be 4`); reverted, `cmp` IDENTICAL
- **T2 C8** · met · injected defect, reviewer-reproduced: removing `await this.#dispose(podId);` at pod-manager.ts:476 (inside `deletePod`) → `expected +0 to be 1` (implementer and reviewer runs); reverted, `cmp` IDENTICAL
- **T3 C2** · met · red step: `npx --prefix W vitest run --root W src/renderer/src/state/workspace-provider.test.tsx -t "composer state for every PodStatus"` → `expected 'true/not-opened' to be 'false/null'`, 1 failed / 5 passed
- **T3 C3** · met · injected defect: implementer removed the whole `if (opensFirst)` block (the only one in store.ts) → 3 failed / 5 passed; reverted, `cmp` IDENTICAL
- **T3 C8** · met · injected defect: implementer deleted the field at the only `events.read` in store.ts → 1 failed / 149 passed; reverted, `cmp` IDENTICAL
- **T3 C12** · met · injected defect, reviewer-reproduced: implementer `>` → `<` (one site); reviewer `if (latest === null) latest = event.seq;` at workspace-provider.tsx:340 → `expected '2,3,4,5' to be '4,5'`, 1 failed / 6 passed; restored, `cmp` IDENTICAL
- **T3 C13** · met · injected defect: implementer changed the cut test at :339 to `=== null` → both cases failed; reverted, `cmp` IDENTICAL
- **T4 C1** · met · red step: against unchanged PodTab.tsx, 8 failed — closed/beached at :134, idle/running/waiting at :135; not re-run by the reviewer (base PodTab.tsx imports the deleted run-control.ts)
- **T4 C5** · met · red step: idle/running/waiting failed at :153, closed/beached passed — as the criterion predicted
- **T4 C8** · met · reviewer-reproduced: `git show 0ef5631:src/renderer/src/pods/PodTab.tsx` lines 351-368 vs tip 246-263, `diff` empty
- **T4 C10** · met · injected defect, reviewer-reproduced: `Pod stopped: ${title}` → `Pod closed: ${title}` at pod-lifecycle-actions.ts:50 → 1 failed / 4 passed; reverted, `cmp` IDENTICAL
- **T4 C11** · met · injected defect: implementer's injection `message: 'Pod stopped', key` → `'Pod closed'` at :47 turned it red
- **T4 C12** · met · injected defect: the criterion's success-prefix demonstration cannot redden this test; the implementer's extra injection (key `pod-close` → `pod-open` at :42, the only `pod-close` error notify) did
- **T4 C13** · met · injected defect, reviewer-reproduced: `actions.reconnectPod(podId)` → `actions.openPod(podId)` at :74 → 2 failed / 3 passed; reverted, `cmp` IDENTICAL
- **T4 C14** · met · injected defect: implementer's injection at the key on :76 turned it red
- **T4 C17** · met · reviewer-reproduced: exact command, EXIT=0, RUN names W, 10 files / 121 tests passed
- **T5 C1** · met · red step: module-not-found before the file existed
- **T5 C2** · met · injected defect: at the single `return` (exit-command.ts:20), dropping `.trim()` failed the whitespace case; adding `.toLowerCase()` failed '/Exit' and '/EXIT'; each reverted, `cmp` IDENTICAL
- **T5 C4** · met · injected defect: dead `onClick` failed 2 tests; `cmp` IDENTICAL
- **T5 C5** · met · injected defect: forcing always-render at Composer.tsx:307 failed both cases
- **T5 C7** · met · injected defect: `commands={commands}` → `commands={slashCommands}` at App.tsx:261 failed it; `cmp` IDENTICAL
- **T5 C8** · met · amended (A1: names both routes, Esc then Enter, and Enter to accept the row then Enter again) · injected defect, reviewer-reproduced: implementer `&& false` at App.tsx:288; reviewer `isExitCommand(composer.text.toUpperCase())` at the same site → 3 failed / 3 passed, `expected [] to deeply equal [ [ 'pod-bravo' ] ]`; reverted, `cmp` exit 0
- **T6 C2** · met · reviewer-reproduced: a `pod-tab-stop` button injected as first child of `<li>` at PodTab.tsx:153 → pod-open.e2e "renders no pod-tab-open or pod-tab-stop element…" failed, other 8 passed; restored, `cmp` IDENTICAL
- **T6 C4** · met · reviewer-reproduced: `if (opensFirst) {…}` in `sendComposer` (store.ts:877-891) replaced by `void opensFirst;` → `expected [ 'send pod-alpha hello' ] to deeply equal [ 'open pod-alpha', …(1) ]`, plus 3 other open-path tests red; restored, `cmp` IDENTICAL
- **T6 C11, C12, C13** · met · reviewer-reproduced, one injection: cut nulled at workspace-provider.tsx:357 → `expected <p class="_eventText_…"></p> to be null`; restored, `cmp` IDENTICAL

Every row lives in `reviews/T1.md` to `reviews/T6.md`.

**Coverage, as mapped at Gate 2, amended where an amendment changed a contract, and checked at Gate 3:** 23 definition-of-done rows met by their tasks' verdicts and 8 of 8 contract operations called, one of them `called (pre-existing)` (`sendComposer`, from `App.tsx:294`) and one `called (test seam)` (`COMPOSER_RECONNECT_TEST_ID`, from seven test files). Every prediction confirmed. Exceptions, all orchestrator rows uncovered at Gate 2:

- **24** spec.md carries the inventory · met: spec.md:9-21 holds the five `PodStatus` values and seven action rows, each with a base route and a verdict
- **25** Gate 3 appends the retention row · applied after approval: the edit D1 decides
- **26** Gate 3 rewrites row :38 · applied after approval: the row is rewritten to name only fork removal and its schema decision, in the same backlog edit

A `called` row means something calls the operation, not that a user can reach it.

**Limits:** none — every verification command ran in the worktree.

**Human checks.** Gate 1 listed none; both below were added by reviewers, because each is a visual property no test asserts.

Launch: `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261202-2053-composer-exit-command run dev` (read from `package.json`'s `dev`, `electron-vite dev`, and not run here, since it opens an Electron window on your desktop). It opens your real profile database; this session adds no migration, so nothing is applied to it, but any Pod you open is a real Claude Code session and `/exit` or Delete act on real Pods. After the PR merges the same check runs as `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`. The worktree goes when this gate closes, so stop the dev server, and leave no terminal standing in the worktree folder, before you answer the approval.

- **H1 (T4) Pod tab glyphs**
  1. Launch as above, with one running Pod and one closed Pod in the Pod bar.
  2. Look at each Pod tab's trailing controls.
  3. Pass: each tab shows exactly the fork glyph and the red × Delete, at the same glyph size and trailing inset, with no gap where the play/pause control used to be. Fail: a gap, a third control, or the two glyphs at different sizes or insets between the two tabs.
- **H1 (T5) Reconnect button on a beached Pod**
  1. Launch as above and select a Pod whose process has died (beached), if your profile has one.
  2. Look at the Composer's disabled note.
  3. Pass: a Reconnect button sized to its label sits below the note. Fail: the button stretches across the Composer column.
  4. If no Pod is beached, say so: this check then has no route to make it without killing a Pod's process.

## 3. What ran

- **T1** · sir-database-engineer, then sir-reviewer · database · opus / opus · 1 review · 0 rounds · 0 redispatches · 82f51f0
- **T2** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · 174b26d
- **T3** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · 29896c9
- **T4** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · 0eac764
- **T5** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · d25ebdd
- **T6** · sir-test-engineer, then sir-reviewer · test · opus / opus · 1 review · 0 rounds · 0 redispatches · d2ac931

T1 and T2 ran beside T4, each restricted to its own half of the typecheck and to scoped vitest runs. T4's first commit was `d07a85e`; its message was amended at readback to `0eac764` with the tree unchanged. Every commit went through sir-git on haiku.

**Change surface:** `0ef5631..d2ac931` (`git merge-base main feat/composer-exit-command` to the branch tip), 6 commits, 53 files changed, 2969 insertions, 1412 deletions. `git diff 0ef5631..d2ac931` prints it in full. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare.

**Amendments: 1.**

- **A1** · manifest.json · authorised by E5 · T5 C8 before: "typing '/exit' and pressing Enter on an 'idle' Pod calls pods.close once and does not call pods.send"; after: "typing '/exit' and submitting it by either route (Esc then Enter; Enter to accept the row then Enter again) calls pods.close once and does not call pods.send; a single Enter with the list open accepts the row (renderer-view.ts:387 at 29896c9)"

## 4. Advisory findings

Correctness risks: 4

- `src/renderer/src/state/store.ts:890` (T3 A2): a Pod deleted while its open is in flight still gets `pods.send` after the open resolves; the result lands in an ignored patch
- `src/renderer/src/App.tsx:288-292` (T5 A3): `/exit` has no `sending` guard, so a second Enter mid-stop calls `pods.close` again, and the clear after a successful stop overwrites text typed during the stop
- `src/renderer/src/__tests__/message-alerting.e2e.test.tsx:379-381` (T6 A1): the S6 comment says an info under any other key would stand beside the second; true for no key, false for a different stable key, so the test pins "a stable key", not `pod-close` (pinned at `pod-lifecycle-actions.test.tsx:126`)
- `src/shared/startup-reconciliation-notice.ts:60` (T6 A2): an orphaned Pod's notice still reads "Orphaned. Press Open to start this Pod again." and that control no longer exists; outside every task's ownership, and pinned verbatim by the relaunch and message-alerting e2e tests, `tests/unit/pod-manager/startup-reconciliation.test.ts` and `transcript/startup-reconciliation.test.tsx`

Session conduct: 1

- T4 C12 (manifest.json, T4 A2): the demonstration C12 names, a success-prefix change, cannot fail C12's failure-path test, and "its one site" sits beside C15's two `Pod stopped` sites; the implementer covered it with site-named extra injections

Test and CI concerns: 5, in `reviews/T1.md`, `T2.md`, `T4.md` and `T5.md`.

Cosmetics: 2, in `reviews/T3.md` and `T6.md`.

## 5. Metrics

- **userInteractions** · 5: Gate 1's two cards, Gate 2, the E5 escalation, and this gate, the closeout question inside it
- **escalationsRaised** · 5: E1 to E4 at Gate 1, E5 during implement
- **reviewRounds** · 0: the sum of section 3's rounds
