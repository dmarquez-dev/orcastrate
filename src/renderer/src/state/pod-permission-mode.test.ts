/**
 * The CLI-reported permission mode, applied by the workspace store: a
 * `podPermissionMode` push writes the mode onto the named Pod's row and
 * nothing else, and commits nothing for a Pod the list does not hold, for a
 * Pod `deletePod` removed, or for the mode the row already holds.
 *
 * Node environment (the repo default): `./stub-api` is imported DIRECTLY, not
 * through the `test-utils` barrel, because the barrel pulls in React Testing
 * Library and its `afterEach(cleanup)`.
 */

import { describe, expect, it, vi } from 'vitest';

import type { Pod, PodId } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';

import { makeStubPod, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils/stub-api';

import { WorkspaceStateStore } from './store';

const POD_A = makeStubPod({ id: 'a', title: 'Pod A', tabOrder: 0, permissionMode: 'default' });
const POD_B = makeStubPod({ id: 'b', title: 'Pod B', tabOrder: 1, permissionMode: 'default' });

function makeStore(api: StubOrcastrateApi): WorkspaceStateStore {
  return new WorkspaceStateStore(api, { now: () => '2026-01-01T00:00:00.000Z' });
}

/** A stub whose `pods.list` answers Pods `a` and `b`, both in `'default'`. */
function listedApi(): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [POD_A, POD_B] }) },
  });
}

/**
 * Waits on the startup reads `start()` issues for a list of `a` and `b`: the
 * Pod list, the routing mode, one slash-command pull per Pod, and the
 * activation reads of `a`, which the first list makes the active Pod. Once
 * they have all answered, no read is left in flight to change `api.calls` or
 * the state under a test's assertions.
 */
async function startupSettled(store: WorkspaceStateStore, api: StubOrcastrateApi): Promise<void> {
  await vi.waitFor(() => {
    const state = store.getState();
    expect(state.podsPhase).toBe('ready');
    expect(state.routingMode).not.toBeNull();
    expect(api.calls.podCommands).toHaveLength(2);
    const runtime = state.runtimes['a'];
    expect(runtime?.lanesPhase).toBe('ready');
    expect(runtime?.backfill.phase).toBe('ready');
  });
}

function podOf(store: WorkspaceStateStore, podId: PodId): Pod {
  const pod = store.getState().pods.find((candidate) => candidate.id === podId);
  if (pod === undefined) throw new Error(`expected Pod ${podId} in state.pods`);
  return pod;
}

function callLengths(api: StubOrcastrateApi): Record<string, number> {
  return Object.fromEntries(Object.entries(api.calls).map(([key, calls]) => [key, calls.length]));
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

/** A promise whose settlement the test controls. */
function deferred<T>(): Deferred<T> {
  const box: { resolve: ((value: T) => void) | null } = { resolve: null };
  const promise = new Promise<T>((settle) => {
    box.resolve = settle;
  });
  const { resolve } = box;
  if (resolve === null) throw new Error('the Promise executor did not hand over its resolve');
  return { promise, resolve };
}

describe('a podPermissionMode push for a listed Pod', () => {
  it("writes 'plan' onto Pod a's row only, leaving Pod b's row, the runtimes and every IPC call count unchanged", async () => {
    const api = listedApi();
    const store = makeStore(api);
    store.start();
    await startupSettled(store, api);
    const before = store.getState();
    const beforeA = podOf(store, 'a');
    const beforeB = podOf(store, 'b');
    const callsBefore = callLengths(api);

    api.emit.podPermissionMode({ podId: 'a', permissionMode: 'plan' });

    const after = store.getState();
    const { permissionMode: modeAfter, ...restAfter } = podOf(store, 'a');
    const { permissionMode: modeBefore, ...restBefore } = beforeA;
    expect(modeBefore).toBe('default');
    expect(modeAfter).toBe('plan');
    expect(restAfter).toEqual(restBefore);
    expect(podOf(store, 'b')).toBe(beforeB);
    expect(after.runtimes).toBe(before.runtimes);
    expect(callLengths(api)).toEqual(callsBefore);
    store.stop();
  });
});

describe('a podPermissionMode push that changes nothing', () => {
  it('leaves the state the same object and calls no listener for a Pod id the list does not hold', async () => {
    const api = listedApi();
    const store = makeStore(api);
    store.start();
    await startupSettled(store, api);
    const before = store.getState();
    const listener = vi.fn();
    store.subscribe(listener);

    api.emit.podPermissionMode({ podId: 'not-listed', permissionMode: 'bypassPermissions' });

    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    store.stop();
  });

  it('leaves the state the same object and calls no listener when the push carries the mode the row holds', async () => {
    const api = listedApi();
    const store = makeStore(api);
    store.start();
    await startupSettled(store, api);
    expect(podOf(store, 'a').permissionMode).toBe('default');
    const before = store.getState();
    const listener = vi.fn();
    store.subscribe(listener);

    api.emit.podPermissionMode({ podId: 'a', permissionMode: 'default' });

    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    store.stop();
  });

  it('leaves the state the same object for a deleted Pod, before and after a held pods.list answer puts it back in the list', async () => {
    const held = deferred<IpcResult<Pod[]>>();
    let listCalls = 0;
    const api = stubOrcastrateApi({
      pods: {
        list: () => {
          listCalls += 1;
          return listCalls === 1 ? Promise.resolve({ ok: true, value: [POD_A, POD_B] }) : held.promise;
        },
      },
    });
    const store = makeStore(api);
    store.start();
    await startupSettled(store, api);

    // Requested before the delete; its answer is held until after it.
    const refreshing = store.actions.refreshPods();
    expect(listCalls).toBe(2);
    const deleted = await store.actions.deletePod({ podId: 'a', deleteSession: false });
    expect(deleted.ok).toBe(true);

    const beforeRelease = store.getState();
    api.emit.podPermissionMode({ podId: 'a', permissionMode: 'bypassPermissions' });
    expect(store.getState()).toBe(beforeRelease);

    held.resolve({ ok: true, value: [POD_A, POD_B] });
    await refreshing;
    // Precondition: the late answer brought the deleted Pod back into the list,
    // so only the deleted-Pod rule stands between the push and its row.
    expect(store.getState().pods.map((pod) => pod.id)).toContain('a');

    const afterRelease = store.getState();
    api.emit.podPermissionMode({ podId: 'a', permissionMode: 'bypassPermissions' });
    // Soft, so the final check below is still reached when this identity check fails.
    expect.soft(store.getState()).toBe(afterRelease);
    expect(podOf(store, 'a').permissionMode).toBe('default');
    store.stop();
  });
});

describe('the podPermissionMode subscription', () => {
  it('holds one listener after start() is called twice, none after stop(), and a push after stop() changes nothing', async () => {
    const api = listedApi();
    const store = makeStore(api);
    store.start();
    store.start();
    expect(api.listenerCount('podPermissionMode')).toBe(1);
    await startupSettled(store, api);

    store.stop();
    expect(api.listenerCount('podPermissionMode')).toBe(0);
    const before = store.getState();
    api.emit.podPermissionMode({ podId: 'a', permissionMode: 'plan' });
    expect(store.getState()).toBe(before);
  });
});
