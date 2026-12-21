/**
 * A Pod's model and its encrypted secrets, through the real IPC handlers, the
 * real `PodManager`, the real `PodRunner` and a fake SDK: what the store
 * holds, what each start hands the SDK, and what is refused.
 *
 * NO REAL CREDENTIAL IS READ. Every protected name is stubbed in
 * `process.env` with a made-up value before each test and restored after it,
 * so a failing assertion on `env` can only ever print a value this file wrote.
 * The test cipher (`makeTestCipher`) XORs every byte, so its ciphertext never
 * holds the plaintext.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Options as SdkOptions } from '@anthropic-ai/claude-agent-sdk';

import type { Pod, PodId } from '../../../src/shared/contracts/events';
import type { IpcResult, PodStatusPush } from '../../../src/shared/contracts/ipc';
import { EVENT_CHANNELS } from '../../../src/shared/contracts/ipc';
import {
  makeHarness,
  makeTestCipher,
  testEncrypt,
  type Harness,
  type HarnessOptions,
} from '../ipc/helpers';

/** Made-up values. None is a credential. */
const TOKEN = 'made-up-token-for-tests-7f3a';
const TOKEN_2 = 'made-up-replacement-token-91c2';
const INHERITED_AUTH_TOKEN = 'made-up-inherited-auth-token';

let h: Harness | undefined;

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'made-up-inherited-api-key');
  vi.stubEnv('ANTHROPIC_AUTH_TOKEN', INHERITED_AUTH_TOKEN);
  vi.stubEnv('AWS_BEARER_TOKEN_BEDROCK', 'made-up-inherited-bedrock-key');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await h?.dispose();
  h = undefined;
});

function harness(options: HarnessOptions = {}): Harness {
  h = makeHarness(options);
  return h;
}

function createRequest(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { title: 'Secret Pod', cwd: process.cwd(), permissionMode: 'default', ...extra };
}

async function create(hh: Harness, extra: Record<string, unknown> = {}): Promise<Pod> {
  const created = await hh.invoke<Pod>('pod:create', createRequest(extra));
  if (!created.ok) throw new Error(`pod:create failed: ${created.error.code} ${created.error.message}`);
  return created.value;
}

async function open(hh: Harness, podId: PodId): Promise<void> {
  const opened = await hh.invoke<Pod>('pod:open', podId);
  if (!opened.ok) throw new Error(`pod:open failed: ${opened.error.code} ${opened.error.message}`);
}

async function close(hh: Harness, podId: PodId): Promise<void> {
  const closed = await hh.invoke('pod:close', podId);
  if (!closed.ok) throw new Error(`pod:close failed: ${closed.error.code} ${closed.error.message}`);
}

/** The options of the first SDK call made by the newest runner for a Pod. */
function firstOptions(hh: Harness, podId: PodId): SdkOptions {
  const call = hh.sdk(podId).calls[0];
  if (call === undefined) throw new Error(`no SDK call was made for pod ${podId}`);
  return call.options;
}

function storedBytes(hh: Harness, podId: PodId): { name: string; bytes: number[] }[] {
  return hh.store
    .getPodSecrets(podId)
    .map((secret) => ({ name: secret.name, bytes: Array.from(secret.ciphertext) }));
}

/** Seeds a Pod through the store directly, bypassing validation and encryption. */
function seedPod(
  hh: Harness,
  input: { envOverrides?: Record<string, string>; secrets?: Record<string, Uint8Array> } = {},
): PodId {
  const pod = hh.store.createPod({
    id: 'seeded-pod',
    title: 'Seeded Pod',
    cwd: process.cwd(),
    permissionMode: 'default',
    envOverrides: input.envOverrides ?? {},
    tabOrder: 0,
    ...(input.secrets !== undefined ? { secrets: input.secrets } : {}),
  });
  return pod.id;
}

function expectFailure(result: IpcResult<unknown>, code: string, message: string): void {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe(code);
  expect(result.error.message).toBe(message);
}

// ---------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------

describe('the model', () => {
  it('pod:create with model haiku stores it, lists it, and the first SDK call carries it', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh, { model: 'haiku' });
    expect(pod.model).toBe('haiku');

    const listed = await hh.invoke<Pod[]>('pod:list');
    expect(listed.ok && listed.value).toEqual([pod]);

    await open(hh, pod.id);
    expect(firstOptions(hh, pod.id).model).toBe('haiku');
  });

  it('a Pod with model null starts with no model key in the SDK options at all', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh);
    expect(pod.model).toBeNull();

    await open(hh, pod.id);
    expect('model' in firstOptions(hh, pod.id)).toBe(false);
  });

  it('a model update on an open Pod builds no runner and makes no SDK call; it applies at the next start', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh, { model: 'haiku' });
    await open(hh, pod.id);
    expect(hh.runnerCount(pod.id)).toBe(1);
    const sdkBefore = hh.sdk(pod.id);

    const updated = await hh.invoke<Pod>('pod:update', { podId: pod.id, model: 'sonnet' });
    expect(updated.ok && updated.value.model).toBe('sonnet');
    expect(hh.runnerCount(pod.id)).toBe(1);
    expect(hh.sdk(pod.id)).toBe(sdkBefore);
    expect(sdkBefore.calls).toHaveLength(1);

    await close(hh, pod.id);
    await open(hh, pod.id);
    expect(hh.runnerCount(pod.id)).toBe(2);
    expect(firstOptions(hh, pod.id).model).toBe('sonnet');

    const cleared = await hh.invoke<Pod>('pod:update', { podId: pod.id, model: null });
    expect(cleared.ok && cleared.value.model).toBeNull();
    await close(hh, pod.id);
    await open(hh, pod.id);
    expect(hh.runnerCount(pod.id)).toBe(3);
    expect('model' in firstOptions(hh, pod.id)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Encrypt on write
// ---------------------------------------------------------------------------

describe('secrets are encrypted before they are stored', () => {
  it('pod:create with a secret lists its name and stores exactly the bytes the cipher produced', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN } });

    expect(pod.secretNames).toEqual(['ANTHROPIC_AUTH_TOKEN']);
    expect(storedBytes(hh, pod.id)).toEqual([
      { name: 'ANTHROPIC_AUTH_TOKEN', bytes: Array.from(testEncrypt(TOKEN)) },
    ]);
  });

  it('pod:update: omitting secrets keeps the bytes, a new string replaces them, null clears the secret', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN } });
    const original = storedBytes(hh, pod.id);

    const retitled = await hh.invoke<Pod>('pod:update', { podId: pod.id, title: 'Renamed' });
    expect(retitled.ok).toBe(true);
    expect(storedBytes(hh, pod.id)).toEqual(original);

    const replaced = await hh.invoke<Pod>('pod:update', {
      podId: pod.id,
      secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN_2 },
    });
    expect(replaced.ok && replaced.value.secretNames).toEqual(['ANTHROPIC_AUTH_TOKEN']);
    expect(storedBytes(hh, pod.id)).toEqual([
      { name: 'ANTHROPIC_AUTH_TOKEN', bytes: Array.from(testEncrypt(TOKEN_2)) },
    ]);

    const cleared = await hh.invoke<Pod>('pod:update', {
      podId: pod.id,
      secrets: { ANTHROPIC_AUTH_TOKEN: null },
    });
    expect(cleared.ok && cleared.value.secretNames).toEqual([]);
    expect(storedBytes(hh, pod.id)).toEqual([]);

    await open(hh, pod.id);
    // Only the inherited (stubbed) value is left: nothing from the Pod.
    expect(firstOptions(hh, pod.id).env?.['ANTHROPIC_AUTH_TOKEN']).toBe(INHERITED_AUTH_TOKEN);
  });
});

// ---------------------------------------------------------------------------
// No plaintext crosses
// ---------------------------------------------------------------------------

describe('no secret value crosses IPC, a push or a log line', () => {
  it('creating, updating, listing, opening and closing a Pod with a secret never carries the plaintext', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const responses: unknown[] = [];

    const created = await hh.invoke<Pod>('pod:create', createRequest({
      secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN },
    }));
    responses.push(created);
    if (!created.ok) throw new Error('pod:create failed');
    const podId = created.value.id;

    responses.push(
      await hh.invoke('pod:update', { podId, secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN_2 } }),
    );
    responses.push(await hh.invoke('pod:list'));
    responses.push(await hh.invoke('pod:open', podId));
    responses.push(await hh.invoke('pod:close', podId));

    const texts = [
      ...responses.map((response) => JSON.stringify(response)),
      ...hh.pushed.map((entry) => JSON.stringify(entry.payload)),
      ...hh.logged.flatMap((entry) => entry.args.map((arg) => JSON.stringify(arg) ?? '')),
    ];

    for (const text of texts) {
      expect(text.includes(TOKEN)).toBe(false);
      expect(text.includes(TOKEN_2)).toBe(false);
    }
    // Control: the same strings DO carry the secret's name, so the scan reads
    // the payloads it claims to.
    expect(texts.some((text) => text.includes('ANTHROPIC_AUTH_TOKEN'))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The start path
// ---------------------------------------------------------------------------

describe('a stored secret reaches the SDK env at start', () => {
  it('opening a Pod with a stored secret gives the first SDK call its plaintext under its own name', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN } });

    await open(hh, pod.id);
    expect(firstOptions(hh, pod.id).env?.['ANTHROPIC_AUTH_TOKEN']).toBe(TOKEN);
  });

  it('a stored secret wins over a same-named override left in envOverrides', async () => {
    const hh = harness({ cipher: makeTestCipher() });
    const podId = seedPod(hh, {
      envOverrides: { ANTHROPIC_AUTH_TOKEN: 'legacy' },
      secrets: { ANTHROPIC_AUTH_TOKEN: testEncrypt(TOKEN) },
    });

    await open(hh, podId);
    expect(firstOptions(hh, podId).env?.['ANTHROPIC_AUTH_TOKEN']).toBe(TOKEN);
  });

  it('a stored secret wins over the inherited environment', async () => {
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'inherited');
    const hh = harness({ cipher: makeTestCipher() });
    const pod = await create(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN } });

    await open(hh, pod.id);
    expect(firstOptions(hh, pod.id).env?.['ANTHROPIC_AUTH_TOKEN']).toBe(TOKEN);
  });

  it('a secret that cannot be decrypted builds no runner, rejects the open with IO and beaches the Pod', async () => {
    const hh = harness({ cipher: makeTestCipher({ decryptThrows: true }) });
    const podId = seedPod(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: testEncrypt(TOKEN) } });
    const message =
      'Cannot start this Pod: its stored ANTHROPIC_AUTH_TOKEN could not be decrypted. ' +
      'Replace or clear it in the Pod settings.';

    const result = await hh.invoke('pod:open', podId);

    // FIRST, so a start that went ahead without the secret fails HERE.
    expect(hh.runnerCount(podId)).toBe(0);
    expectFailure(result, 'IO', message);
    expect(hh.store.getPod(podId)?.status).toBe('beached');
    const statusPushes = hh
      .pushesOn<PodStatusPush>(EVENT_CHANNELS.podStatus)
      .filter((push) => push.podId === podId);
    expect(statusPushes.at(-1)).toMatchObject({ status: 'beached', detail: message });
  });

  it('a stored secret with encryption unavailable builds no runner and rejects the open with UNSUPPORTED', async () => {
    const hh = harness({ cipher: makeTestCipher({ available: false }) });
    const podId = seedPod(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: testEncrypt(TOKEN) } });

    const result = await hh.invoke('pod:open', podId);

    expect(hh.runnerCount(podId)).toBe(0);
    expectFailure(
      result,
      'UNSUPPORTED',
      'Cannot start this Pod: encryption is not available on this system, so its stored ' +
        'ANTHROPIC_AUTH_TOKEN cannot be decrypted',
    );
  });
});

// ---------------------------------------------------------------------------
// Encryption unavailable, or failing, on write
// ---------------------------------------------------------------------------

describe('a secret write that cannot be encrypted writes nothing', () => {
  it('pod:create with a secret and encryption unavailable answers UNSUPPORTED and creates no Pod', async () => {
    const hh = harness({ cipher: makeTestCipher({ available: false, encryptThrows: true }) });
    const before = await hh.invoke<Pod[]>('pod:list');

    const result = await hh.invoke('pod:create', createRequest({
      secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN },
    }));

    expectFailure(
      result,
      'UNSUPPORTED',
      'Cannot store ANTHROPIC_AUTH_TOKEN: encryption is not available on this system',
    );
    expect(await hh.invoke<Pod[]>('pod:list')).toEqual(before);
  });

  it('the UNSUPPORTED message names every refused secret, ascending, joined by a comma', async () => {
    const hh = harness({ cipher: makeTestCipher({ available: false, encryptThrows: true }) });

    const result = await hh.invoke('pod:create', createRequest({
      secrets: { AWS_BEARER_TOKEN_BEDROCK: TOKEN, ANTHROPIC_API_KEY: TOKEN_2 },
    }));

    expectFailure(
      result,
      'UNSUPPORTED',
      'Cannot store ANTHROPIC_API_KEY, AWS_BEARER_TOKEN_BEDROCK: encryption is not available on this system',
    );
  });

  it('pod:update carrying a model, overrides and a secret with encryption unavailable answers UNSUPPORTED and changes nothing', async () => {
    const hh = harness({ cipher: makeTestCipher({ available: false, encryptThrows: true }) });
    const pod = await create(hh, { model: 'haiku', envOverrides: { CI: '1' } });
    const before = hh.store.getPod(pod.id);

    const result = await hh.invoke('pod:update', {
      podId: pod.id,
      model: 'sonnet',
      envOverrides: { CI: '0' },
      secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN },
    });

    expectFailure(
      result,
      'UNSUPPORTED',
      'Cannot store ANTHROPIC_AUTH_TOKEN: encryption is not available on this system',
    );
    // `lastActiveAt` included: a refused update must not restamp it.
    expect(hh.store.getPod(pod.id)).toEqual(before);
  });

  it('pod:update whose secrets are all null succeeds with encryption unavailable and removes the secret', async () => {
    const hh = harness({ cipher: makeTestCipher({ available: false, encryptThrows: true }) });
    const podId = seedPod(hh, { secrets: { ANTHROPIC_AUTH_TOKEN: testEncrypt(TOKEN) } });

    const result = await hh.invoke<Pod>('pod:update', {
      podId,
      secrets: { ANTHROPIC_AUTH_TOKEN: null },
    });

    expect(result.ok && result.value.secretNames).toEqual([]);
    expect(storedBytes(hh, podId)).toEqual([]);
  });

  it('a PodManager built without a cipher refuses a secret write with UNSUPPORTED', async () => {
    const hh = harness();
    const before = await hh.invoke<Pod[]>('pod:list');

    const result = await hh.invoke('pod:create', createRequest({
      secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN },
    }));

    expectFailure(
      result,
      'UNSUPPORTED',
      'Cannot store ANTHROPIC_AUTH_TOKEN: encryption is not available on this system',
    );
    expect(await hh.invoke<Pod[]>('pod:list')).toEqual(before);
  });

  it('pod:create whose encrypt throws answers IO, creates no Pod, and neither the message nor a log line carries the plaintext', async () => {
    const hh = harness({ cipher: makeTestCipher({ encryptThrows: true }) });
    const before = await hh.invoke<Pod[]>('pod:list');

    const result = await hh.invoke('pod:create', createRequest({
      secrets: { ANTHROPIC_AUTH_TOKEN: TOKEN },
    }));

    expectFailure(result, 'IO', 'Could not encrypt ANTHROPIC_AUTH_TOKEN');
    expect(await hh.invoke<Pod[]>('pod:list')).toEqual(before);
    expect(JSON.stringify(result).includes(TOKEN)).toBe(false);
    for (const entry of hh.logged) {
      for (const arg of entry.args) {
        expect(String(arg).includes(TOKEN)).toBe(false);
        expect((JSON.stringify(arg) ?? '').includes(TOKEN)).toBe(false);
      }
    }
  });
});
