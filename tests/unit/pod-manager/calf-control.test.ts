/**
 * The halves of `stopCalf` / `sendToCalf` the assembled IPC harness is the
 * wrong place for, because they need a runner that misbehaves on command:
 *
 *   - the STATEMENT ORDER inside `sendToCalf` (the framed prompt is in the
 *     store before the runner is handed the relay), observable only from
 *     inside the runner call through `onSendToAgent`;
 *   - that the runner is handed `text` verbatim, not the framed text;
 *   - a runner that answers `{ supported: false }`, and one that rejects.
 *
 * The real IPC handlers are registered over this harness's manager, so every
 * answer below is the envelope the renderer would receive. The behavioural
 * criteria over the real pipeline live in `tests/unit/ipc/calf-control.test.ts`.
 *
 * It also covers what a stopped Calf leaves in the store: a
 * `task_notification` with `status: 'stopped'` for the Calf's `agentId`,
 * delivered through the runner's `onMessage`, closes the Calf's lane row as
 * `'stopped'` with an `endedAt`, appends one `lane_closed` carrying
 * `'stopped'`, and pushes the rail once with the Calf at `'stopped'`.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { calfRelayPrompt } from '../../../src/shared/calf-relay';
import type { LaneId, PodId } from '../../../src/shared/contracts/events';
import {
  EVENT_CHANNELS,
  INVOKE_CHANNELS,
  type IpcResult,
  type LaneChangedPush,
} from '../../../src/shared/contracts/ipc';
import type { IpcMainLike } from '../../../src/main/ipc';
import { registerIpcHandlers } from '../../../src/main/ipc';
import { fakeBeachcomberService, fakeHelmService } from '../ipc/panel-fakes';

import {
  laneIds,
  makeManagerHarness,
  seedPod,
  type FakeRunnerScript,
  type ManagerHarness,
} from './helpers';

const AGENT_ID = 'agent-calf-1';

const harnesses: ManagerHarness[] = [];

afterEach(async () => {
  while (harnesses.length > 0) await harnesses.pop()?.dispose();
});

type Invoke = (channel: string, ...args: unknown[]) => Promise<IpcResult<unknown>>;

/** The production handlers, over this harness's manager. */
function handlersOver(h: ManagerHarness): Invoke {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipcMain: IpcMainLike = {
    handle(channel, listener) {
      handlers.set(channel, listener);
    },
  };
  registerIpcHandlers({
    ipcMain,
    manager: h.manager,
    pickDirectory: async () => null,
    beachcomber: fakeBeachcomberService(),
    helm: fakeHelmService(),
    deletePodSession: async () => ({ outcome: 'not-requested', error: null }),
  });
  return async (channel, ...args) => {
    const handler = handlers.get(channel);
    if (handler === undefined) throw new Error(`no handler for ${channel}`);
    return (await handler(null, ...args)) as IpcResult<unknown>;
  };
}

/**
 * An open Pod with a Matriarch lane and one Calf lane at `'running'` whose
 * `agentId` is `AGENT_ID`, both asserted before the caller acts.
 */
async function openPodWithCalf(
  script: FakeRunnerScript = {},
): Promise<{ h: ManagerHarness; invoke: Invoke; podId: PodId; calfLaneId: LaneId; matriarchLaneId: LaneId }> {
  const h = makeManagerHarness();
  harnesses.push(h);
  const podId = seedPod(h, {
    status: 'idle',
    lanes: [
      { kind: 'matriarch', status: 'running' },
      { kind: 'calf', status: 'running' },
    ],
  });
  const [matriarchLaneId, calfLaneId] = laneIds(h, podId);
  if (matriarchLaneId === undefined || calfLaneId === undefined) throw new Error('seed made no lanes');
  h.raw.setLaneAgentId(calfLaneId, AGENT_ID);
  h.script(podId, script);
  await h.manager.openPod(podId);

  const calf = h.raw.getLane(calfLaneId);
  expect(calf?.kind).toBe('calf');
  expect(calf?.status).toBe('running');
  expect(calf?.agentId).toBe(AGENT_ID);
  expect(h.raw.getMatriarchLane(podId)?.id).toBe(matriarchLaneId);

  return { h, invoke: handlersOver(h), podId, calfLaneId, matriarchLaneId };
}

/**
 * The envelope's code and message, exactly. `detail` is left out on purpose:
 * it is a development-build diagnostic (a stack), not part of the contract.
 */
function expectRefusal(result: IpcResult<unknown>, code: string, message: string): void {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect({ code: result.error.code, message: result.error.message }).toEqual({ code, message });
}

function matriarchUserTexts(h: ManagerHarness, podId: PodId, laneId: LaneId): string[] {
  return h.raw
    .readEvents({ podId, laneId })
    .filter((event) => event.payload.type === 'user_message')
    .map((event) => (event.payload as { type: 'user_message'; text: string }).text);
}

describe('sendToCalf statement order', () => {
  it('the framed user_message is already in the store when the runner is handed the relay', async () => {
    let seenAtRelay: string[] | null = null;
    const script: FakeRunnerScript = {};
    const { h, invoke, podId, calfLaneId, matriarchLaneId } = await openPodWithCalf(script);
    script.onSendToAgent = () => {
      seenAtRelay = matriarchUserTexts(h, podId, matriarchLaneId);
    };

    const result = await invoke(INVOKE_CHANNELS.podSendToCalf, podId, calfLaneId, 'rerun it');

    expect(result).toEqual({ ok: true, value: undefined });
    // Not "the hook ran": what the STORE held when it ran.
    expect(seenAtRelay).toEqual([calfRelayPrompt(AGENT_ID, 'rerun it')]);
  });
});

describe('sendToCalf hands the runner the text verbatim', () => {
  it('records exactly one relay, with the agentId and the untrimmed text', async () => {
    const { h, invoke, podId, calfLaneId, matriarchLaneId } = await openPodWithCalf();

    const result = await invoke(INVOKE_CHANNELS.podSendToCalf, podId, calfLaneId, '  rerun it  ');

    expect(result).toEqual({ ok: true, value: undefined });
    expect(h.runner(podId).agentSends).toEqual([{ agentId: AGENT_ID, text: '  rerun it  ' }]);
    // The store holds the FRAMED text, untrimmed too; the runner frames it itself.
    expect(matriarchUserTexts(h, podId, matriarchLaneId)).toEqual([
      calfRelayPrompt(AGENT_ID, '  rerun it  '),
    ]);
    // And the relay is not also sent as a plain prompt.
    expect(h.runner(podId).sent).toEqual([]);
  });
});

describe('sendToCalf maps the runner`s answers', () => {
  it('answers UNSUPPORTED naming the agent when the runner resolves { supported: false }', async () => {
    const { h, invoke, podId, calfLaneId, matriarchLaneId } = await openPodWithCalf({
      sendToAgentAnswer: { supported: false },
    });

    const result = await invoke(INVOKE_CHANNELS.podSendToCalf, podId, calfLaneId, 'rerun it');

    expectRefusal(result, 'UNSUPPORTED', `this Pod cannot relay a message to agent ${AGENT_ID}`);
    // The appended row stays, as `send` leaves its row on a runner failure.
    expect(matriarchUserTexts(h, podId, matriarchLaneId)).toEqual([
      calfRelayPrompt(AGENT_ID, 'rerun it'),
    ]);
  });

  it('answers INTERNAL carrying the message when sendToAgent rejects with a plain Error', async () => {
    const { h, invoke, podId, calfLaneId } = await openPodWithCalf({
      failSendToAgentWith: new Error('boom'),
    });

    const result = await invoke(INVOKE_CHANNELS.podSendToCalf, podId, calfLaneId, 'rerun it');

    expectRefusal(result, 'INTERNAL', 'boom');
    expect(h.runner(podId).agentSends).toEqual([{ agentId: AGENT_ID, text: 'rerun it' }]);
  });
});

describe('stopCalf maps the runner`s answers', () => {
  it('hands the runner the agentId and writes nothing', async () => {
    const { h, invoke, podId, calfLaneId } = await openPodWithCalf();
    h.spy.reset();
    const pushesBefore = h.attemptedCounts();

    const result = await invoke(INVOKE_CHANNELS.podStopCalf, podId, calfLaneId);

    expect(result).toEqual({ ok: true, value: undefined });
    expect(h.runner(podId).stoppedAgents).toEqual([AGENT_ID]);
    expect(h.spy.writes).toEqual([]);
    expect(h.attemptedCounts()).toEqual(pushesBefore);
  });

  it('answers INTERNAL carrying the message when stopAgent rejects with a plain Error', async () => {
    const { h, invoke, podId, calfLaneId } = await openPodWithCalf({
      failStopAgentWith: new Error('boom'),
    });

    const result = await invoke(INVOKE_CHANNELS.podStopCalf, podId, calfLaneId);

    expectRefusal(result, 'INTERNAL', 'boom');
    expect(h.runner(podId).stoppedAgents).toEqual([AGENT_ID]);
  });
});

describe("a stopped Calf's task closes its lane as 'stopped' in the store", () => {
  /**
   * `openPodWithCalf`'s Pod, with a `task_notification` carrying
   * `status: 'stopped'` for the Calf's `agentId` delivered through the
   * runner's `onMessage`. Returns what the delivery pushed on `laneChanged`.
   */
  async function deliverCalfStopped(): Promise<{
    h: ManagerHarness;
    podId: PodId;
    calfLaneId: LaneId;
    laneChangedPushes: LaneChangedPush[];
  }> {
    const { h, podId, calfLaneId } = await openPodWithCalf();
    const handlers = h.runner(podId).handlers;
    if (handlers === null) throw new Error('the runner was never started');
    const before = h.attempted.length;

    handlers.onMessage({
      type: 'system',
      subtype: 'task_notification',
      task_id: AGENT_ID,
      status: 'stopped',
    });

    const laneChangedPushes = h.attempted
      .slice(before)
      .filter((entry) => entry.channel === EVENT_CHANNELS.laneChanged)
      .map((entry) => entry.payload as LaneChangedPush);
    return { h, podId, calfLaneId, laneChangedPushes };
  }

  it("task_notification 'stopped' leaves the Calf's lane row at 'stopped' with an endedAt", async () => {
    const { h, calfLaneId } = await deliverCalfStopped();

    const calf = h.raw.getLane(calfLaneId);
    expect(calf?.status).toBe('stopped');
    expect(calf?.endedAt).toEqual(expect.any(String));
  });

  it("task_notification 'stopped' pushes laneChanged once, listing the Calf at 'stopped'", async () => {
    const { h, calfLaneId, laneChangedPushes } = await deliverCalfStopped();

    // The row first, so a failure below is about the push and not the write.
    expect(h.raw.getLane(calfLaneId)?.status).toBe('stopped');
    expect(laneChangedPushes).toHaveLength(1);
    const listed = laneChangedPushes[0]?.lanes.find((lane) => lane.id === calfLaneId);
    expect(listed?.status).toBe('stopped');
  });

  it("task_notification 'stopped' appends exactly one lane_closed for the Calf, carrying 'stopped'", async () => {
    const { h, podId, calfLaneId } = await deliverCalfStopped();

    const closed = h.raw
      .readEvents({ podId, laneId: calfLaneId })
      .filter((event) => event.payload.type === 'lane_closed')
      .map((event) => event.payload as { type: 'lane_closed'; laneId: LaneId; status: string });
    expect(closed).toEqual([{ type: 'lane_closed', laneId: calfLaneId, status: 'stopped' }]);
  });
});
