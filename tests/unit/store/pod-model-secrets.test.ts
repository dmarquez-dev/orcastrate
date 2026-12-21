/**
 * A Pod's model and its encrypted secrets in the store: `createPod` and
 * `updatePod` write them, every Pod read carries `model` and `secretNames`,
 * and `getPodSecrets` returns the stored ciphertext.
 *
 * Every test opens its own file-backed store in a fresh temp directory, so the
 * `pod_models` and `pod_secrets` rows can be counted, and a failure provoked,
 * through a second raw connection on the same path. The bytes stored here are
 * arbitrary: the store is handed ciphertext and never encrypts or decrypts.
 */

import { afterEach, describe, expect, it } from 'vitest';

import type { EventStore } from '../../../src/shared/contracts/event-store';
import type { PodId } from '../../../src/shared/contracts/events';
import { catchStoreError, cleanupStores, fileStore, podInput, rawDb, tempDbPath } from './helpers';

afterEach(cleanupStores);

/** A migrated file-backed store, and the path a raw connection can open. */
function openStore(): { store: EventStore; path: string } {
  const path = tempDbPath();
  const store = fileStore(path);
  store.migrate();
  return { store, path };
}

/** The Pod's `pod_models` rows, read through a raw connection. */
function modelRows(path: string, podId: PodId): { model: string }[] {
  return rawDb(path)
    .prepare<unknown[], { model: string }>('SELECT model FROM pod_models WHERE pod_id = ?')
    .all(podId);
}

/** The Pod's `pod_secrets` rows as `[name, bytes]`, by name, read through a raw connection. */
function secretRows(path: string, podId: PodId): [string, number[]][] {
  return rawDb(path)
    .prepare<unknown[], { name: string; ciphertext: Uint8Array }>(
      'SELECT name, ciphertext FROM pod_secrets WHERE pod_id = ? ORDER BY name',
    )
    .all(podId)
    .map((r) => [r.name, Array.from(r.ciphertext)]);
}

function podRowCount(path: string, podId: PodId): number {
  return rawDb(path).prepare<unknown[], { n: number }>('SELECT COUNT(*) AS n FROM pods WHERE id = ?').get(podId)?.n ?? -1;
}

/**
 * Makes every `pod_secrets` insert fail, through a second connection: the
 * store's next secret write is refused by the database after the writes that
 * precede it in the same call have run.
 */
function refuseSecretWrites(path: string): void {
  rawDb(path).exec(
    "CREATE TRIGGER refuse_secret_write BEFORE INSERT ON pod_secrets BEGIN SELECT RAISE(ABORT, 'secret write refused'); END;",
  );
}

describe('createPod with a model and secrets', () => {
  it('returns the model and secretNames ascending by name, and getPod and listPods return the same', () => {
    const { store } = openStore();
    // Inserted ZED first, so an order that follows insertion reads ZED first.
    const pod = store.createPod(
      podInput({ id: 'pod-ms', model: 'claude-opus-4-1', secrets: { ZED: new Uint8Array([1]), ALPHA: new Uint8Array([2]) } }),
    );

    expect(pod.model).toBe('claude-opus-4-1');
    expect(pod.secretNames).toEqual(['ALPHA', 'ZED']);
    expect(store.getPod('pod-ms')).toEqual(pod);
    expect(store.listPods()).toEqual([pod]);
  });

  it('stores no model row and no secret row when the input carries neither, and reads model null and secretNames []', () => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput({ model: null, secrets: {} }));

    expect(pod.model).toBeNull();
    expect(pod.secretNames).toEqual([]);
    expect(modelRows(path, pod.id)).toEqual([]);
    expect(secretRows(path, pod.id)).toEqual([]);
  });

  it('writes nothing when the secret write fails after the pods row: no pods, pod_models or pod_secrets row for the id', () => {
    const { store, path } = openStore();
    refuseSecretWrites(path);

    const err = catchStoreError(() =>
      store.createPod(podInput({ id: 'pod-refused', model: 'haiku', secrets: { TOKEN: new Uint8Array([9]) } })),
    );

    expect(err.message).toMatch(/secret write refused/);
    expect(podRowCount(path, 'pod-refused')).toBe(0);
    expect(modelRows(path, 'pod-refused')).toEqual([]);
    expect(secretRows(path, 'pod-refused')).toEqual([]);
    expect(store.getPod('pod-refused')).toBeNull();
  });
});

describe('updatePod with a model and secrets', () => {
  it('changes nothing when the secret write fails: getPod deep-equals its value before the call, lastActiveAt included, and no model or secret row changed', () => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput({ title: 'before', model: 'sonnet', secrets: { KEEP: new Uint8Array([5, 6]) } }));
    store.updatePod(pod.id, { lastActiveAt: '2020-01-01T00:00:00.000Z' });
    const before = store.getPod(pod.id);
    refuseSecretWrites(path);

    catchStoreError(() =>
      store.updatePod(pod.id, { title: 'after', model: 'opus', secrets: { NEW: new Uint8Array([7]) } }),
    );

    expect(store.getPod(pod.id)).toEqual(before);
    expect(modelRows(path, pod.id)).toEqual([{ model: 'sonnet' }]);
    expect(secretRows(path, pod.id)).toEqual([['KEEP', [5, 6]]]);
  });

  it('removes the pod_models row on model: null, and leaves the model unchanged when model is absent', () => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput({ model: 'sonnet' }));

    expect(store.updatePod(pod.id, { title: 'renamed' }).model).toBe('sonnet');
    expect(modelRows(path, pod.id)).toEqual([{ model: 'sonnet' }]);

    const cleared = store.updatePod(pod.id, { model: null });
    expect(modelRows(path, pod.id)).toHaveLength(0);
    expect(cleared.model).toBeNull();
  });

  it('stores and replaces a model given as a string', () => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput());

    expect(store.updatePod(pod.id, { model: 'haiku' }).model).toBe('haiku');
    expect(store.updatePod(pod.id, { model: 'opus' }).model).toBe('opus');
    expect(modelRows(path, pod.id)).toEqual([{ model: 'opus' }]);
  });

  it('removes only the named secret on null: another stored secret keeps its bytes, and nulling a name never stored throws nothing', () => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput({ secrets: { A: new Uint8Array([1, 1]), B: new Uint8Array([2, 2]) } }));

    const updated = store.updatePod(pod.id, { secrets: { A: null } });

    expect(secretRows(path, pod.id)).toEqual([['B', [2, 2]]]);
    expect(updated.secretNames).toEqual(['B']);

    expect(() => store.updatePod(pod.id, { secrets: { NEVER_STORED: null } })).not.toThrow();
    expect(secretRows(path, pod.id)).toEqual([['B', [2, 2]]]);
  });

  it('replaces a secret given as a Uint8Array, and getPodSecrets returns the new bytes byte for byte', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput({ secrets: { TOKEN: new Uint8Array([1, 2, 3]) } }));
    const replacement = new Uint8Array([0, 255, 128, 7, 0]);

    const updated = store.updatePod(pod.id, { secrets: { TOKEN: replacement } });

    expect(updated.secretNames).toEqual(['TOKEN']);
    const stored = store.getPodSecrets(pod.id);
    expect(stored.map((s) => s.name)).toEqual(['TOKEN']);
    expect(Array.from(stored[0]?.ciphertext ?? [])).toEqual([0, 255, 128, 7, 0]);
  });

  it('throws NOT_FOUND for an unknown id with a model and secrets, and leaves both tables with no row for that id', () => {
    const { store, path } = openStore();

    const err = catchStoreError(() =>
      store.updatePod('ghost', { model: 'opus', secrets: { TOKEN: new Uint8Array([1]) } }),
    );

    expect(err.code).toBe('NOT_FOUND');
    expect(modelRows(path, 'ghost')).toEqual([]);
    expect(secretRows(path, 'ghost')).toEqual([]);
  });
});

describe('updatePod keeps the lastActiveAt rule', () => {
  it('refreshes lastActiveAt on a patch of only model', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());
    const stale = '2020-01-01T00:00:00.000Z';
    store.updatePod(pod.id, { lastActiveAt: stale });

    const updated = store.updatePod(pod.id, { model: 'haiku' });

    expect(updated.model).toBe('haiku');
    expect(updated.lastActiveAt).not.toBe(stale);
    expect(Date.parse(updated.lastActiveAt)).toBeGreaterThan(Date.parse(stale));
  });

  it('stores exactly the supplied lastActiveAt on a patch that also carries secrets and envOverrides', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());
    const stamp = '2021-06-01T12:00:00.000Z';

    const updated = store.updatePod(pod.id, {
      lastActiveAt: stamp,
      secrets: { TOKEN: new Uint8Array([4]) },
      envOverrides: { FOO: 'bar' },
    });

    expect(updated.secretNames).toEqual(['TOKEN']);
    expect(updated.envOverrides).toEqual({ FOO: 'bar' });
    expect(updated.lastActiveAt).toBe(stamp);
    expect(store.getPod(pod.id)?.lastActiveAt).toBe(stamp);
  });
});

describe('getPodSecrets', () => {
  it('returns name and ciphertext ascending by name with the bytes as written, and changes no row', () => {
    const { store } = openStore();
    const pod = store.createPod(
      podInput({ secrets: { ZED: new Uint8Array([3, 2, 1]), ALPHA: new Uint8Array([]), MID: new Uint8Array([0, 9]) } }),
    );
    const before = store.getPod(pod.id);

    const secrets = store.getPodSecrets(pod.id);

    expect(secrets.map((s) => [s.name, Array.from(s.ciphertext)])).toEqual([
      ['ALPHA', []],
      ['MID', [0, 9]],
      ['ZED', [3, 2, 1]],
    ]);
    for (const s of secrets) expect(s.ciphertext).toBeInstanceOf(Uint8Array);
    expect(store.getPod(pod.id)).toEqual(before);
  });

  it('returns [] for a Pod with no secrets and for an unknown id', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());

    expect(store.getPodSecrets(pod.id)).toEqual([]);
    expect(store.getPodSecrets('ghost')).toEqual([]);
  });
});
