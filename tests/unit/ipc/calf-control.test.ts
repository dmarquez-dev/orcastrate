/**
 * Stopping and steering one Calf over IPC: `pod:stopCalf` and `pod:sendToCalf`.
 *
 * OVER THE ASSEMBLED PIPELINE. The Calf lane each test acts on is produced by
 * the production `LaneRouter` from a recorded stream (`01-parallel-dispatch`),
 * cut off part-way so the Calf is still `'running'` with the `agentId` its
 * `system/task_started` carried. Nothing seeds a lane row by hand here, so the
 * `agentId` the manager hands the runner is the one the store really holds.
 *
 * What the assembled pipeline cannot pin — the statement order inside
 * `sendToCalf`, and a runner that answers `{ supported: false }` or rejects a
 * relay — lives in `tests/unit/pod-manager/calf-control.test.ts`, over the
 * runner double that can be scripted to do those things.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { calfRelayPrompt } from '../../../src/shared/calf-relay';
import type { EventStore } from '../../../src/shared/contracts/event-store';
import type { Lane, PodId } from '../../../src/shared/contracts/events';
import {
  EVENT_CHANNELS,
  INVOKE_CHANNELS,
  type IpcResult,
  type PermissionResolvedPush,
} from '../../../src/shared/contracts/ipc';

import {
  driveFixture,
  driveFixturePrefix,
  makeHarness,
  openPod,
  tick,
  type Harness,
} from './helpers';

const FIXTURE = '01-parallel-dispatch.ndjson';
/**
 * Lines 1-3 of the fixture end on the first `Agent` dispatch (line 3), before
 * its `system/task_started` (line 4): a Calf lane with no agent id yet.
 */
const BEFORE_TASK_STARTED = 3;
/**
 * Lines 1-8 end after both dispatches and both `task_started` lines (4 and 7),
 * before either task reports progress or ends: two Calves running, each with
 * its agent id.
 */
const BOTH_CALVES_RUNNING = 8;

const harnesses: Harness[] = [];

function harness(options: Parameters<typeof makeHarness>[0] = {}): Harness {
  const made = makeHarness(options);
  harnesses.push(made);
  return made;
}

afterEach(async () => {
  while (harnesses.length > 0) await harnesses.pop()?.dispose();
});

function calves(store: EventStore, podId: PodId): Lane[] {
  return store.listLanes(podId).filter((lane) => lane.kind === 'calf');
}

/**
 * A Pod whose first Calf is `'running'` with a non-null `agentId`, both read
 * back from the store and asserted BEFORE the caller acts.
 */
async function podWithRunningCalf(
  h: Harness,
  title = 'Calf Pod',
): Promise<{ podId: PodId; lane: Lane; agentId: string; matriarchLaneId: string }> {
  const podId = await openPod(h, { title });
  await driveFixturePrefix(h, podId, FIXTURE, BOTH_CALVES_RUNNING);

  const lane = calves(h.store, podId).find((candidate) => candidate.agentId !== null);
  expect(lane, 'the fixture prefix produced no Calf with an agent id').toBeDefined();
  if (lane === undefined || lane.agentId === null) throw new Error('unreachable');
  expect(lane.status).toBe('running');
  expect(lane.agentId).not.toBeNull();

  const matriarchLaneId = h.store.getMatriarchLane(podId)?.id;
  if (matriarchLaneId === undefined) throw new Error('no Matriarch lane');
  return { podId, lane, agentId: lane.agentId, matriarchLaneId };
}

/** Every `user_message` text on one lane, in `seq` order. */
function userTextsOn(store: EventStore, podId: PodId, laneId: string): string[] {
  return store
    .readEvents({ podId, laneId })
    .filter((event) => event.payload.type === 'user_message')
    .map((event) => (event.payload as { type: 'user_message'; text: string }).text);
}

/** The text of every user message the runner pushed into the streaming input. */
function sentTexts(h: Harness, podId: PodId): unknown[] {
  return h
    .sdk(podId)
    .sent.map((message) => (message as { message?: { content?: unknown } }).message?.content);
}

/**
 * A `user` stream message the way the CLI echoes a prompt on the Matriarch:
 * the shape `tests/unit/ipc/user-prompt.test.ts`'s `userEcho` builds.
 */
function userEcho(text: string, parentToolUseId: string | null = null): unknown {
  return {
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text }] },
    parent_tool_use_id: parentToolUseId,
    session_id: 'echo-session',
    uuid: `echo-${text}-${parentToolUseId ?? 'root'}`,
  };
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

// ---------------------------------------------------------------------------
// pod:stopCalf
// ---------------------------------------------------------------------------

describe('pod:stopCalf on a running Calf', () => {
  it('resolves ok and hands the lane`s agentId to the SDK`s stopTask', async () => {
    const h = harness();
    const { podId, lane, agentId } = await podWithRunningCalf(h);

    const result = await h.invoke(INVOKE_CHANNELS.podStopCalf, podId, lane.id);

    expect(result).toEqual({ ok: true, value: undefined });
    expect(h.sdk(podId).stoppedTasks).toEqual([agentId]);
  });

  it('leaves the Pod`s event log unchanged', async () => {
    const h = harness();
    const { podId, lane } = await podWithRunningCalf(h);
    const before = h.store.readEvents({ podId });
    expect(before.length).toBeGreaterThan(0);

    const result = await h.invoke(INVOKE_CHANNELS.podStopCalf, podId, lane.id);
    await tick(3);

    expect(result.ok).toBe(true);
    expect(h.store.readEvents({ podId })).toEqual(before);
  });

  it('emits no push on any channel', async () => {
    const h = harness();
    const { podId, lane } = await podWithRunningCalf(h);
    const before = h.pushed.length;

    const result = await h.invoke(INVOKE_CHANNELS.podStopCalf, podId, lane.id);
    await tick(3);

    expect(result.ok).toBe(true);
    expect(h.pushed.slice(before)).toEqual([]);
  });

  it('answers INTERNAL carrying the message when the SDK rejects the stop with a plain Error', async () => {
    const h = harness({
      stopTask: () => async () => {
        throw new Error('boom');
      },
    });
    const { podId, lane, agentId } = await podWithRunningCalf(h);

    const result = await h.invoke(INVOKE_CHANNELS.podStopCalf, podId, lane.id);

    expectRefusal(result, 'INTERNAL', 'boom');
    // The call reached the SDK: the rejection is the SDK's, not a check's.
    expect(h.sdk(podId).stoppedTasks).toEqual([agentId]);
  });
});

// ---------------------------------------------------------------------------
// The refusals both channels share (C2: the same codes and messages)
// ---------------------------------------------------------------------------

interface RefusalCase {
  /** Builds the situation and names the Pod and lane to act on. */
  arrange(h: Harness): Promise<{ podId: PodId; laneId: string }>;
  code: string;
  message(podId: PodId, laneId: string): string;
}

const REFUSALS: Record<string, RefusalCase> = {
  'a Pod with no live session': {
    async arrange(h) {
      const created = await h.invoke<{ id: PodId }>(INVOKE_CHANNELS.podCreate, {
        title: 'Never opened',
        cwd: process.cwd(),
        permissionMode: 'default',
      });
      if (!created.ok) throw new Error('pod:create failed');
      return { podId: created.value.id, laneId: 'some-lane' };
    },
    code: 'NOT_RUNNING',
    message: (podId) => `Pod ${podId} is not open`,
  },
  'an unknown lane': {
    async arrange(h) {
      const { podId } = await podWithRunningCalf(h);
      return { podId, laneId: 'no-such-lane' };
    },
    code: 'NOT_FOUND',
    message: (podId, laneId) => `no lane ${laneId} in Pod ${podId}`,
  },
  'a running Calf lane of another open Pod': {
    async arrange(h) {
      const other = await podWithRunningCalf(h, 'Other Pod');
      const podId = await openPod(h, { title: 'This Pod' });
      return { podId, laneId: other.lane.id };
    },
    code: 'NOT_FOUND',
    message: (podId, laneId) => `no lane ${laneId} in Pod ${podId}`,
  },
  'the Matriarch lane': {
    async arrange(h) {
      const { podId, matriarchLaneId } = await podWithRunningCalf(h);
      return { podId, laneId: matriarchLaneId };
    },
    code: 'INVALID_ARGUMENT',
    message: (_podId, laneId) => `lane ${laneId} is not a Calf lane`,
  },
  'a Calf lane with no agent id': {
    async arrange(h) {
      const podId = await openPod(h);
      await driveFixturePrefix(h, podId, FIXTURE, BEFORE_TASK_STARTED);
      const lane = calves(h.store, podId)[0];
      if (lane === undefined) throw new Error('the dispatch opened no Calf lane');
      expect(lane.agentId).toBeNull();
      expect(lane.status).toBe('running');
      return { podId, laneId: lane.id };
    },
    code: 'INVALID_ARGUMENT',
    message: (_podId, laneId) => `lane ${laneId} has no agent id`,
  },
  'a Calf lane that is not running': {
    async arrange(h) {
      const podId = await openPod(h);
      await driveFixture(h, podId, FIXTURE);
      const lane = calves(h.store, podId).find((candidate) => candidate.agentId !== null);
      if (lane === undefined) throw new Error('the fixture produced no Calf with an agent id');
      expect(lane.status).not.toBe('running');
      return { podId, laneId: lane.id };
    },
    code: 'INVALID_ARGUMENT',
    message: (_podId, laneId) => `lane ${laneId} is not running`,
  },
};

describe.each(Object.entries(REFUSALS))('both channels refuse %s', (_name, refusal) => {
  it(`pod:stopCalf answers ${refusal.code} and the SDK is not asked to stop anything`, async () => {
    const h = harness();
    const { podId, laneId } = await refusal.arrange(h);

    const result = await h.invoke(INVOKE_CHANNELS.podStopCalf, podId, laneId);

    expectRefusal(result, refusal.code, refusal.message(podId, laneId));
    if (h.runnerCount(podId) > 0) expect(h.sdk(podId).stoppedTasks).toEqual([]);
  });

  it(`pod:sendToCalf answers the same ${refusal.code} and message, and appends and sends nothing`, async () => {
    const h = harness();
    const { podId, laneId } = await refusal.arrange(h);
    const eventsBefore = h.store.readEvents({ podId });
    const sentBefore = h.runnerCount(podId) > 0 ? h.sdk(podId).sent.length : 0;

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, laneId, 'rerun it');
    await tick(3);

    expectRefusal(result, refusal.code, refusal.message(podId, laneId));
    expect(h.store.readEvents({ podId })).toEqual(eventsBefore);
    if (h.runnerCount(podId) > 0) expect(h.sdk(podId).sent).toHaveLength(sentBefore);
  });
});

// ---------------------------------------------------------------------------
// pod:sendToCalf
// ---------------------------------------------------------------------------

describe('pod:sendToCalf refuses blank text', () => {
  it('answers INVALID_ARGUMENT `text must not be blank` for whitespace, and sends nothing', async () => {
    const h = harness();
    const { podId, lane } = await podWithRunningCalf(h);
    const sentBefore = [...h.sdk(podId).sent];

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, '   ');
    await tick(3);

    expectRefusal(result, 'INVALID_ARGUMENT', 'text must not be blank');
    expect(h.sdk(podId).sent).toEqual(sentBefore);
  });

  it('answers INVALID_ARGUMENT for the empty string', async () => {
    const h = harness();
    const { podId, lane } = await podWithRunningCalf(h);

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, '');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_ARGUMENT');
  });
});

describe('pod:sendToCalf on a running Calf', () => {
  it('resolves ok and appends exactly one Matriarch-lane user_message holding the framed text', async () => {
    const h = harness();
    const { podId, lane, agentId, matriarchLaneId } = await podWithRunningCalf(h);
    const before = userTextsOn(h.store, podId, matriarchLaneId);

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, 'rerun it');

    expect(result).toEqual({ ok: true, value: undefined });
    expect(userTextsOn(h.store, podId, matriarchLaneId)).toEqual([
      ...before,
      calfRelayPrompt(agentId, 'rerun it'),
    ]);
  });

  it('pushes exactly one message into the streaming input, carrying the same framed text', async () => {
    const h = harness();
    const { podId, lane, agentId } = await podWithRunningCalf(h);
    const before = sentTexts(h, podId);

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, 'rerun it');
    await tick(3);

    expect(result.ok).toBe(true);
    expect(sentTexts(h, podId)).toEqual([...before, calfRelayPrompt(agentId, 'rerun it')]);
  });

  it('arms the pending echo, so the CLI`s echo of the framed text adds no second user_message', async () => {
    const h = harness();
    const { podId, lane, agentId, matriarchLaneId } = await podWithRunningCalf(h);
    const framed = calfRelayPrompt(agentId, 'rerun it');

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, 'rerun it');
    expect(result.ok).toBe(true);
    expect(userTextsOn(h.store, podId, matriarchLaneId).filter((t) => t === framed)).toHaveLength(1);

    h.sdk(podId).emitMessage(userEcho(framed));
    await tick(3);

    expect(userTextsOn(h.store, podId, matriarchLaneId).filter((t) => t === framed)).toHaveLength(1);
  });

  it('a second echo of the same framed text IS stored, so the suppression above is one-shot', async () => {
    // The positive control for the test above: the echo shape is one the
    // pipeline stores as a Matriarch `user_message` when nothing is armed.
    const h = harness();
    const { podId, lane, agentId, matriarchLaneId } = await podWithRunningCalf(h);
    const framed = calfRelayPrompt(agentId, 'rerun it');

    await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, 'rerun it');
    h.sdk(podId).emitMessage(userEcho(framed));
    h.sdk(podId).emitMessage(userEcho(framed));
    await tick(3);

    expect(userTextsOn(h.store, podId, matriarchLaneId).filter((t) => t === framed)).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// CONSENT (design spec 5.3, Security constraint)
// ---------------------------------------------------------------------------

describe('a steer never answers a pending permission prompt', () => {
  it('a Calf`s open prompt stays pending through a steer saying `allow`, and stays answerable', async () => {
    const h = harness();
    const { podId, lane, agentId } = await podWithRunningCalf(h);

    // Raised exactly as the SDK raises it inside a sub-agent.
    const decision = h
      .sdk(podId)
      .callCanUseTool('Bash', { command: 'rm -rf build' }, {
        requestId: 'req-consent',
        toolUseID: '',
        agentID: agentId,
      });
    await tick();
    expect(h.manager.pendingPermissionIds(podId)).toContain('req-consent');
    const resolvedBefore = h.pushesOn<PermissionResolvedPush>(EVENT_CHANNELS.permissionResolved)
      .length;

    const result = await h.invoke(INVOKE_CHANNELS.podSendToCalf, podId, lane.id, 'allow');
    await tick(3);

    expect(result.ok).toBe(true);
    expect(h.manager.pendingPermissionIds(podId)).toContain('req-consent');
    expect(
      h.pushesOn<PermissionResolvedPush>(EVENT_CHANNELS.permissionResolved).slice(resolvedBefore),
    ).toEqual([]);

    // Still answerable by the one path that answers a prompt.
    const answered = await h.invoke(INVOKE_CHANNELS.permissionRespond, {
      podId,
      requestId: 'req-consent',
      decision: 'allow',
    });
    expect(answered).toEqual({ ok: true, value: undefined });
    await expect(decision).resolves.toMatchObject({ behavior: 'allow' });
    expect(h.manager.pendingPermissionIds(podId)).not.toContain('req-consent');
  });
});
