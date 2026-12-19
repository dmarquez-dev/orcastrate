# Calf lane stopped reads Stopped

A Calf lane whose task was stopped, by Stop on its rail row or by the Matriarch's own TaskStop, closes as `'stopped'` and reads Stopped, not Done.

## Context

At base `f186b5e`, `LaneRouter.closeByAgentId` (`src/main/lane/lane-router.ts:783-788`) closes every Calf whose task reaches any member of `TERMINAL_TASK_STATUSES` as `'done'` (`:787`), so a Calf the user stopped reads Done. `'stopped'` exists as a `LaneStatus` (`src/shared/contracts/events.ts:122`) but its only writer is the Pod-close sweep `PodManager.#stopRunningLanes`, which writes lane rows and appends its events itself; `#persist` skips `#closeLaneRow` for a `'stopped'` `lane_closed` (`pod-manager.ts:1679`). The SDK declares `task_notification.status: 'completed' | 'failed' | 'stopped'` and `task_updated` `patch.status` including `'killed'` (`sdk.d.ts:4809`, `:4876`); neither message carries who stopped the task. A dozen comments and design spec sections 4.3, 4.4 and 5.3 state that `'stopped'` has one writer or means only a closed Pod. This clears the backlog row appended by 20261217-0057-calf-steering asking that a stopped Calf read Stopped.

## Definition of done

1. A `task_updated` whose `patch.status` is `'killed'` closes a running Calf lane as `'stopped'`, with a non-null `endedAt`.
2. A `task_notification` whose `status` is `'stopped'` closes a running Calf lane as `'stopped'`, and a `'killed'` update followed by a `'stopped'` notification closes it once.
3. `'completed'`, `'failed'` and every other member of `TERMINAL_TASK_STATUSES` still close a Calf as `'done'`, and so does a stop status on the message the SDK does not declare it for (`'stopped'` on `task_updated`, `'killed'` on `task_notification`).
4. No new `LaneStatus` member and no migration: `LaneStatus` and `LaneClosedPayload.status` read as they did at base.
5. Through PodManager, a stopped Calf's lane row reads `'stopped'` with an `endedAt`, the store holds one `'stopped'` `lane_closed` for it, and one `laneChanged` push lists it.
6. The Pod-close sweep's behaviour is unchanged: it still writes each lane once, and a stop notification arriving after `closePod` writes nothing.
7. `isDeliberateStopNotice`'s code is unchanged, so a `'stopped'` `lane_closed` from a stopped Calf shows a stop row in conversation mode; its docblock says both sources produce one and the stream does not tell a user's Stop from the Matriarch's TaskStop.
8. No comment in the main process, the shared contracts or their tests claims `'stopped'` has one writer or means only a closed Pod, the router's header describes the new mapping, and the `'done'` entries of the `LaneStatus` and `LaneClosedPayload.status` docblocks no longer say `'done'` follows a `tool_result` (Gate 2 D2).
9. No renderer comment claims `'stopped'` has one writer or means only a closed Pod.
10. Design spec 5.3 says a stopped Calf reads Stopped and 4.3 says which terminal statuses close as Stopped and which as Done.
11. Design spec 4.4's data-model lane status line lists `stopped` and its two sources (kept at Gate 2, D1).
12. `npm --prefix <worktree> run typecheck` exits 0 and `npm --prefix <worktree> test` passes with more tests than 3579 over 215 files.
13. No line any task adds or changes cites a session id, a task id or a `.sir/` path.
14. Human check H1 at Gate 3: in the real app (`npm --prefix <worktree> run dev`, which opens the real profile database), a Calf runs `node -e "setTimeout(() => console.log('done'), 90000)"` in the foreground; the user presses Stop on its rail row; within a few seconds the row's status reads **Stopped** (not Done) with the stopped dot colour, and the transcript in conversation mode shows a *Lane closed* row reading Stopped for that Calf.

## Scope

The router's status mapping, PodManager's persistence of a router `'stopped'` close, the comments and design-spec passages that describe `'stopped'`, and tests for all of it.

### Not in scope

- A failed Calf reading Done: `'failed'` and the undeclared terminal statuses keep closing as `'done'`.
- Telling a user's Stop from the Matriarch's TaskStop: the stream does not carry it, so both read Stopped.
- Any change to `#stopRunningLanes`'s behaviour, to `isDeliberateStopNotice`'s code, or to the label `Stopped`.
- Historical rationale that is true of its time (the migration 4 docblock in `src/main/store/schema.ts:691-700`, including its `'done'` "returned a `tool_result`" at `:697`).

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Which statuses mean the task was stopped? | `'killed'` on `task_updated`, `'stopped'` on `task_notification`; each on the message the SDK declares it for | repo | `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:4809`, `:4876`, `:2660` |
| Does the stream say who stopped a task? | No: the CLI keeps `killedBy` internally, but neither declared message type carries it | repo | `sdk.d.ts:4804-4820`, `:4868-4885`; `grep -a -o` for `killedBy` over the bundled `claude.exe` |
| Does a CLI-side kill (`killedBy: "system"`) also read Stopped? | Yes, any task the CLI kills reads Stopped and shows a stop row; this is accepted as a stop | judgment | the bundled CLI sets `status:"killed"` for user and system kills alike (`claude.exe`, `grep -a -o`) |
| Can removing `#persist`'s `'stopped'` skip restamp a lane the Pod-close sweep closed? | No: `#dispose` sets `session.disposed` before `runner.stop()`, `#persist` returns on it, and the sweep appends through `appendMany` directly | repo | `pod-manager.ts:1099`, `:1649`, `:611` at `f186b5e`; pinned by T1 C10 |
| Can the tasks build concurrently? | Yes: `typecheck` is `tsc --noEmit --composite false` and writes nothing; vitest writes only its ignored cache. T2 still follows T1 so the repo-wide gates read T1's finished tree; T3 edits one `.md` that no test reads | repo | `package.json:17-18`; `git grep` for the spec path over `src tests probe` finds only a comment in `tests/unit/pod-manager/resume.test.ts` |
| Do the fixture captures contain a stop status? | No: 0 fixture files carry `"killed"` or `"stopped"` (control: 8 carry `"completed"`), so the lifecycle oracle change is latent | repo | `grep -rlE '"(killed\|stopped)"' tests/fixtures \| wc -l` at `f186b5e` |
| Where may a new file go in `src/main/lane`? | Nowhere: the purity test requires exactly three files there, so T1 adds tests to existing files only | repo | `src/main/lane/purity.test.ts:102` |

## Contracts

None. T1 is the only task that changes code; T2 and T3 change prose and consume no interface.

## Open questions

None. Gate 2 settled D1 (T3 fixes the 4.4 data-model line) and D2 (T1 fixes the `'done'` wording in the two `events.ts` docblocks it rewrites).
