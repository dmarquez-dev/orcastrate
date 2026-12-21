/**
 * Main's only way to encrypt or decrypt a Pod's secret.
 *
 * `PodManager` takes a `SecretCipher` by injection, so nothing under test
 * needs Electron. THIS FILE IMPORTS NOTHING FROM `electron`: the adapter below
 * is written against `SafeStorageLike`, the structural slice of Electron's
 * `safeStorage` it uses, and `src/main/index.ts` is the one module that hands
 * it the real `safeStorage`.
 */

/** Encrypts and decrypts one secret value. */
export interface SecretCipher {
  /** Whether `encrypt` and `decrypt` can work now. */
  isAvailable(): boolean;
  /** Throws when it cannot encrypt. */
  encrypt(plaintext: string): Uint8Array;
  /** Throws when it cannot decrypt. */
  decrypt(ciphertext: Uint8Array): string;
}

/**
 * The structural slice of Electron's `safeStorage` that the adapter uses.
 * `src/main/index.ts` passes Electron's `safeStorage` itself.
 */
export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Uint8Array;
  decryptString(encrypted: Buffer): string;
}

/**
 * The adapter `src/main/index.ts` binds.
 *
 * AVAILABILITY IS ASKED ON EVERY CALL, never cached: Electron answers false
 * before the app is ready, and a cached early answer would refuse every
 * secret for the life of the process.
 *
 * `decryptString` takes a `Buffer`, while the store hands back a `Uint8Array`
 * (better-sqlite3 reads a BLOB as a `Buffer`, but the contract only promises
 * the wider type), so the bytes are copied into one. Errors from `storage`
 * propagate unchanged: the caller decides what a failure means.
 */
export function safeStorageCipher(storage: SafeStorageLike): SecretCipher {
  return {
    isAvailable: (): boolean => storage.isEncryptionAvailable(),
    encrypt: (plaintext: string): Uint8Array => storage.encryptString(plaintext),
    decrypt: (ciphertext: Uint8Array): string => storage.decryptString(Buffer.from(ciphertext)),
  };
}

function encryptionNotAvailable(): never {
  throw new Error('encryption is not available');
}

/**
 * The default when `PodManagerDeps.cipher` is not supplied. It is never
 * available, so a manager built without a cipher refuses every secret write
 * (UNSUPPORTED) and so can store no plaintext.
 */
export const UNAVAILABLE_CIPHER: SecretCipher = Object.freeze({
  isAvailable: (): boolean => false,
  encrypt: (): Uint8Array => encryptionNotAvailable(),
  decrypt: (): string => encryptionNotAvailable(),
});
