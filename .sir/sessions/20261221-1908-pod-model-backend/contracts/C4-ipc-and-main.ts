// frozen: 20261221-1908-pod-model-backend, Gate 2
/**
 * CONTRACT C4 - the IPC request additions, main's validation and handling of
 * a model and secrets, the cipher, the runner's model option and the
 * plaintext sweep. Declarations only.
 *
 * Boundaries:
 *   - Section 1 (request types): T1 implements in
 *     `src/shared/contracts/ipc.ts`; T3 (validation, `PodManager`) and T5
 *     (`PodsChrome` sends them) consume.
 *   - Sections 2-6: T3 implements; the renderer (T5) sees only the codes and
 *     messages of section 2 and 3 through `IpcResult`.
 *
 * Source homes:
 *   - Section 1: `CreatePodRequest`, `UpdatePodRequest` in
 *     `src/shared/contracts/ipc.ts` (T1). No channel is added or renamed.
 *   - Section 2: `src/main/ipc/validate.ts` (T3).
 *   - Section 3, 6: `PodManager` in `src/main/pod-manager/pod-manager.ts` (T3).
 *   - Section 4: `src/main/pod-manager/secret-cipher.ts` (new, T3), exported
 *     through `src/main/pod-manager/index.ts`; bound to Electron's
 *     `safeStorage` in `src/main/index.ts` and nowhere else (T3).
 *   - Section 5: `PodRunnerOptions` in `src/shared/contracts/pod-runner.ts`,
 *     read by `buildSdkOptions` in `src/main/pod/options.ts` (T3).
 *
 * Resolved inputs, read at base 0e27518:
 *   - `IpcErrorCode` already has `INVALID_ARGUMENT`, `UNSUPPORTED` and `IO`
 *     (`src/shared/contracts/ipc.ts:77-86`); `toIpcError` keeps an
 *     `IpcFailure`'s code and message (`src/main/ipc/errors.ts:89-112`).
 *   - `buildEnv` merges `process.env` then `envOverrides`
 *     (`src/main/pod/options.ts:91-100`); `buildSdkOptions` sets no `model`
 *     (`:214-268`). SDK 0.3.235 declares `Options.model?: string`.
 *   - `PodManager.#start` builds the runner's options at
 *     `src/main/pod-manager/pod-manager.ts:693-700`; `#markBeached` records
 *     and pushes `'beached'` (`:1827-1831`).
 *   - `PodManagerDeps` already injects `now`, `isDirectory` and `logger` as
 *     optional members with defaults (`:122-135`).
 *   - Electron 43.4.0 `SafeStorage`: `isEncryptionAvailable(): boolean`,
 *     `encryptString(plainText: string): Buffer` (throws on failure),
 *     `decryptString(encrypted: Buffer): string`
 *     (`node_modules/electron/electron.d.ts:11915-11982`).
 *   - `src/main/index.ts` calls `manager.reconcileStartup();` inside
 *     `app.whenReady()` before `createMainWindow()`, and
 *     `tests/unit/pod-manager/call-site.test.ts` pins that order.
 */

import type { ProtectedName } from './C1-pod-backend';
import type { PodId } from '../../../../src/shared/contracts/events';

// ---------------------------------------------------------------------------
// 1. Request additions (T1)
// ---------------------------------------------------------------------------

/** Appended to `CreatePodRequest`. Both optional. */
export interface CreatePodRequestAdditions {
  /** Absent or null: no model, the CLI default applies. Otherwise a non-empty string. */
  model?: string | null;
  /** Each a non-empty string. Absent or `{}`: no secret. */
  secrets?: Partial<Record<ProtectedName, string>>;
}

/** Appended to `UpdatePodRequest`. Both optional; absent means unchanged. */
export interface UpdatePodRequestAdditions {
  /** A non-empty string sets the model; null clears it. */
  model?: string | null;
  /**
   * Per name: a non-empty string sets (or replaces) that secret, null clears
   * it, and a name left out is unchanged.
   */
  secrets?: Partial<Record<ProtectedName, string | null>>;
}

// ---------------------------------------------------------------------------
// 2. Validation (T3, `src/main/ipc/validate.ts`)
// ---------------------------------------------------------------------------

/**
 * Checked by `requireCreatePodRequest` and `requireUpdatePodRequest`, before
 * `PodManager` sees the request. Each failure is
 * `IpcFailure('INVALID_ARGUMENT', <message>)` with EXACTLY the message shown,
 * `<key>` being the offending key as sent. The validated request carries
 * `model` and `secrets` through when present (they are rebuilt from known
 * keys, as every other field is).
 *
 *   envOverrides key for which `isProtectedName(key)` (contract C1) is true,
 *   in either request:
 *     `envOverrides.<key> is a protected name; send it in secrets so it is stored encrypted`
 *   `model` present and neither null nor a string whose trim is not `''`:
 *     `model must be a non-empty string or null`
 *   `secrets` present and not a plain object:
 *     `secrets must be an object`
 *   a `secrets` key that is not EXACTLY one of `PROTECTED_NAMES`:
 *     `secrets.<key> is not a protected name`
 *   in a create request, a `secrets` value that is not a string whose trim
 *   is not `''`:
 *     `secrets.<key> must be a non-empty string`
 *   in an update request, a `secrets` value that is neither null nor such a
 *   string:
 *     `secrets.<key> must be a non-empty string or null`
 *
 * A message never contains a secret's value.
 */
export type ValidationRules = never;

// ---------------------------------------------------------------------------
// 3. PodManager: create, update, start (T3)
// ---------------------------------------------------------------------------

/**
 * CREATE (`pods.create`) and UPDATE (`pods.update`).
 *
 *   - If the request carries at least one secret whose value is a string and
 *     `cipher.isAvailable()` is false, it is refused BEFORE any store call
 *     with `IpcFailure('UNSUPPORTED', 'Cannot store <NAMES>: encryption is not available on this system')`,
 *     `<NAMES>` being those names ascending, joined by `', '`. Nothing is
 *     written: no Pod, no field of an existing Pod, no model, no secret.
 *     A request whose secrets are all null (clears) needs no encryption and
 *     is not refused.
 *   - Otherwise every string secret is encrypted with `cipher.encrypt`
 *     BEFORE any store call. If `encrypt` throws, the request fails with
 *     `IpcFailure('IO', 'Could not encrypt <NAME>', { cause })` and nothing
 *     is written.
 *   - Then ONE store call writes the Pod's fields, its model and the
 *     ciphertexts: `createPod({ ..., model, secrets })` or
 *     `updatePod(id, { ..., model?, secrets? })` (contract C2), so the write
 *     is all or nothing. Only ciphertext reaches the store.
 *   - `model` absent from an update leaves the model unchanged; on create,
 *     absent means null.
 *   - An update of an open Pod changes nothing in its live session: the
 *     model, the overrides and the secrets take effect at its next start.
 *
 * START (`#start`, used by open, reconnect and the resume-fallback retry).
 *
 *   - BEFORE the runner is created (`createRunner` is not called on
 *     failure), main reads `store.getPodSecrets(pod.id)` and decrypts each
 *     with `cipher.decrypt`, ascending by name.
 *       - cipher unavailable and at least one secret stored: fails with
 *         `IpcFailure('UNSUPPORTED', 'Cannot start this Pod: encryption is not available on this system, so its stored <NAME> cannot be decrypted')`.
 *       - `decrypt` throws: fails with
 *         `IpcFailure('IO', 'Cannot start this Pod: its stored <NAME> could not be decrypted. Replace or clear it in the Pod settings.', { cause })`.
 *     `<NAME>` is the first failing name. On either failure the Pod is marked
 *     `'beached'` through `#markBeached(pod.id, null, <the message>)` and
 *     the open, reconnect or retry rejects with that failure. The CLI is
 *     never launched without a stored secret.
 *   - The runner's options carry
 *     `envOverrides: { ...pod.envOverrides, ...<decrypted secrets by name> }`,
 *     so `buildEnv` yields `process.env`, then the Pod's overrides, then the
 *     secrets: a secret wins over a same-named override and over the
 *     inherited environment.
 *   - The runner's options carry `model: pod.model` when it is not null, and
 *     no `model` key at all when it is null.
 *
 * IPC SURFACE. No IPC response and no push carries a secret's value: a Pod
 * crosses with `secretNames` only (contract C2), and no log line written by
 * main carries one either (backend discipline, Logging).
 */
export type PodManagerRules = never;

// ---------------------------------------------------------------------------
// 4. The cipher (T3, `src/main/pod-manager/secret-cipher.ts`)
// ---------------------------------------------------------------------------

/**
 * Main's only way to encrypt or decrypt a secret. Injected into `PodManager`
 * so that no test needs Electron; this file imports nothing from `electron`.
 */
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
 * The adapter `src/main/index.ts` binds. `isAvailable` is
 * `storage.isEncryptionAvailable()`, asked on every call (never cached);
 * `encrypt` is `storage.encryptString`; `decrypt` passes a `Buffer` holding
 * the same bytes to `storage.decryptString`. Errors from `storage` propagate
 * unchanged.
 */
export declare function safeStorageCipher(storage: SafeStorageLike): SecretCipher;

/**
 * The default when `PodManagerDeps.cipher` is not supplied: `isAvailable()`
 * is false, and `encrypt` and `decrypt` throw `Error('encryption is not available')`.
 * So a manager built without a cipher refuses every secret write
 * (UNSUPPORTED) and stores no plaintext.
 */
export declare const UNAVAILABLE_CIPHER: SecretCipher;

/** Appended to `PodManagerDeps`. */
export interface PodManagerDepsAdditions {
  /** Defaults to `UNAVAILABLE_CIPHER`. `src/main/index.ts` passes `safeStorageCipher(safeStorage)`. */
  cipher?: SecretCipher;
}

// ---------------------------------------------------------------------------
// 5. The runner's model (T3)
// ---------------------------------------------------------------------------

/** Appended to `PodRunnerOptions` in `src/shared/contracts/pod-runner.ts`. */
export interface PodRunnerOptionsAdditions {
  /**
   * Passed as the SDK's `Options.model`. `buildSdkOptions` sets
   * `options.model` only when this is a string; when it is absent the SDK
   * options have no `model` key at all, so the CLI default applies.
   */
  model?: string;
}

// ---------------------------------------------------------------------------
// 6. The plaintext sweep (T3)
// ---------------------------------------------------------------------------

export interface PlaintextSweepEntry {
  podId: PodId;
  /** The canonical protected names found, ascending. */
  names: ProtectedName[];
}

export interface PlaintextSecretSweep {
  /** Pods whose plaintext secrets were moved into the encrypted store. */
  moved: PlaintextSweepEntry[];
  /** Pods left as they were because encryption is unavailable. */
  left: PlaintextSweepEntry[];
  /** Pods left as they were because `encrypt` threw. */
  failed: PlaintextSweepEntry[];
}

export interface PodManagerAdditions {
  /**
   * D2's recommended option. Called ONCE, from `src/main/index.ts`, as the
   * one line `manager.sweepPlaintextSecrets();` inside `app.whenReady()`,
   * after `manager.reconcileStartup();` and before the first
   * `createMainWindow();`. Its result is discarded there; it exists for tests.
   *
   * For each Pod (`listPods()` order) whose `envOverrides` hold at least one
   * key `k` with `isProtectedName(k)` (contract C1):
   *   - cipher available: each such key's canonical name
   *     (`protectedNameOf(k)`) gets the encrypted value, unless the Pod
   *     already has a secret stored under that name, in which case the stored
   *     secret is kept. When two keys spell the same canonical name, the
   *     exact-case key's value is used, else the first in key order. Every
   *     such key is removed from `envOverrides`. One
   *     `updatePod(pod.id, { envOverrides, secrets, lastActiveAt: pod.lastActiveAt })`
   *     per Pod, so the move is all or nothing per Pod and `lastActiveAt`
   *     does not move. The Pod is listed in `moved`.
   *   - cipher unavailable: nothing is written; ONE `logger.warn` for the Pod
   *     whose first argument names the Pod id and each canonical name, and
   *     never a value. The Pod is listed in `left`.
   *   - `encrypt` throws: nothing is written for that Pod; ONE
   *     `logger.error` naming the Pod id and the names; the sweep continues
   *     with the next Pod. The Pod is listed in `failed`.
   * A Pod with no protected key produces no write, no log line and no entry.
   * Pushes nothing (no window exists yet). Never throws for a single Pod's
   * failure.
   */
  sweepPlaintextSecrets(): PlaintextSecretSweep;
}
