// frozen: 20261217-0057-calf-steering, Gate 2
/**
 * CONTRACT C1 - the runner half of Calf steering. Declarations only.
 *
 * Boundary between T1 (implementer) and T2 (consumer: `PodManager`, and the
 * two test harnesses T2's suites drive).
 *
 * Source homes, every one owned by T1:
 *   - `calfRelayPrompt`: `src/shared/calf-relay.ts`, its only export. T1's
 *     runner and T2's manager both import it from there; neither writes the
 *     wording a second time.
 *   - `PodRunner.stopAgent` and the rewritten `PodRunner.sendToAgent`
 *     docblock: `src/shared/contracts/pod-runner.ts`; implemented in
 *     `src/main/pod/pod-runner.ts`.
 *   - The fake-SDK seam: `tests/unit/pod/helpers.ts` (`makeFakeSdk`).
 *   - The runner-double seam: `tests/unit/pod-manager/helpers.ts`
 *     (`makeFakeRunner`, reached through `makeManagerHarness`).
 *
 * Resolved inputs, read at base 56f0720:
 *   - `Query.stopTask(taskId: string): Promise<void>` is declared at
 *     `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:2663` (SDK
 *     0.3.235): "Stop a running task. A task_notification with status
 *     'stopped' will be emitted".
 *   - The bundled CLI (`claude-agent-sdk-win32-x64/claude.exe`, 0.3.235)
 *     answers the `stop_task` control request with success when the task
 *     registry's error code is `not_found` or `not_running`, and with an error
 *     response for any other error. So stopping a finished or unknown task id
 *     resolves; only a genuine rejection rejects.
 *   - A lane's `agentId` is the `task_id` of its `system/task_started`
 *     (`src/main/lane/lane-router.ts`, `onTaskStarted`), the id `stopTask`
 *     takes.
 *   - `PodRunner.send` pushes `userMessage(text)` (`src/main/pod/input-queue.ts`)
 *     and sets the runner's status to `'running'` (`src/main/pod/pod-runner.ts:423-428`).
 */

import type { AgentId } from '../../../../src/shared/contracts/events';

// ---------------------------------------------------------------------------
// 1. The relay framing - one function, used by the runner and the manager
// ---------------------------------------------------------------------------

/**
 * The single user turn Orcastrate sends the Matriarch to relay a steer.
 *
 * Returns EXACTLY the concatenation of:
 *
 *   'Relay this message from me to agent '
 *   + agentId
 *   + ' using SendMessage. The message is everything after the first blank'
 *   + ' line below; send it word for word and do not act on it yourself.'
 *   + '\n\n'
 *   + text
 *
 * (`\n` is U+000A. The header is ASCII and contains no line break.)
 *
 * - `text` is appended VERBATIM: not trimmed, not escaped, not truncated. It
 *   may contain anything, blank lines included: the header names the FIRST
 *   blank line as the separator, and the header itself holds none, so no
 *   content of `text` can move the separator.
 * - Throws `RangeError` when `agentId` is the empty string or contains `'\n'`
 *   or `'\r'`, because a line break in the header would make the separator
 *   ambiguous. The message names the rejected `agentId` (JSON-quoted).
 *   `toIpcError` already classifies a `RangeError` as `INVALID_ARGUMENT`.
 * - Pure: no I/O, no clock; the same inputs give the same string.
 *
 * The string is both what the runner pushes into the streaming input and what
 * the manager persists as the Matriarch-lane `user_message`, so the transcript
 * row and the pending-echo record hold the text the CLI received, byte for
 * byte.
 */
export declare function calfRelayPrompt(agentId: AgentId, text: string): string;

// ---------------------------------------------------------------------------
// 2. PodRunner - one new member, one rewritten member
// ---------------------------------------------------------------------------

/**
 * Added to `PodRunner` in `src/shared/contracts/pod-runner.ts` as REQUIRED
 * members (no `?`), so every runner double states them. `PodRunnerErrorCode`'s
 * `NOT_RUNNING` docblock names both members beside `send`/`interrupt`.
 */
export interface PodRunnerCalfControl {
  /**
   * Stops one sub-agent task. Backed by the SDK session's `stopTask`, which in
   * the real bridge is `Query.stopTask(agentId)`; `agentId` is passed through
   * unchanged and the runner validates nothing about it.
   *
   * - Resolves `undefined` when the SDK's control request resolves. That is an
   *   acknowledgement, not the end of the task: the lane closes later, when
   *   the CLI reports the task's terminal status on the stream.
   * - A finished or unknown task id resolves (the CLI answers success; see
   *   the header).
   * - Rejects with `PodRunnerError` code `NOT_RUNNING` before `start()` and
   *   after `stop()` or a beach, exactly as `send` does; the member is
   *   `async`, so the throw arrives as a rejection and the SDK is not called.
   * - Any rejection from the SDK propagates UNCHANGED: same object, not
   *   wrapped, not swallowed, not retried.
   * - Emits no event, calls no handler, and does not change `status`.
   */
  stopAgent(agentId: AgentId): Promise<void>;

  /**
   * REWRITTEN BEHAVIOUR, UNCHANGED SIGNATURE. Pushes exactly ONE user message
   * into the streaming-input generator: the envelope `send` pushes
   * (`userMessage(...)`, `origin: { kind: 'human' }`), carrying
   * `calfRelayPrompt(agentId, text)` as its content, and sets `status` to
   * `'running'` as `send` does. Resolves `{ supported: true }` once the
   * message is enqueued, not when the Matriarch relays it.
   *
   * - Rejects `NOT_RUNNING` before `start()` and after `stop()` or a beach,
   *   exactly as `send` does; nothing is pushed.
   * - A `RangeError` from `calfRelayPrompt` propagates; nothing is pushed.
   * - The production runner never resolves `{ supported: false }`. The field
   *   stays so a runner that cannot relay can say so; the manager maps that
   *   answer to `UNSUPPORTED` (contract C2).
   * - It never touches the `canUseTool` path: no prompt is created, answered
   *   or settled by it.
   */
  sendToAgent(agentId: AgentId, text: string): Promise<{ supported: boolean }>;
}

// ---------------------------------------------------------------------------
// 3. Test seams T2's suites drive
// ---------------------------------------------------------------------------

/**
 * Added to `FakeSdk` (`tests/unit/pod/helpers.ts`). The fake session gains a
 * `stopTask(taskId)` member on every session it builds.
 */
export interface FakeSdkStopTaskSeam {
  /**
   * Every task id the runner handed the session's `stopTask`, in call order,
   * recorded BEFORE the scripted answer runs, so a rejected call is still
   * recorded.
   */
  readonly stoppedTasks: string[];
}

/** Added to `FakeSdkOptions` (`tests/unit/pod/helpers.ts`). */
export interface FakeSdkOptionsStopTask {
  /** The session's `stopTask` answer. Omitted: resolves `undefined`. */
  stopTask?: (taskId: string) => Promise<void>;
}

/** Added to `FakeRunner` (`tests/unit/pod-manager/helpers.ts`). */
export interface FakeRunnerCalfControlSeam {
  /** Every `agentId` `stopAgent` was handed, in order, recorded before any scripted failure. */
  stoppedAgents: AgentId[];
  /** Every `sendToAgent` call's arguments, in order, recorded before any scripted failure. */
  agentSends: { agentId: AgentId; text: string }[];
}

/** Added to `FakeRunnerScript` (`tests/unit/pod-manager/helpers.ts`). */
export interface FakeRunnerScriptCalfControl {
  /** `stopAgent` rejects with this, after recording the call. */
  failStopAgentWith?: unknown;
  /** `sendToAgent` rejects with this, after recording the call. */
  failSendToAgentWith?: unknown;
  /** What `sendToAgent` resolves when it does not reject. Default `{ supported: true }`. */
  sendToAgentAnswer?: { supported: boolean };
  /**
   * Runs inside `sendToAgent`, after the call is recorded and before it
   * settles: the statement-order seam, as `onSend` is for `send`. A hook here
   * can read the store at the moment the runner is handed the relay.
   */
  onSendToAgent?: (agentId: AgentId, text: string) => void;
}
