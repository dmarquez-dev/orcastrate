# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3.

     Every `|` inside a cell is written `\|` — an evidence cell naming a
     `grep ... | wc -l` otherwise splits the row. After writing, mask every
     `\|` and then check that each data row's field count equals the
     header's: a count that splits on raw bytes counts the escape too and
     rejects a row that renders correctly. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Runner `stopAgent` over `SdkSession.stopTask` / `Query.stopTask` | T1 (C9, C11-C21) | covered | met: T1 C9, C11-C21 met (`reviews/T1.md`) |
| 2. `sendToAgent` pushes one framed turn, resolves `{ supported: true }` | T1 (C10, C22-C27) | covered | met: T1 C10, C22-C27 met (`reviews/T1.md`) |
| 3. One source for the relay wording, asserted verbatim | T1 (C1-C8) | covered | met: T1 C1-C8 met (`reviews/T1.md`) |
| 4. Manager stop and send, refusals, framed `user_message` with echo armed | T2 (C5-C29, C34-C36) | covered | met: T2 C5-C29, C34-C36 met (`reviews/T2.md`) |
| 5. Consent: a steer answers no open permission request | T2 (C30-C33) | covered | met: T2 C30-C33 met (`reviews/T2.md`) |
| 6. Two IPC channels, preload, stub API, channel counts read 24 | T2 (C1-C4, C39), T5 (C12) | covered | met: T2 C1-C4, C39 and T5 C12 met (`reviews/T2.md`, `reviews/T5.md`) |
| 7. `WorkspaceActions.stopCalf` / `sendToCalf`, no `steerFromLane` | T4 (C1-C6) | covered | met: T4 C1-C6 met (`reviews/T4.md`) |
| 8. Stop and Steer only on a running Calf with an `agentId` | T3 (C3-C9, C23, C24), T5 (C8, C9) | covered | met: T3 C3-C9, C23, C24 and T5 C8, C9 met (`reviews/T3.md`, `reviews/T5.md`) |
| 9. Inline Steer input; Steer no longer prefills | T3 (C11-C22, C25, C26), T4 (C2, C16, C17), T5 (C4, C5, C7, C10) | covered | met: every cited criterion met (`reviews/T3.md`, `reviews/T4.md`, `reviews/T5.md`) |
| 10. Failure and success notices, keyed per lane | T4 (C7-C13, C19, C20), T5 (C2, C3, C5, C6) | covered | met: every cited criterion met (`reviews/T4.md`, `reviews/T5.md`) |
| 11. Old-behaviour prose census is empty | T5 (C15-C17); per task T1 C30, T3 C28, T4 C21-C22, T6 C10 | covered | met: every cited criterion met (`reviews/T1.md`, `reviews/T3.md` to `reviews/T6.md`) |
| 12. Design spec 5.3, MVP item 5, backlog item 6, protocol findings | T6 (C1-C11) | covered | met: T6 11/11, C3 as amended by A1 (`reviews/T6.md`) |
| 13. Repo-wide typecheck and suite exit 0 | T5 (C18, C19) | covered | met: T5 C18, C19 met at `49dfb28`, 215 files and 3579 tests passed (`reviews/T5.md`) |
| 14. Gate 3's records commit removes the deferred Calf-steering row | orchestrator | uncovered: the orchestrator's (D4). Evidence: the `.sir/backlog.md` hunk of the records commit, read with `git show <records commit> -- .sir/backlog.md`. That commit follows approval, so the end state reads `removed in the records commit` once it lands and `pending` in the approved report. | met: the "Kept deferred: direct Calf steering" row is removed in the records commit's `.sir/backlog.md` hunk, with the three remaining design-spec citations moved to `:494`, `:495` and `:500` in the same edit |
| 15. Human check H1 in the real app | H1 at Gate 3 | uncovered: a human check (D4). Evidence: the user's four answers at Gate 3, recorded in `report.md` and here as soon as they arrive. | met: H1 (a), (b), (c) and (d) passed, observed against `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261217-0057-calf-steering run dev` at `49dfb28`, with the Calf running `node -e "setTimeout(() => console.log('done'), 90000)"` in place of the recipe's `sleep 120`, which the Bash tool blocks as a standalone sleep |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| C1 `calfRelayPrompt` | T1 | T1 (runner `sendToAgent`), T2 (manager `sendToCalf`) | covered; predicted `called` | called: `src/main/pod-manager/pod-manager.ts:1215`; confirmed |
| C1 `PodRunner.stopAgent` | T1 | T2 (manager `stopCalf`) | covered; predicted `called` | called: `src/main/pod-manager/pod-manager.ts:1190`; confirmed |
| C1 `PodRunner.sendToAgent` | T1 | T2 (manager `sendToCalf`) | covered; predicted `called` | called: `src/main/pod-manager/pod-manager.ts:1216` (absent at `56f0720`); confirmed |
| C1 `SdkSession.stopTask` | T1 | T1 (runner `stopAgent`, its own task); T2's real-runner harness reaches it through the fake SDK | covered by its own task (D4); predicted `called` | called: `src/main/pod/pod-runner.ts:491`, found by the second search (same task, absent at `56f0720`); confirmed |
| C1 `FakeSdk.stoppedTasks` | T1 | T1 tests, T2 (`tests/unit/ipc/calf-control.test.ts`) | covered; predicted `called` | called (test seam): `tests/unit/ipc/calf-control.test.ts`; confirmed |
| C1 `FakeSdkOptions.stopTask` | T1 | T1 tests (its own task) | covered by its own task (D4); predicted `called` | called (test seam): `tests/unit/pod/calf-control.test.ts:93`; confirmed |
| C1 `FakeRunner.stoppedAgents` | T1 | T2 (`tests/unit/pod-manager/calf-control.test.ts`) | covered; predicted `called` | called (test seam): `tests/unit/pod-manager/calf-control.test.ts`; confirmed |
| C1 `FakeRunner.agentSends` | T1 | T2 (C27) | covered; predicted `called` | called (test seam): `tests/unit/pod-manager/calf-control.test.ts`; confirmed |
| C1 `FakeRunnerScript.failStopAgentWith` | T1 | T2 (C14) | covered; predicted `called` | called (test seam): `tests/unit/pod-manager/calf-control.test.ts`; confirmed |
| C1 `FakeRunnerScript.failSendToAgentWith` | T1 | T2 (C29) | covered; predicted `called` | called (test seam): `tests/unit/pod-manager/calf-control.test.ts`; confirmed |
| C1 `FakeRunnerScript.sendToAgentAnswer` | T1 | T2 (C28) | covered; predicted `called` | called (test seam): `tests/unit/pod-manager/calf-control.test.ts`; confirmed |
| C1 `FakeRunnerScript.onSendToAgent` | T1 | T2 (C26) | covered; predicted `called` | called (test seam): `tests/unit/pod-manager/calf-control.test.ts`; confirmed |
| C2 `INVOKE_CHANNELS.podStopCalf` (and its stub-method entry) | T2 | T2 (handlers, preload, stub), T5 (failure-paths sweep) | covered; predicted `called` | called: `src/main/ipc/handlers.ts:194`, `src/preload/api.ts:113`, found by the second search (same task, absent at `56f0720`); confirmed |
| C2 `INVOKE_CHANNELS.podSendToCalf` (and its stub-method entry) | T2 | T2 (handlers, preload, stub), T5 (failure-paths sweep) | covered; predicted `called` | called: `src/main/ipc/handlers.ts:202`, `src/preload/api.ts:115`, found by the second search (same task, absent at `56f0720`); confirmed |
| C2 `pods.stopCalf` | T2 | T4 (store `stopCalf`) | covered; predicted `called` | called: `src/renderer/src/state/store.ts:946`; confirmed |
| C2 `pods.sendToCalf` | T2 | T4 (store `sendToCalf`) | covered; predicted `called` | called: `src/renderer/src/state/store.ts:959`; confirmed |
| C3 `LaneRailProps.onStop` | T3 | T4 (`App.tsx`) | covered; predicted `called` | called: `src/renderer/src/App.tsx:237`; confirmed |
| C3 `LaneRailProps.onSteerSend` | T3 | T4 (`App.tsx`) | covered; predicted `called` | called: `src/renderer/src/App.tsx:236`; confirmed |
| C3 `CALF_CONTROL_TEST_IDS` | T3 | T3 (row tests), T5 (e2e) | covered; predicted `called` | called: `src/renderer/src/lanes/CalfControls.tsx:125`, found by the second search (same task, new file); confirmed |
| C3 `CALF_STOP_NOTICE` | T4 | T4 (`useCalfStop`), T5 (e2e) | covered; predicted `called` | called: `src/renderer/src/lanes/calf-actions.ts:58`, found by the second search (same task, new file); confirmed |
| C3 `CALF_STEER_NOTICE` | T4 | T4 (`useCalfSteer`), T5 (e2e) | covered; predicted `called` | called: `src/renderer/src/lanes/calf-actions.ts:86`, found by the second search (same task, new file); confirmed |
| C3 `calfStopKey` | T4 | T4 (`useCalfStop`, its own task) | covered by its own task (D4); predicted `called` | called: `src/renderer/src/lanes/calf-actions.ts:51`, found by the second search (same task, new file); confirmed |
| C3 `calfSteerKey` | T4 | T4 (`useCalfSteer`, its own task) | covered by its own task (D4); predicted `called` | called: `src/renderer/src/lanes/calf-actions.ts:79`, found by the second search (same task, new file); confirmed |
| C3 `useCalfStop` | T4 | T4 (`App.tsx`, its own task) | covered by its own task (D4); predicted `called` | called: `src/renderer/src/App.tsx:113`, found by the second search (same task, absent at `56f0720`); confirmed |
| C3 `useCalfSteer` | T4 | T4 (`App.tsx`, its own task) | covered by its own task (D4); predicted `called` | called: `src/renderer/src/App.tsx:114`, found by the second search (same task, absent at `56f0720`); confirmed |

<!-- Gate 3 search: `git grep -nw <name> feat/calf-steering -- src tests` at tip `49dfb28`, test paths (`*.test.*`, `__tests__/`, `test-utils/`, `tests/`) set aside, base hits from the same grep at `56f0720`. Positive control: the same search for `podInterrupt` found its known callers `src/main/ipc/handlers.ts:189` and `src/preload/api.ts:111`, both present at base. No row is `not called`. -->

