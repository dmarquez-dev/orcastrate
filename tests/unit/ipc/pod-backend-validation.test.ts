/**
 * Main's shape checks for a Pod's model, its secrets and a protected name in
 * its overrides, driven through the real `pod:create` and `pod:update`
 * handlers so the code and the message are the ones the renderer receives.
 *
 * Every message is asserted EXACTLY: the renderer shows it, and a message that
 * drifted from the contract's wording would pass a looser match.
 */

import { afterEach, describe, expect, it } from 'vitest';

import type { Pod } from '../../../src/shared/contracts/events';
import type { IpcResult } from '../../../src/shared/contracts/ipc';
import { makeHarness, makeTestCipher, type Harness } from './helpers';

let h: Harness;

afterEach(async () => {
  await h.dispose();
});

function createRequest(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Validation Pod', cwd: process.cwd(), permissionMode: 'default', ...extra };
}

function expectInvalid(result: IpcResult<unknown>, message: string): void {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe('INVALID_ARGUMENT');
  expect(result.error.message).toBe(message);
}

async function listPods(): Promise<Pod[]> {
  const listed = await h.invoke<Pod[]>('pod:list');
  if (!listed.ok) throw new Error(`pod:list failed: ${listed.error.code}`);
  return listed.value;
}

async function createPod(): Promise<Pod> {
  const created = await h.invoke<Pod>('pod:create', createRequest());
  if (!created.ok) throw new Error(`pod:create failed: ${created.error.code}`);
  return created.value;
}

describe('a protected name in envOverrides is refused', () => {
  it('pod:create with ANTHROPIC_AUTH_TOKEN in envOverrides answers INVALID_ARGUMENT and creates no Pod', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const before = await listPods();

    const result = await h.invoke('pod:create', createRequest({
      envOverrides: { ANTHROPIC_AUTH_TOKEN: 'x' },
    }));

    expectInvalid(
      result,
      'envOverrides.ANTHROPIC_AUTH_TOKEN is a protected name; send it in secrets so it is stored encrypted',
    );
    expect(await listPods()).toEqual(before);
  });

  it('pod:update with AWS_BEARER_TOKEN_BEDROCK in envOverrides answers INVALID_ARGUMENT and leaves the Pod as it was', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const pod = await createPod();
    const before = h.store.getPod(pod.id);

    const result = await h.invoke('pod:update', {
      podId: pod.id,
      envOverrides: { AWS_BEARER_TOKEN_BEDROCK: 'x' },
    });

    expectInvalid(
      result,
      'envOverrides.AWS_BEARER_TOKEN_BEDROCK is a protected name; send it in secrets so it is stored encrypted',
    );
    expect(h.store.getPod(pod.id)).toEqual(before);
  });

  it('pod:create with a lower-case anthropic_api_key is refused, naming the key as sent', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const before = await listPods();

    const result = await h.invoke('pod:create', createRequest({
      envOverrides: { anthropic_api_key: 'x' },
    }));

    expectInvalid(
      result,
      'envOverrides.anthropic_api_key is a protected name; send it in secrets so it is stored encrypted',
    );
    expect(await listPods()).toEqual(before);
  });
});

describe('model must be a non-empty string or null', () => {
  for (const model of ['  ', 42] as const) {
    it(`pod:create with model ${JSON.stringify(model)} answers INVALID_ARGUMENT`, async () => {
      h = makeHarness({ cipher: makeTestCipher() });
      const result = await h.invoke('pod:create', createRequest({ model }));
      expectInvalid(result, 'model must be a non-empty string or null');
      expect(await listPods()).toEqual([]);
    });

    it(`pod:update with model ${JSON.stringify(model)} answers INVALID_ARGUMENT`, async () => {
      h = makeHarness({ cipher: makeTestCipher() });
      const pod = await createPod();
      const before = h.store.getPod(pod.id);
      const result = await h.invoke('pod:update', { podId: pod.id, model });
      expectInvalid(result, 'model must be a non-empty string or null');
      expect(h.store.getPod(pod.id)).toEqual(before);
    });
  }
});

describe('secrets shape', () => {
  it('secrets: [] answers "secrets must be an object"', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const result = await h.invoke('pod:create', createRequest({ secrets: [] }));
    expectInvalid(result, 'secrets must be an object');
    expect(await listPods()).toEqual([]);
  });

  it('secrets: { CI } answers "secrets.CI is not a protected name"', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const result = await h.invoke('pod:create', createRequest({ secrets: { CI: 'x' } }));
    expectInvalid(result, 'secrets.CI is not a protected name');
    expect(await listPods()).toEqual([]);
  });
});

describe('secret values', () => {
  it('on create, an empty ANTHROPIC_API_KEY answers "must be a non-empty string"', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const result = await h.invoke('pod:create', createRequest({
      secrets: { ANTHROPIC_API_KEY: '' },
    }));
    expectInvalid(result, 'secrets.ANTHROPIC_API_KEY must be a non-empty string');
    expect(await listPods()).toEqual([]);
  });

  it('on update, a numeric ANTHROPIC_API_KEY answers "must be a non-empty string or null", and null is accepted', async () => {
    h = makeHarness({ cipher: makeTestCipher() });
    const pod = await createPod();
    const before = h.store.getPod(pod.id);

    const numeric = await h.invoke('pod:update', {
      podId: pod.id,
      secrets: { ANTHROPIC_API_KEY: 42 },
    });
    expectInvalid(numeric, 'secrets.ANTHROPIC_API_KEY must be a non-empty string or null');
    expect(h.store.getPod(pod.id)).toEqual(before);

    const cleared = await h.invoke<Pod>('pod:update', {
      podId: pod.id,
      secrets: { ANTHROPIC_API_KEY: null },
    });
    expect(cleared.ok).toBe(true);
  });
});
