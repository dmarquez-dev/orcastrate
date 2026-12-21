/**
 * The cipher adapter over Electron's `safeStorage`, exercised against a fake
 * `SafeStorageLike` so no test needs Electron, and the never-available default
 * a `PodManager` gets when no cipher is supplied.
 */

import { describe, expect, it } from 'vitest';

import type { SafeStorageLike } from '../../../src/main/pod-manager';
import { safeStorageCipher, UNAVAILABLE_CIPHER } from '../../../src/main/pod-manager';

interface FakeStorage extends SafeStorageLike {
  availabilityAsks: number;
  decryptArgs: unknown[];
}

function fakeStorage(overrides: Partial<SafeStorageLike> & { answers?: boolean[] } = {}): FakeStorage {
  const answers = overrides.answers ?? [true];
  const storage: FakeStorage = {
    availabilityAsks: 0,
    decryptArgs: [],
    isEncryptionAvailable(): boolean {
      const answer = answers[Math.min(storage.availabilityAsks, answers.length - 1)] ?? false;
      storage.availabilityAsks += 1;
      return answer;
    },
    encryptString: overrides.encryptString ?? ((): Uint8Array => Uint8Array.of(1, 2, 3)),
    decryptString:
      overrides.decryptString ??
      ((encrypted: Buffer): string => {
        storage.decryptArgs.push(encrypted);
        return 'made-up-decrypted-value';
      }),
  };
  return storage;
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  return 'nothing was thrown';
}

describe('safeStorageCipher', () => {
  it('asks isEncryptionAvailable on every call and never caches the answer', () => {
    const storage = fakeStorage({ answers: [false, true] });
    const cipher = safeStorageCipher(storage);

    expect(cipher.isAvailable()).toBe(false);
    expect(cipher.isAvailable()).toBe(true);
    expect(storage.availabilityAsks).toBe(2);
  });

  it("returns encryptString's bytes", () => {
    const produced = Uint8Array.of(9, 8, 7, 6);
    const seen: string[] = [];
    const cipher = safeStorageCipher(
      fakeStorage({
        encryptString: (plainText: string): Uint8Array => {
          seen.push(plainText);
          return produced;
        },
      }),
    );

    expect(Array.from(cipher.encrypt('made-up-plaintext'))).toEqual([9, 8, 7, 6]);
    expect(seen).toEqual(['made-up-plaintext']);
  });

  it('passes decryptString a Buffer holding the given bytes, and returns its string', () => {
    const storage = fakeStorage();
    const cipher = safeStorageCipher(storage);

    expect(cipher.decrypt(Uint8Array.of(4, 5, 6))).toBe('made-up-decrypted-value');
    expect(storage.decryptArgs).toHaveLength(1);
    const arg = storage.decryptArgs[0];
    expect(Buffer.isBuffer(arg)).toBe(true);
    expect(Array.from(arg as Buffer)).toEqual([4, 5, 6]);
  });

  it('lets each storage error propagate unchanged', () => {
    const availabilityError = new Error('made-up availability failure');
    const encryptError = new Error('made-up encrypt failure');
    const decryptError = new Error('made-up decrypt failure');
    const cipher = safeStorageCipher({
      isEncryptionAvailable: () => {
        throw availabilityError;
      },
      encryptString: () => {
        throw encryptError;
      },
      decryptString: () => {
        throw decryptError;
      },
    });

    // The SAME object, not merely one with the same message.
    expect(thrownBy(() => cipher.isAvailable())).toBe(availabilityError);
    expect(thrownBy(() => cipher.encrypt('made-up-plaintext'))).toBe(encryptError);
    expect(thrownBy(() => cipher.decrypt(Uint8Array.of(1)))).toBe(decryptError);
  });
});

describe('UNAVAILABLE_CIPHER', () => {
  it('is never available, and its encrypt and decrypt throw', () => {
    expect(UNAVAILABLE_CIPHER.isAvailable()).toBe(false);
    expect(() => UNAVAILABLE_CIPHER.encrypt('made-up-plaintext')).toThrow('encryption is not available');
    expect(() => UNAVAILABLE_CIPHER.decrypt(Uint8Array.of(1))).toThrow('encryption is not available');
  });
});
