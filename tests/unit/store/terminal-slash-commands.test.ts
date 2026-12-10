/**
 * `EventStore.getTerminalSlashCommands` / `setTerminalSlashCommands`: the
 * Pod's stored terminal slash-command set, one `pod_terminal_slash_commands`
 * row per Pod whose `names` is a JSON array of strings.
 *
 * Every test opens its own file-backed store in a fresh temp directory and
 * creates its own Pods, so a row can also be read, or corrupted, through a raw
 * connection on the same path.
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

/** The Pod's `pod_terminal_slash_commands` rows, read through a raw connection. */
function storedRows(path: string, podId: PodId): { pod_id: string; names: string }[] {
  return rawDb(path)
    .prepare<unknown[], { pod_id: string; names: string }>(
      'SELECT pod_id, names FROM pod_terminal_slash_commands WHERE pod_id = ?',
    )
    .all(podId);
}

describe('setTerminalSlashCommands then getTerminalSlashCommands', () => {
  it('reads back a written set in the order it was written', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());

    store.setTerminalSlashCommands(pod.id, ['b', 'a']);

    expect(store.getTerminalSlashCommands(pod.id)).toEqual(['b', 'a']);
  });

  it('replaces the stored set: a second write leaves only the second set', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());

    store.setTerminalSlashCommands(pod.id, ['a', 'b']);
    store.setTerminalSlashCommands(pod.id, ['c']);

    expect(store.getTerminalSlashCommands(pod.id)).toEqual(['c']);
  });

  it('stores an empty set over a stored one: the read returns [] and the row holds names []', () => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput());
    store.setTerminalSlashCommands(pod.id, ['a']);

    store.setTerminalSlashCommands(pod.id, []);

    expect(store.getTerminalSlashCommands(pod.id)).toEqual([]);
    expect(storedRows(path, pod.id)).toEqual([{ pod_id: pod.id, names: '[]' }]);
  });

  it('keeps each Pod to its own set: writing Pod A again leaves Pod B reading its own', () => {
    const { store } = openStore();
    const a = store.createPod(podInput({ tabOrder: 0 }));
    const b = store.createPod(podInput({ tabOrder: 1 }));

    store.setTerminalSlashCommands(a.id, ['x']);
    store.setTerminalSlashCommands(b.id, ['y']);
    expect(store.getTerminalSlashCommands(a.id)).toEqual(['x']);
    expect(store.getTerminalSlashCommands(b.id)).toEqual(['y']);

    store.setTerminalSlashCommands(a.id, ['z']);
    expect(store.getTerminalSlashCommands(a.id)).toEqual(['z']);
    expect(store.getTerminalSlashCommands(b.id)).toEqual(['y']);
  });
});

describe('getTerminalSlashCommands with nothing stored', () => {
  it('returns [] for an existing Pod that was never written', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());

    expect(store.getTerminalSlashCommands(pod.id)).toEqual([]);
  });

  it('returns [] for an id no Pod row has', () => {
    const { store } = openStore();

    expect(store.getTerminalSlashCommands('pod-that-does-not-exist')).toEqual([]);
  });
});

describe('setTerminalSlashCommands on a missing Pod', () => {
  it('throws EventStoreError NOT_FOUND and writes no pod_terminal_slash_commands row for the id', () => {
    const { store, path } = openStore();
    const missing = 'pod-that-does-not-exist';

    const err = catchStoreError(() => store.setTerminalSlashCommands(missing, ['x']));

    expect(err.code).toBe('NOT_FOUND');
    expect(storedRows(path, missing)).toEqual([]);
  });
});

describe('setTerminalSlashCommands leaves the Pod row alone', () => {
  it('leaves the Pod getPod returns, lastActiveAt included, deep-equal to the one before the write', () => {
    const { store } = openStore();
    const pod = store.createPod(podInput());
    store.updatePod(pod.id, { lastActiveAt: '2020-01-01T00:00:00.000Z' });
    const before = store.getPod(pod.id);
    expect(before?.lastActiveAt).toBe('2020-01-01T00:00:00.000Z');

    store.setTerminalSlashCommands(pod.id, ['x']);

    expect(store.getPod(pod.id)).toEqual(before);
  });
});

describe('deletePod and the stored set', () => {
  it("removes the deleted Pod A's row by cascade and keeps Pod B's row and its read unchanged", () => {
    const { store, path } = openStore();
    const a = store.createPod(podInput({ tabOrder: 0 }));
    const b = store.createPod(podInput({ tabOrder: 1 }));
    store.setTerminalSlashCommands(a.id, ['x']);
    store.setTerminalSlashCommands(b.id, ['y']);
    expect(storedRows(path, a.id)).toHaveLength(1);

    store.deletePod(a.id);

    expect(storedRows(path, a.id)).toEqual([]);
    expect(storedRows(path, b.id)).toEqual([{ pod_id: b.id, names: '["y"]' }]);
    expect(store.getTerminalSlashCommands(b.id)).toEqual(['y']);
  });
});

describe('getTerminalSlashCommands on a corrupt stored names', () => {
  it.each([
    ['the text not json', 'not json'],
    ['a JSON object, {"a":1}', '{"a":1}'],
    ['a JSON array with a non-string member, ["a",1]', '["a",1]'],
  ])('throws EventStoreError IO when names holds %s', (_label, stored) => {
    const { store, path } = openStore();
    const pod = store.createPod(podInput());
    rawDb(path)
      .prepare('INSERT INTO pod_terminal_slash_commands (pod_id, names) VALUES (?, ?)')
      .run(pod.id, stored);

    const err = catchStoreError(() => store.getTerminalSlashCommands(pod.id));

    expect(err.code).toBe('IO');
  });
});
