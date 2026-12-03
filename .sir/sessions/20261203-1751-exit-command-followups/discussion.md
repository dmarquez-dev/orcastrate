# exit-command-followups

Clear the four follow-up rows that 20261202-2053-composer-exit-command appended to `.sir/backlog.md` (lines 40-43 at main `0618657`): two renderer races on the `/exit` and send-opens-Pod paths, one false test comment, and the stale orphaned-Pod notice copy.

## Context

PR mode · gh ready. No CLAUDE.md or auto-memory line overrides the PR closeout (preflight printed `claudeMd: []`, `memory: []`).

Each row was re-read against main `0618657` on 2026-12-03 before Gate 1:

- **Line 40.** `sendComposer` in `src/renderer/src/state/store.ts` (declared at :852) computes `opensFirst` at :867-869, awaits `api.pods.open` at :878, and at :890 skips `store.applyPod(opened.value)` when `store.deletedPods.has(podId)`, but :892 then runs `api.pods.send(podId, text)` regardless. A Pod deleted while its open was in flight is still sent to.
- **Line 41.** The `/exit` branch of `onSend` in `src/renderer/src/App.tsx` (:288-291) calls `stopPod(podId)` and, on success, `actions.setComposerText(podId, '')`. Nothing guards a second Enter while the stop is in flight (a second `pods.close`), and the unconditional clear wipes text typed while the stop ran.
- **Line 42.** `src/renderer/src/__tests__/message-alerting.e2e.test.tsx:381` reads "raised under any other key, or none, would stand beside the second". That is false for a different stable key, because `addOrReplace` in `NotificationProvider.tsx` replaces on any matching key.
- **Line 43.** `src/shared/startup-reconciliation-notice.ts:60` declares `'Orphaned. Press Open to start this Pod again.'`; the Open control was removed by 20261202-2053. `git grep -n "Press Open" -- src tests` printed 5 lines: that declaration and the four verbatim pins at `relaunch.e2e.test.tsx:144`, `message-alerting.e2e.test.tsx:596`, `transcript/startup-reconciliation.test.tsx:63`, `tests/unit/pod-manager/startup-reconciliation.test.ts:141`.

Lessons that bind this work: the marker may be declared only in `src/shared/startup-reconciliation-notice.ts` (`tests/unit/pod-manager/marker-single-definition.test.ts` scans for the literal) — check whether the orphaned notice text falls under that guard before tests restate it; `deletedPods` tombstones refuse runtime writes for a deleted Pod (`store.ts` `patchRuntime`); run the full suite as `npm --prefix <worktree> test`.

## Decisions

- Track: Standard (Gate 1, recommended option).
- Branch: `fix/exit-command-followups`, `branchType` `fix`.
- Scope is exactly backlog lines 40-43. Out of scope: line 38 (fork removal, pending the migration 5 column decision), line 39 (events retention, a design call), lines 28-37 (deferred design or SDK-blocked rows).
- Line 40: `sendComposer` returns before `api.pods.send` when `store.deletedPods` holds the Pod after the open resolves. Test: delete the Pod while a deferred `pods.open` is pending; `podSend` stays `[]`, and the test fails with the guard removed.
- Line 41: a second `/exit` for a Pod whose stop is in flight is ignored (per Pod, keyed by `podId`); after a successful stop the draft is cleared only if it is still an exit command (`isExitCommand`). Default placement: a guard beside `onSend` in `App.tsx`, unless the spec phase finds `usePodStop` already tracks an in-flight stop, in which case reuse that. Tests: Enter twice on `/exit` sees `podClose` once; text typed during a deferred stop is kept.
- Line 42: reword the S6 comment to say the test pins a stable key, and name `pod-lifecycle-actions.test.tsx` as where the literal `pod-close` is pinned. Check: `git grep -n "under any other key" -- src` prints nothing.
- Line 43: the notice becomes exactly `Orphaned. Send a message to start this Pod again.`, and the four verbatim pins follow. Check: `git grep -n "Press Open" -- src tests` prints nothing.
- Gates: repo-wide `npm run typecheck` and `npm test` on the final task. Implementers and reviewers on opus, sir-git on haiku.
- No human checks planned; every change is covered by a test.
- At Gate 3, the four rows are removed from `.sir/backlog.md` as done.
