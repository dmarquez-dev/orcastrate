/**
 * The runner's two Calf controls.
 *
 * `stopAgent(agentId)` asks the SDK session to stop one sub-agent task by its
 * id, and is nothing but that call: no event, no handler, no status change. An
 * SDK rejection reaches the caller as the same object.
 *
 * `sendToAgent(agentId, text)` pushes ONE user message into the streaming
 * input, the envelope `send` pushes, carrying the relay framing from
 * `src/shared/calf-relay.ts`, and resolves `{ supported: true }`.
 *
 * Both refuse with `NOT_RUNNING` outside a run, as `send` does.
 */

import { describe, expect, it } from 'vitest';

import { createPodRunnerWith, PodRunnerError } from '../../../src/main/pod';
import { calfRelayPrompt } from '../../../src/shared/calf-relay';
import {
  makeFakeSdk,
  podOptions,
  recordHandlers,
  tick,
  type FakeSdkOptions,
  type RecordedHandlers,
} from './helpers';

/** A lane's `agentId` as the CLI reports it: the `task_id` of its `task_started`. */
const AGENT = 'a2dd230aec02c375a';

async function started(sdkOptions: FakeSdkOptions = {}) {
  const sdk = makeFakeSdk({ autoInitialize: true, ...sdkOptions });
  const runner = createPodRunnerWith(sdk.bridge)(podOptions());
  const handlers = recordHandlers();
  await runner.start(handlers, async () => ({ decision: 'allow' }));
  return { sdk, runner, handlers };
}

/** The rejection a promise settles with, or `null` if it resolved. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (e: unknown) => e,
  );
}

async function expectNotRunning(promise: Promise<unknown>): Promise<void> {
  const err = await rejectionOf(promise);
  expect(err).toBeInstanceOf(PodRunnerError);
  expect((err as PodRunnerError).code).toBe('NOT_RUNNING');
}

/** Everything the recorded handlers have been handed so far, as plain data. */
function handlerRecord(handlers: RecordedHandlers) {
  return {
    messages: [...handlers.messages],
    statuses: [...handlers.statuses],
    sessionIds: [...handlers.sessionIds],
    turnEnds: handlers.turnEnds,
    beached: [...handlers.beached],
    malformed: [...handlers.malformed],
    events: [...handlers.events],
  };
}

describe('PodRunner.stopAgent', () => {
  it('resolves undefined and hands the SDK session exactly that task id', async () => {
    const { sdk, runner } = await started();

    await expect(runner.stopAgent(AGENT)).resolves.toBeUndefined();
    expect(sdk.stoppedTasks).toEqual([AGENT]);
  });

  it('rejects NOT_RUNNING before start() and never reaches the SDK', async () => {
    const sdk = makeFakeSdk({ autoInitialize: true });
    const runner = createPodRunnerWith(sdk.bridge)(podOptions());

    await expectNotRunning(runner.stopAgent(AGENT));
    expect(sdk.stoppedTasks).toEqual([]);
  });

  it('rejects NOT_RUNNING after stop() and never reaches the SDK', async () => {
    const { sdk, runner } = await started();
    await runner.stop();

    await expectNotRunning(runner.stopAgent(AGENT));
    expect(sdk.stoppedTasks).toEqual([]);
  });

  it('rejects with the very object the SDK session rejected with', async () => {
    const refusal = new Error('the CLI refused the stop');
    const { runner } = await started({
      stopTask: async () => {
        throw refusal;
      },
    });

    await expect(runner.stopAgent(AGENT)).rejects.toBe(refusal);
  });

  it('the fake SDK records the task id even when its scripted stopTask rejects', async () => {
    const { sdk, runner } = await started({
      stopTask: async () => {
        throw new Error('refused');
      },
    });

    await rejectionOf(runner.stopAgent(AGENT));
    expect(sdk.stoppedTasks).toEqual([AGENT]);
  });

  it('leaves an idle runner idle and calls no handler', async () => {
    const { runner, handlers } = await started();
    const before = handlerRecord(handlers);
    expect(runner.status).toBe('idle');

    await runner.stopAgent(AGENT);
    await tick();

    expect(runner.status).toBe('idle');
    expect(handlerRecord(handlers)).toEqual(before);
  });

  it('leaves a running runner running and calls no handler', async () => {
    const { runner, handlers } = await started();
    await runner.send('go');
    const before = handlerRecord(handlers);
    expect(runner.status).toBe('running');

    await runner.stopAgent(AGENT);
    await tick();

    expect(runner.status).toBe('running');
    expect(handlerRecord(handlers)).toEqual(before);
  });
});

describe('PodRunner.sendToAgent', () => {
  it('resolves { supported: true } and queues exactly one message', async () => {
    const { sdk, runner } = await started();

    await expect(runner.sendToAgent(AGENT, 'rerun it')).resolves.toEqual({ supported: true });
    await tick();

    expect(sdk.sent).toHaveLength(1);
  });

  it('queues the envelope send pushes, carrying the relay framing as its text', async () => {
    const { sdk, runner } = await started();

    await runner.sendToAgent(AGENT, 'rerun it');
    await tick();

    expect(sdk.sent).toEqual([
      {
        type: 'user',
        message: { role: 'user', content: calfRelayPrompt(AGENT, 'rerun it') },
        parent_tool_use_id: null,
        origin: { kind: 'human' },
      },
    ]);
  });

  it('moves an idle runner to running, as send does', async () => {
    const { runner, handlers } = await started();
    expect(runner.status).toBe('idle');

    await runner.sendToAgent(AGENT, 'rerun it');

    expect(runner.status).toBe('running');
    expect(handlers.statuses).toEqual(['running']);
  });

  it('rejects NOT_RUNNING before start() and queues nothing', async () => {
    const sdk = makeFakeSdk({ autoInitialize: true });
    const runner = createPodRunnerWith(sdk.bridge)(podOptions());

    await expectNotRunning(runner.sendToAgent(AGENT, 'rerun it'));
    await tick();
    expect(sdk.sent).toEqual([]);
  });

  it('rejects NOT_RUNNING after stop() and queues nothing', async () => {
    const { sdk, runner } = await started();
    await runner.stop();

    await expectNotRunning(runner.sendToAgent(AGENT, 'rerun it'));
    await tick();
    expect(sdk.sent).toEqual([]);
  });

  it('rejects RangeError for an empty agent id, queues nothing and keeps the status', async () => {
    const { sdk, runner } = await started();

    const err = await rejectionOf(runner.sendToAgent('', 'rerun it'));
    await tick();

    expect(err).toBeInstanceOf(RangeError);
    expect(sdk.sent).toEqual([]);
    expect(runner.status).toBe('idle');
  });
});
