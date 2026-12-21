/**
 * The startup sweep that moves a protected name still sitting as plain text
 * in a Pod's stored `envOverrides` into the encrypted store.
 *
 * Pods are seeded straight into the store, as a build from before secrets
 * existed would have left them. Every value is made up.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { makeTestCipher, testEncrypt, type TestCipherOptions } from '../ipc/helpers';
import { makeManagerHarness, seedPod, type ManagerHarness } from './helpers';

let h: ManagerHarness | undefined;

afterEach(async () => {
  await h?.dispose();
  h = undefined;
});

function harness(options: TestCipherOptions = {}): ManagerHarness {
  h = makeManagerHarness({ cipher: makeTestCipher(options) });
  return h;
}

/** The stored secrets of a Pod, decrypted with the test cipher. */
function decryptedSecrets(hh: ManagerHarness, podId: string): Record<string, string> {
  const cipher = makeTestCipher();
  return Object.fromEntries(
    hh.raw.getPodSecrets(podId).map((secret) => [secret.name, cipher.decrypt(secret.ciphertext)]),
  );
}

function storedBytes(hh: ManagerHarness, podId: string): { name: string; bytes: number[] }[] {
  return hh.raw
    .getPodSecrets(podId)
    .map((secret) => ({ name: secret.name, bytes: Array.from(secret.ciphertext) }));
}

describe('sweepPlaintextSecrets with encryption available', () => {
  it('moves a protected key into the encrypted store under its canonical name and keeps the other overrides', () => {
    const hh = harness();
    const podId = seedPod(hh, { envOverrides: { anthropic_auth_token: 'legacy', CI: '1' } });

    const result = hh.manager.sweepPlaintextSecrets();

    expect(hh.raw.getPod(podId)?.envOverrides).toEqual({ CI: '1' });
    expect(decryptedSecrets(hh, podId)).toEqual({ ANTHROPIC_AUTH_TOKEN: 'legacy' });
    expect(result).toEqual({
      moved: [{ podId, names: ['ANTHROPIC_AUTH_TOKEN'] }],
      left: [],
      failed: [],
    });
  });

  it("keeps the swept Pod's lastActiveAt", () => {
    const hh = harness();
    const lastActiveAt = '2026-03-04T05:06:07.000Z';
    const podId = seedPod(hh, {
      lastActiveAt,
      envOverrides: { ANTHROPIC_API_KEY: 'made-up-plain-key' },
    });

    hh.manager.sweepPlaintextSecrets();

    expect(hh.raw.getPod(podId)?.lastActiveAt).toBe(lastActiveAt);
    expect(hh.raw.getPod(podId)?.envOverrides).toEqual({});
  });

  it('keeps a secret already stored under that name and still drops the plaintext key', () => {
    const hh = harness();
    const podId = seedPod(hh, {
      envOverrides: { ANTHROPIC_AUTH_TOKEN: 'made-up-plain-token' },
      secrets: { ANTHROPIC_AUTH_TOKEN: testEncrypt('made-up-stored-token') },
    });
    const before = storedBytes(hh, podId);

    const result = hh.manager.sweepPlaintextSecrets();

    expect(storedBytes(hh, podId)).toEqual(before);
    expect(decryptedSecrets(hh, podId)).toEqual({ ANTHROPIC_AUTH_TOKEN: 'made-up-stored-token' });
    expect(hh.raw.getPod(podId)?.envOverrides).toEqual({});
    expect(result.moved).toEqual([{ podId, names: ['ANTHROPIC_AUTH_TOKEN'] }]);
  });

  it('when two keys spell one name, the exact-case key supplies the value and both are removed', () => {
    const hh = harness();
    const podId = seedPod(hh, {
      envOverrides: {
        anthropic_auth_token: 'made-up-lower-case',
        ANTHROPIC_AUTH_TOKEN: 'made-up-exact-case',
        CI: '1',
      },
    });

    hh.manager.sweepPlaintextSecrets();

    expect(decryptedSecrets(hh, podId)).toEqual({ ANTHROPIC_AUTH_TOKEN: 'made-up-exact-case' });
    expect(hh.raw.getPod(podId)?.envOverrides).toEqual({ CI: '1' });
  });
});

describe('sweepPlaintextSecrets when it cannot encrypt', () => {
  it('with encryption unavailable writes nothing, warns once naming the Pod and the name, and lists the Pod as left', () => {
    const hh = harness({ available: false, encryptThrows: true });
    const plain = 'made-up-plain-left-behind';
    const podId = seedPod(hh, { envOverrides: { ANTHROPIC_AUTH_TOKEN: plain, CI: '1' } });
    const podBefore = hh.raw.getPod(podId);
    const secretsBefore = hh.raw.getPodSecrets(podId);

    const result = hh.manager.sweepPlaintextSecrets();

    expect(hh.spy.writes).toEqual([]);
    expect(hh.raw.getPod(podId)).toEqual(podBefore);
    expect(hh.raw.getPodSecrets(podId)).toEqual(secretsBefore);

    expect(hh.logged).toHaveLength(1);
    const [entry] = hh.logged;
    expect(entry?.level).toBe('warn');
    expect(String(entry?.args[0])).toContain(podId);
    expect(String(entry?.args[0])).toContain('ANTHROPIC_AUTH_TOKEN');
    for (const arg of entry?.args ?? []) {
      expect(String(arg).includes(plain)).toBe(false);
      expect((JSON.stringify(arg) ?? '').includes(plain)).toBe(false);
    }

    expect(result).toEqual({
      moved: [],
      left: [{ podId, names: ['ANTHROPIC_AUTH_TOKEN'] }],
      failed: [],
    });
  });

  it('when encrypt throws for one Pod, that Pod is untouched and logged once, and the next Pod is still moved', () => {
    const poison = 'made-up-value-the-cipher-refuses';
    const hh = harness({ encryptThrows: (plaintext) => plaintext === poison });
    const failing = seedPod(hh, { envOverrides: { ANTHROPIC_AUTH_TOKEN: poison } });
    const moving = seedPod(hh, { envOverrides: { AWS_BEARER_TOKEN_BEDROCK: 'made-up-bedrock' } });
    const failingBefore = hh.raw.getPod(failing);

    const result = hh.manager.sweepPlaintextSecrets();

    expect(hh.raw.getPod(failing)).toEqual(failingBefore);
    expect(hh.raw.getPodSecrets(failing)).toEqual([]);

    const errors = hh.logged.filter((entry) => entry.level === 'error');
    expect(errors).toHaveLength(1);
    expect(String(errors[0]?.args[0])).toContain(failing);
    for (const arg of errors[0]?.args ?? []) {
      expect(String(arg).includes(poison)).toBe(false);
    }

    expect(hh.raw.getPod(moving)?.envOverrides).toEqual({});
    expect(decryptedSecrets(hh, moving)).toEqual({ AWS_BEARER_TOKEN_BEDROCK: 'made-up-bedrock' });
    expect(result).toEqual({
      moved: [{ podId: moving, names: ['AWS_BEARER_TOKEN_BEDROCK'] }],
      left: [],
      failed: [{ podId: failing, names: ['ANTHROPIC_AUTH_TOKEN'] }],
    });
  });
});

describe('sweepPlaintextSecrets with nothing to do', () => {
  it('a Pod with no protected key produces no write, no log line and no entry', () => {
    const hh = harness();
    seedPod(hh, { envOverrides: { CI: '1', ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' } });

    const result = hh.manager.sweepPlaintextSecrets();

    expect(hh.spy.writes).toEqual([]);
    expect(hh.logged).toEqual([]);
    expect(result).toEqual({ moved: [], left: [], failed: [] });
  });
});
