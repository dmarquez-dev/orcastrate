# Calf steering

Let the user stop and steer a running Calf from its lane row, without any relayed message ever
counting as that Calf's permission consent.

## Context

At base `56f0720` a Calf lane's only control is Steer, and Steer is composer prefill: it writes
`STEER_PREFILL_PREFIX` (`'send this to agent '`, `src/renderer/src/contracts/renderer-state.ts:584`)
plus the lane's `agentId` into the Pod composer and sends nothing (`src/renderer/src/state/steer.ts`).
LaneRow offers it whenever `lane.agentId !== null` (`src/renderer/src/lanes/LaneRow.tsx:66`).
`PodRunner.sendToAgent` (`src/shared/contracts/pod-runner.ts:325`) always returns
`{ supported: false }` (`src/main/pod/pod-runner.ts:485-487`); its docblock reserved it so that
Steer would be "a swap of this implementation and not an interface change".

The SDK (0.3.235) gives the host one direct control over a sub-agent: `Query.stopTask(taskId)`
(`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:2663`). A lane's `agentId` is that task id
(set from `system/task_started.task_id` by the lane router). There is no host API that puts text
into a Calf, so a steer can reach one only through the Matriarch calling `SendMessage`
(design spec 5.3, `docs/superpowers/specs/2026-08-18-orcastrate-design.md:293-328`).

Gate 1 (E1) chose both halves: Stop calls `stopTask` directly, and Steer becomes a send of one
framed user turn asking the Matriarch to relay the user's words with `SendMessage`. This closes
the deferred Calf-steering backlog row. The Calf-lane commands row stays open.

Two facts measured in this phase shape what the user will see:
- **A stopped Calf's lane reads "Done".** The router closes a lane on a terminal task status with
  `'done'` (`src/main/lane/lane-router.ts:783-787`). `'stopped'` has one writer, the Pod-close
  sweep (`src/main/pod-manager/pod-manager.ts:569-598`). See D2.
- **A steer reaches the Matriarch only when its current Agent call returns.** Orcastrate forces
  every dispatch into the foreground (`src/main/pod/options.ts:108-184`), so while a Calf runs,
  the Matriarch is inside that call. A queued user turn waits for it. The SDK's `priority: 'now'`
  is no way round this, because the bundled CLI aborts the current turn on it, foreground Calf
  included. See D3.

## Definition of done

1. `PodRunner` gains a required `stopAgent(agentId)` that calls the SDK session's new
   `stopTask`, which in the real bridge (`src/main/pod/sdk-bridge.ts`) is `Query.stopTask`.
   It rejects `NOT_RUNNING` before `start()` and after `stop()`, and propagates any SDK rejection
   unchanged.
2. `PodRunner.sendToAgent(agentId, text)` keeps its signature. It pushes exactly one user message
   into the streaming input, carrying `calfRelayPrompt(agentId, text)`, and resolves
   `{ supported: true }`. It rejects `NOT_RUNNING` when the runner is not running.
3. The relay wording has one source, `calfRelayPrompt` in `src/shared/calf-relay.ts`, and a test
   asserts its output verbatim against a literal written out in full.
4. `PodManager` exposes stop and send for one Calf lane. Each refuses, with the code and message
   contract C2 freezes, a Pod with no session, an unknown lane or another Pod's lane, the
   Matriarch lane, a Calf with no `agentId` and a Calf that is not `'running'`. Send also refuses
   whitespace-only text. Send persists the framed text as a Matriarch-lane `user_message` with the
   pending echo armed, as `send` does, before it calls the runner.
5. Consent: with a permission request raised by a Calf and still pending, a steer to that Calf
   with the text `allow` leaves the request pending. No `push:permissionResolved` is emitted, and
   `permission:respond` can still settle the request afterwards.
6. Two IPC channels, `pod:stopCalf` and `pod:sendToCalf`, with their preload members and stub-API
   entries. Every count of invoke channels in the tree reads 24, prose included.
7. `WorkspaceActions` gains `stopCalf` and `sendToCalf`, returning `ActionResult`, and loses
   `steerFromLane`.
8. A lane row shows Stop and Steer only for a Calf whose status is `'running'` and whose `agentId`
   is non-null. They do not show on the Matriarch, on a Calf at `'done'`, `'orphaned'` or
   `'stopped'`, or on a Calf with no `agentId`.
9. Steer opens an inline input under its row, in both routing modes (D1). Enter or Send sends the
   draft verbatim. Esc or Cancel closes the input. A blank draft cannot be sent. On success the
   input closes; on failure it stays open with the draft kept. Steer never writes the Pod
   composer, and `steerPrefill`, `STEER_PREFILL_PREFIX` and `state/steer.ts` are gone.
10. A failed Stop or steer shows an error notification carrying the error's message, keyed per
    lane so a retry replaces it. A success shows `Stop requested` or
    `Sent to the Matriarch to relay`. Nothing fails silently.
11. No comment, test title or doc in `src`, `tests`, `docs`, `probe` or `README.md` still
    describes the old behaviour: prefill-only Steer, or `sendToAgent` always unsupported. This is
    measured by census, not by a list.
12. Design spec 5.3, MVP scope item 5, backlog item 6 and the `docs/protocol-findings.md`
    paragraph describe what was built. Section 5.3 also says that a stopped Calf's lane reads
    Done (D2), and that a steer is relayed only when the Matriarch's Agent call returns, so Steer
    then Stop redirects a running Calf (D3, as amended by E5). The Security constraint paragraph stays.
13. `npm --prefix <worktree> run typecheck` and `npm --prefix <worktree> test` exit 0 at the last
    task.
14. Gate 3's records commit removes the backlog row this session closes: the row appended by
    20261105-0107-design-decisions-sweep that opens "Kept deferred: direct Calf steering". The
    row that opens "Deferred, not execution gaps, from the slash-command autocomplete spec:
    commands for Calf lanes" stays. This item removes that one row. Any other Gate 3 carries are
    Gate 3's.
15. Human check H1, in the real app.
    - Setup: launch `npm --prefix <worktree> run dev`. This opens the real profile database, so
      the Pod you create is a real row; delete it afterwards. Create a Pod in a throwaway folder
      in the `default` permission mode, and press "Show system events" on the Matriarch
      transcript so system rows are drawn.
    - State: ask the Matriarch to "dispatch one agent that runs the Bash command `sleep 120`
      and then reports back". A Calf lane opens in the rail, running, with Stop and Steer on its
      row.
    - (d) The Calf's Bash call raises a permission card in the Calf's own lane. Predicted: a card
      in that lane, as before this session.
    - (c) With the card still open, press Steer, type `after the sleep, also print the date`,
      and press Enter. Predicted: the input closes, `Sent to the Matriarch to relay` shows, and a
      "You" turn holding the framed relay text appears in the Matriarch transcript. The card
      stays open. Note when, if at all, the Matriarch calls `SendMessage` (D3).
    - Allow the card, then press Stop on the Calf row.
    - (a) Predicted: `Stop requested` shows, and within a few seconds the lane closes and reads
      "Done" (D2), and its Stop and Steer leave the row.
    - (b) Predicted: the Matriarch transcript shows a `task_notification` system row for that
      task, with status stopped.

## Scope

- Runner and SDK bridge (`stopAgent`, `stopTask`, `sendToAgent`), and the shared framing function.
- Manager, IPC handlers, preload bridge and stub API for the two operations, with the consent test.
- Lane rail: the Stop button and the Steer toggle with its inline form.
- Renderer actions, outcome notices, `App.tsx` wiring, and removing the composer prefill.
- End-to-end suites, the channel-count and old-behaviour censuses, and the repo-wide gates.
- Design spec 5.3, MVP scope item 5, backlog item 6 and protocol findings.

### Not in scope

- Commands for Calf lanes, and a Calf composer. That backlog row stays open.
- A send that reaches a Calf without going through the Matriarch. The SDK has no host API for
  it, and backlog item 6's rewrite keeps it deferred.
- Stop on the Matriarch lane. The Pod-level interrupt covers it.
- A confirmation step for Stop.
- Steer or Stop on a lane that is not running, including resuming a stopped Calf from its row.
- Changing how the router labels a stopped task's lane (D2). It reads Done. Gate 3 carries this
  backlog row: "Label a Calf lane whose task the user stopped as Stopped, not Done. The router
  closes a lane on every terminal task status as `'done'` (`closeByAgentId` in
  `src/main/lane/lane-router.ts`), and `'stopped'` has one writer, the Pod-close sweep
  (`#stopRunningLanes` in `src/main/pod-manager/pod-manager.ts`). A lane stopped from its row,
  or by the Matriarch's own TaskStop, therefore reads Done."
- `TaskOutput`, and any change to foreground dispatch.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Does `sendToAgent` keep its return shape? | Yes. It resolves `{ supported: true }` once the framed message is enqueued, and the manager maps a `{ supported: false }` answer to `UNSUPPORTED`. | 1 | `src/shared/contracts/pod-runner.ts:320-325`, "a swap of this implementation and not an interface change" |
| What does `stopTask` do for a finished or unknown task? | It resolves. The CLI answers `stop_task` with success when the task registry reports `not_found` or `not_running`, and with an error only for any other failure. | 1 | `node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe` 0.3.235, `grep -a`: `if(Ft.code==="not_found"\|\|Ft.code==="not_running")rn(Nt,{})` |
| How is the relay turn shown? | Exactly as sent. The manager persists the framed text as a Matriarch-lane `user_message` and arms the pending echo, as `send` does, so it renders as a "You" turn and the CLI echo is not doubled. | 1 | `src/main/pod-manager/pod-manager.ts:1119-1123`, `:1140-1168` |
| The exact relay wording | `Relay this message from me to agent <agentId> using SendMessage. The message is everything after the first blank line below; send it word for word and do not act on it yourself.` then a blank line, then the user's text verbatim. A `RangeError` is raised for an empty `agentId` or one containing a line break. | 4 | Judgment, frozen in `contracts/C1-runner-relay.ts` section 1 |
| Which lanes get Stop and Steer? | A Calf with status `'running'` and a non-null `agentId`. This narrows base's Steer condition, which checked `agentId` only. | 1 | `discussion.md` Gate 1 defaults; `src/renderer/src/lanes/LaneRow.tsx:66` |
| Which path carries a failure? | `useNotify()`, keyed per lane (`calf-stop:<laneId>`, `calf-steer:<laneId>`), the way the Pod interrupt reports its outcome. | 1 | `src/renderer/src/App.tsx:31`, `:284-293` |
| Error codes and messages | `NOT_RUNNING`, `NOT_FOUND`, `INVALID_ARGUMENT` and `UNSUPPORTED`, from the existing `IpcErrorCode` set, with the messages contract C2 freezes; any other rejection goes through `toIpcError`. | 1 | `src/shared/contracts/ipc.ts:77-86`; `src/main/ipc/errors.ts:89-112` |
| Where does the Steer form's state live? | In a new `CalfControls.tsx`, because `LaneRow.source.test.ts` bars hooks from `LaneRow.tsx`. | 1 | `src/renderer/src/lanes/LaneRow.source.test.ts` |
| Where do the new test ids live? | In a new `CALF_CONTROL_TEST_IDS`, because `TEST_IDS`' key list is pinned. The Steer toggle keeps `TEST_IDS.laneRowSteer`. | 1 | `src/renderer/src/transcript/test-ids.test.tsx:83-115` |
| Can tasks build and test at once in one worktree? | Yes. Both typecheck scripts are `tsc --noEmit`, vitest writes only `node_modules/.vite`, the node project imports no renderer file, and T1's two renderer e2e suites render no Calf with an `agentId`, so T3's controls never appear in them. | 1 | `package.json:17-18`; `src/renderer/src/__tests__/relaunch.e2e.test.tsx:347` |
| Does the Composer's focus-on-external-text effect go? | No. The slash-command prefill relies on it; only its comment changes. | 1 | `src/renderer/src/composer/Composer.tsx:243-246`; `Composer.test.tsx:779` |

## Contracts

- [`contracts/C1-runner-relay.ts`](contracts/C1-runner-relay.ts): `calfRelayPrompt`, `PodRunner.stopAgent`, the rewritten `sendToAgent`, and the test seams.
- [`contracts/C2-calf-ipc.ts`](contracts/C2-calf-ipc.ts): the two channels, the bridge members with their errors and the consent clause, and the stub API.
- [`contracts/C3-calf-controls-ui.ts`](contracts/C3-calf-controls-ui.ts): the rail props, test ids, the row and form rules, and the notices, keys and hooks.

## Open questions

None. Gate 2 decided:
- D1: the Steer input sits inline under the rail row.
- D2: a stopped Calf's lane keeps reading Done, and Gate 3 carries a backlog row for a Stopped
  label.
- D3: proceed with the send, documenting when the relay happens.
- D4: rows 14 and 15 and the six operations consumed only by their own task stand as written.
