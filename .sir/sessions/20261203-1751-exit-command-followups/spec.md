# exit-command-followups

Clear the four follow-ups 20261202-2053-composer-exit-command left in `.sir/backlog.md`: two renderer races on the send-opens-Pod and `/exit` paths, one false test comment, and the orphaned-Pod notice that still names a removed Open control.

## Context

Measured at base `0618657` (main):

- `sendComposer` (`src/renderer/src/state/store.ts:852`) opens a closed Pod first, skips `applyPod` at :890 when `store.deletedPods` holds the Pod after the open resolves, but still calls `api.pods.send` at :892. A Pod deleted while its open was in flight is sent to.
- `onSend`'s `/exit` branch (`src/renderer/src/App.tsx:288-291`) calls `stopPod` and on success clears the draft unconditionally (:290). Nothing stops a second Enter issuing a second `pods.close` while the first is in flight, and text typed during the stop is wiped. `usePodStop` (`src/renderer/src/pods/pod-lifecycle-actions.ts:29`) keeps no in-flight record.
- `message-alerting.e2e.test.tsx:381` claims an info "raised under any other key, or none, would stand beside the second" — false for any other stable key, since notifications replace on a matching key.
- `STARTUP_RECONCILIATION_REASON` (`src/shared/startup-reconciliation-notice.ts:57-60`) ends `Orphaned. Press Open to start this Pod again.`; the Open control was removed by 20261202-2053. The sentence is pinned verbatim in four test files, and two comments (`startup-reconciliation-notice.ts:54`, `tests/unit/pod-manager/startup-reconciliation.test.ts:135`) justify it by the Open control.

## Definition of done

1. A Pod deleted while its `pods.open` is in flight is sent nothing (`podSend` stays `[]`), and the test is shown failing with the guard removed. (T1)
2. `sendComposer`'s docblock and inline comment describe the post-open deleted-Pod check. (T1)
3. A second `/exit` while that Pod's stop is in flight issues no second `pods.close`, shown failing with the guard removed. (T2)
4. Text typed during a deferred stop is kept; a draft that is still an exit command when the stop resolves is cleared. (T2)
5. The in-flight record is released on success and on failure, per `podId`. (T2)
6. The existing `/exit` suites still pass, and the comment above `onSend`'s `/exit` branch states what the code does. (T2)
7. The orphaned notice reads `… marked Orphaned. Send a message to start this Pod again.`, its first two sentences unchanged. (T3)
8. The four verbatim pins follow as literals, and `Press Open` is gone from `src`, `tests` and `probe`. (T3)
9. Both comments that justified the `Open` wording are rewritten truthfully. (T3)
10. The S6 comment says the test pins a stable key and names `pod-lifecycle-actions.test.tsx` as where `pod-close` is pinned. (T3)
11. `npm --prefix <worktree> run typecheck` and `npm --prefix <worktree> test` exit 0 at the tip. (T3)
12. At Gate 3, the four backlog rows this session closes are removed from `.sir/backlog.md` and nothing else in it is removed by this item. (orchestrator; end state written at the Gate 3 records edit)

## Scope

The four backlog rows above, as decided in `discussion.md`.

### Not in scope

- Backlog rows for fork removal (pending the migration 5 column decision), events retention (a design call), and the older deferred design or SDK-blocked rows.
- The value `sendComposer` resolves in the deleted-during-open race (see Assumptions).
- Any change to `usePodStop`, `closePod`, or the frozen `renderer-state.ts` contract.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Does `usePodStop` already track an in-flight stop the `/exit` guard could reuse? | No; the guard goes beside `onSend` in `App.tsx`, keyed by `podId` | repo | `src/renderer/src/pods/pod-lifecycle-actions.ts:29-55` |
| Does the marker single-definition guard scan the notice text? | No; it scans only the `startup_reconciliation` literal, so the four test pins may restate the sentence | repo | `tests/unit/pod-manager/marker-single-definition.test.ts:60`, `:105` |
| Does "the notice becomes exactly `Orphaned. Send a message…`" replace the whole reason or its last sentence? | Its last sentence; the first two sentences of `STARTUP_RECONCILIATION_REASON` stay | repo + judgment | `src/shared/startup-reconciliation-notice.ts:57-60`; `discussion.md` cites only the :60 fragment |
| What does `sendComposer` resolve in the deleted-during-open race? | Left unspecified: it resolves, sends nothing, and the Pod stays off the list; nothing reads the value | repo | `src/renderer/src/App.tsx:294` (`void actions.sendComposer(podId)`) |
| How does the post-stop clear read the Pod's current draft? | Left to the implementer (a per-Pod ref in `App` mirroring `composer.text` is the likely route); no accessor is added to the state barrel | repo | `src/renderer/src/state/index.ts:5-13`, `:17-19` (barrel exports exactly the frozen surface, pinned by a test) |
| Can T1 and T2 run at once in one worktree? | Yes: typecheck writes no build output and vitest writes only its cache; neither task's injection reaches the other's scoped tests | repo + judgment | `package.json:16-19`; `.sir/lessons.md:19` |
| Do criteria measure with `git grep`, as `discussion.md` wrote the checks? | No; with `grep -rn` over the same roots, because engineer agents refuse git; the tracked population is the same | repo | `.sir/lessons.md:52` |
| Is `startup-reconciliation-notice.ts:54` the only comment justifying the `Open` wording? | No; `tests/unit/pod-manager/startup-reconciliation.test.ts:135` repeats it, and T3 rewrites both | repo | `grep -rn "names .Open."` over `src`, `tests`, `probe` printed those 2 lines at base |

## Contracts

None. No task consumes an interface another task declares: T1 and T2 share no code path, and T3 touches only copy, comments and literals.

## Open questions

None.
