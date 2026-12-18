/**
 * The real SDK bridge's `stopTask`: one call to the query's own `stopTask()`
 * with the task id unchanged, and a rejection passed through as the same
 * object.
 *
 * The SDK module is MOCKED for this whole file, so `query()` spawns nothing.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const sdk = vi.hoisted(() => ({
  stopTask: vi.fn<(taskId: string) => Promise<void>>(),
}));

vi.mock('@anthropic-ai/claude-agent-sdk', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  query: () => ({
    stopTask: sdk.stopTask,
    async *[Symbol.asyncIterator]() {
      // An empty stream: this file never consumes it.
    },
  }),
}));

import { defaultSdkBridge } from '../../../src/main/pod';
import { InputQueue, type QueuedUserMessage } from '../../../src/main/pod/input-queue';

beforeEach(() => {
  sdk.stopTask.mockReset();
});

describe('defaultSdkBridge stopTask', () => {
  it("calls the query's stopTask exactly once with the task id it was handed", async () => {
    sdk.stopTask.mockResolvedValue(undefined);

    const session = defaultSdkBridge({ prompt: new InputQueue<QueuedUserMessage>(), options: {} });

    await expect(session.stopTask('task-1')).resolves.toBeUndefined();
    expect(sdk.stopTask).toHaveBeenCalledTimes(1);
    expect(sdk.stopTask).toHaveBeenCalledWith('task-1');
  });

  it("rejects with the very error object the query's stopTask rejected with", async () => {
    const refusal = new Error('the CLI refused the stop');
    sdk.stopTask.mockRejectedValue(refusal);

    const session = defaultSdkBridge({ prompt: new InputQueue<QueuedUserMessage>(), options: {} });

    await expect(session.stopTask('task-1')).rejects.toBe(refusal);
  });
});
