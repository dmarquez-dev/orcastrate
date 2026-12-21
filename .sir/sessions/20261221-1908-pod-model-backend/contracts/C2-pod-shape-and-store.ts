// frozen: 20261221-1908-pod-model-backend, Gate 2
/**
 * CONTRACT C2 - the Pod's two new fields and the store surface for a Pod's
 * model and its encrypted secrets. Declarations only.
 *
 * Boundary between T2 (implementer: `SqliteEventStore`, migration 11, the
 * row mappers) and T3 (consumer: `PodManager`) and T5 (consumer: the Pod
 * settings dialog reads `model` and `secretNames`).
 *
 * Source homes, every one owned by T2:
 *   - `Pod.model`, `Pod.secretNames`: the `Pod` interface in
 *     `src/shared/contracts/events.ts`, appended after `lastActiveAt` in the
 *     order below.
 *   - `CreatePodInput` additions, `UpdatePodPatch`, `PodSecretCiphertext`,
 *     `getPodSecrets`: `src/shared/contracts/event-store.ts`.
 *   - The implementation: `src/main/store/sqlite-event-store.ts`,
 *     `src/main/store/rows.ts`; the DDL: contract C3, in
 *     `src/main/store/schema.ts`.
 *
 * Resolved inputs, read at base 0e27518:
 *   - `EventStore.updatePod` takes `Partial<Pick<Pod, 'title' | 'ccSessionId'
 *     | 'permissionMode' | 'envOverrides' | 'tabOrder' | 'status' |
 *     'lastActiveAt'>>` and refreshes `lastActiveAt` to now unless the patch
 *     supplies it (`src/shared/contracts/event-store.ts:128-147`).
 *   - `SqliteEventStore.createPod` and `updatePod` each run one statement
 *     with no transaction (`src/main/store/sqlite-event-store.ts:171-238`);
 *     `appendMany` is the store's transaction precedent (`:390-392`).
 *   - `src/shared/**` is compiled by `tsconfig.web.json` with `"types": []`,
 *     so no declaration here may name `Buffer`; ciphertext is `Uint8Array`
 *     (better-sqlite3 reads a BLOB as a `Buffer`, which is one).
 */

import type { CreatePodInput } from '../../../../src/shared/contracts/event-store';
import type { Pod, PodId } from '../../../../src/shared/contracts/events';

// ---------------------------------------------------------------------------
// 1. The Pod
// ---------------------------------------------------------------------------

/** Appended to `Pod`, after `lastActiveAt`, in this order. Both REQUIRED. */
export interface PodAdditions {
  /**
   * The model the Pod's session starts with, passed as the SDK's
   * `Options.model`. null: no `model` is passed and the CLI default applies.
   * Never `''`.
   */
  model: string | null;
  /**
   * The names under which this Pod has an encrypted secret stored, ascending
   * by UTF-16 code unit (`Array.prototype.sort()` order), each at most once.
   * `[]` when none. NEVER a value: no secret value is part of `Pod`, so none
   * reaches the renderer with it.
   */
  secretNames: string[];
}

// ---------------------------------------------------------------------------
// 2. Inputs
// ---------------------------------------------------------------------------

/** Appended to `CreatePodInput`. Both OPTIONAL, so no existing caller changes. */
export interface CreatePodInputAdditions {
  /** Absent or null: the Pod has no model. */
  model?: string | null;
  /** Ciphertext by variable name, as the caller's cipher produced it. Absent or `{}`: none. */
  secrets?: Readonly<Record<string, Uint8Array>>;
}

/**
 * The second parameter of `EventStore.updatePod`, replacing the inline
 * `Partial<Pick<Pod, ...>>` with this named type. Every key optional; only the
 * supplied keys change.
 *
 *   - `model`: a string stores it; null removes it.
 *   - `secrets`: per name, a `Uint8Array` stores (or replaces) that name's
 *     ciphertext and null removes it (no error when nothing was stored). A
 *     name the patch does not mention is left as it is.
 *   - `lastActiveAt` keeps its rule: every `updatePod` call refreshes it to
 *     now unless the patch supplies it, a patch that supplies only `model` or
 *     only `secrets` included.
 */
export type UpdatePodPatch = Partial<
  Pick<
    Pod,
    | 'title'
    | 'ccSessionId'
    | 'permissionMode'
    | 'envOverrides'
    | 'tabOrder'
    | 'status'
    | 'lastActiveAt'
  > &
    Pick<PodAdditions, 'model'>
> & {
  secrets?: Readonly<Record<string, Uint8Array | null>>;
};

/** One stored secret, as `getPodSecrets` returns it. */
export interface PodSecretCiphertext {
  name: string;
  /** The stored bytes, exactly as written. */
  ciphertext: Uint8Array;
}

// ---------------------------------------------------------------------------
// 3. The store
// ---------------------------------------------------------------------------

/**
 * READS. `getPod`, `listPods`, `createPod` and `updatePod` all return Pods
 * carrying `model` and `secretNames`, read from the two tables of contract
 * C3. A Pod with no `pod_models` row reads `model: null`; one with no
 * `pod_secrets` row reads `secretNames: []`. Deleting a Pod removes both by
 * `ON DELETE CASCADE`; `deletePod` itself is unchanged.
 */
export interface EventStoreAdditions {
  /**
   * Unchanged in name; `CreatePodInput` gains `CreatePodInputAdditions`. Now
   * also stores `input.model` and `input.secrets`.
   *
   * ALL OR NOTHING. The `pods` row, the model and every secret are written in
   * ONE transaction (`this.db.transaction(...)`): any failure, a duplicate id
   * (CONFLICT) or a refused secret write included, leaves no `pods` row, no
   * model and no secret for `input.id`.
   *
   * Returns the Pod as stored, with `model` and `secretNames`.
   */
  createPod(input: CreatePodInput & CreatePodInputAdditions): Pod;

  /**
   * `updatePod(id, patch: UpdatePodPatch): Pod`.
   *
   * ALL OR NOTHING. Every change the patch asks for, to the `pods` row, the
   * model and the secrets, is made in ONE transaction: any failure leaves the
   * Pod's row, model and secrets exactly as they were.
   *
   * Errors:
   *   - no Pod has `id`: throws `EventStoreError` NOT_FOUND and writes nothing.
   *   - a database failure throws `EventStoreError` as every write does, and
   *     writes nothing.
   *
   * Returns the Pod as stored after the update, with `model` and `secretNames`.
   */
  updatePod(id: PodId, patch: UpdatePodPatch): Pod;

  /**
   * The Pod's stored secrets, ascending by `name` (as `secretNames` orders
   * them). `[]` for a Pod with none and for an id no Pod has (not an error).
   * Read-only. Main's only route to a ciphertext; the renderer never calls it.
   *
   * Errors: a database failure throws `EventStoreError` (IO).
   */
  getPodSecrets(podId: PodId): PodSecretCiphertext[];
}
