# Calf steering

Let the user stop and steer a running Calf from its lane. This closes the deferred Calf-steering row (`.sir/backlog.md:28` at base `56f0720`, session `20261105-0107-design-decisions-sweep`), and no relayed message may ever count as that Calf's permission consent.

## Context

PR mode · gh ready. No CLAUDE.md or auto-memory line overrides the closeout (preflight printed `claudeMd: []`, `memory: []`).

How the item was picked: `/sir:sir-up` was asked to "grab the next unit of work". All seven open backlog rows (`.sir/backlog.md:28-34` at `56f0720`) are deferred, SDK-blocked, a watch item, or need macOS or Linux. Before any session file existed, the user was asked which one to take, and chose this row. That pre-session question is counted in `userInteractions` alongside Gate 1.

Rows not taken, measured this session at `56f0720`:
- :32 (F6, terminal commands before a Pod's first turn) is still SDK-blocked. `SDKControlInitializeResponse` (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:3718-3741`, SDK 0.3.235) has no terminal field.
- :34 (`terminal_reason: null`) still holds: `terminal_reason?: TerminalReason` at `sdk.d.ts:4599` and `:4645`.
- :31 needs macOS or Linux.
- :29 (the config manager) and :30 (adopting terminal sessions) are larger deferred features.
- :33 (commands for Calf lanes) depends on this row and needs a Calf composer. It stays open.

What exists now:
- `PodRunner.sendToAgent(agentId, text)` is declared at `src/shared/contracts/pod-runner.ts:325`. It is implemented at `src/main/pod/pod-runner.ts:485-487` and always returns `{ supported: false }` without sending anything. The contract's docblock says Steer is meant to be "a swap of this implementation and not an interface change".
- The renderer's Steer is composer prefill only (`src/renderer/src/state/steer.ts`): it puts `STEER_PREFILL_PREFIX` (`'send this to agent '`, `src/renderer/src/contracts/renderer-state.ts:584`) plus the lane's `agentId` into the Pod composer. LaneRow offers it when `lane.agentId !== null` (`src/renderer/src/lanes/LaneRow.tsx:66`, button at `:173-180`).
- The SDK (0.3.235) exposes a host-side `Query.stopTask(taskId: string): Promise<void>` (`sdk.d.ts:2663`). Its docblock says: "A task_notification with status 'stopped' will be emitted". The control request behind it is `stop_task` with `task_id` (`sdk.d.ts:4118-4121`).
- The lane router sets each lane's `agentId` from `system/task_started.task_id` (`src/main/lane/lane-router.test.ts:313`, "populates the lane -> agent id map from system/task_started.task_id"). That is the id `stopTask` takes.
- `'stopped'` is in `TERMINAL_TASK_STATUSES` (`src/main/lane/messages.ts:45`). The router closes a lane on a terminal `task_notification` or `task_updated` (`lane-router.ts:772`, `:779`), so a stopped Calf's lane closes without new routing.
- The SDK has **no** host API that puts text into a Calf: `streamInput` feeds the session's single input stream. Design spec 5.3 (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:293-328`) records this and the Security constraint at `:326-328`: "No agent message, `SendMessage` included, ever constitutes user consent for that agent."
- The Pod-level interrupt is IPC channel `pod:interrupt` (`src/shared/contracts/ipc.ts:101`), with the API at `:563`.

## Decisions

- **Track: Standard** (Gate 1). The change crosses the runner contract, PodManager, IPC, preload, the renderer store and the lane UI, and adds an interface.
- **Branch: `feat/calf-steering`**, type `feat`.
- **E1, answered at Gate 1 (reason `ambiguous`): Stop, plus Steer becomes a send through the Matriarch.**
  - Stop: a Stop action on a Calf lane calls `Query.stopTask(<lane agentId>)`. No model is involved.
  - Send: Steer gets its own input on the Calf lane. Orcastrate sends the Matriarch one framed user turn asking it to relay the user's text to that agent id with `SendMessage`. `sendToAgent` stops returning `{ supported: false }`. Delivery depends on the Matriarch complying, as the prefill did.
  - Options offered: (1) Stop plus send through the Matriarch, recommended and chosen; (2) Stop only, with Steer staying composer prefill and the backlog row narrowed to the send.
- **Consent (spec 5.3 Security constraint):** the relay never touches the `canUseTool` / permission-card path, so a Calf's permission requests still reach the user only as cards in its lane (spec 5.4). A test must pin that relayed text answers no open permission request.
- **Defaults the user let stand at Gate 1:**
  - Stop appears only on a Calf lane that is open and has an `agentId`, the same condition as Steer. The Matriarch lane gets no Stop, because the Pod-level interrupt covers it.
  - Stop asks for no confirmation. Spec 5.3 says a stopped agent resumes when it receives a `SendMessage`.
  - A Stop or send that fails is shown to the user as an error, the way a failed Pod action is, and is never a silent no-op. The spec phase picks the existing notice path.
  - Implementers dispatch on opus, sir-git on haiku.
- **Docs:** design spec 5.3 and backlog item 6 (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:452-460`) are rewritten to say what was built. Gate 3 removes backlog row :28. Row :33 (commands for Calf lanes) stays open.
- **Human check at Gate 3, against `npm --prefix <worktree> run dev`,** on a Pod whose Matriarch spawns a long-running Calf. It checks four things:
  1. Stop closes the Calf lane as stopped within a few seconds.
  2. The Matriarch gets a `task_notification`.
  3. A steer typed for that Calf shows in the Matriarch's transcript as a "You" turn, and the Matriarch relays it with `SendMessage`.
  4. A permission prompt from that Calf still appears as a card in its lane.

  Per lesson 20261124-0127, the launch step must say that `run dev` opens the real profile database.

## Open for the spec phase

- Whether `sendToAgent`'s `{ supported: boolean }` return shape stays, or the contract changes. The docblock promised "not an interface change". Stop is a new runner method either way.
- The exact framing of the relay turn sent to the Matriarch, and how it renders in the Matriarch transcript.
- What `stopTask` does for a finished or unknown task id: a rejection, or a silent resolve. Measure it before freezing the error criterion.
- Which existing notice path carries a Stop or send failure.
