/**
 * `sendComposer` on a CLOSED Pod opens it first, and on no other Pod.
 *
 * The rule (`WorkspaceActions.sendComposer` in `contracts/renderer-state.ts`):
 * for a Pod whose status in the Pod list is `'closed'` when the call starts,
 * `sending` becomes true, `pods.open` is issued and its Pod applied, and only
 * on its success is `pods.send` issued. An open failure issues no send, keeps
 * the text, and resolves the open's `IpcError`. Any other status issues no
 * `pods.open` and no `pods.reconnect`, and a deleted Pod issues nothing.
 *
 * Node environment: `./stub-api` is imported directly, not through the
 * `test-utils` barrel, because the barrel pulls in React Testing Library.
 */

import { describe, expect, it } from 'vitest';

import type { Pod, PodId, PodStatus } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';

import {
  ipcError,
  makeStubPod,
  stubOrcastrateApi,
  type StubApiOverrides,
  type StubOrcastrateApi,
} from '../test-utils/stub-api';

import { WorkspaceStateStore, type PodRuntimeState } from './store';

const POD = 'pod-1';
const TEXT = 'hello there';

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A promise whose settlement the test controls. */
interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/**
 * A store whose Pod list holds one Pod at `status`, read through the store's
 * own `refreshPods` so the status lands where `sendComposer` reads it.
 */
async function storeWithPod(
  status: PodStatus,
  pods: Omit<NonNullable<StubApiOverrides['pods']>, 'list'> = {},
): Promise<{ api: StubOrcastrateApi; store: WorkspaceStateStore }> {
  const api = stubOrcastrateApi({
    pods: {
      list: async (): Promise<IpcResult<Pod[]>> => ({
        ok: true,
        value: [makeStubPod({ id: POD, status })],
      }),
      ...pods,
    },
  });
  const store = new WorkspaceStateStore(api, { now: () => '2026-01-01T00:00:00.000Z' });
  const listed = await store.actions.refreshPods();
  if (!listed.ok) throw new Error('expected the stub pods.list to answer');
  await flush();
  return { api, store };
}

function runtimeOf(store: WorkspaceStateStore): PodRuntimeState {
  const runtime = store.getState().runtimes[POD];
  if (runtime === undefined) throw new Error(`expected a runtime for ${POD}`);
  return runtime;
}

function statusOf(store: WorkspaceStateStore): PodStatus | undefined {
  return store.getState().pods.find((pod) => pod.id === POD)?.status;
}

describe('sendComposer on a closed Pod', () => {
  it('issues pods.open, then pods.send, in that order, and clears the text on success', async () => {
    const log: string[] = [];
    const { store } = await storeWithPod('closed', {
      open: async (podId: PodId): Promise<IpcResult<Pod>> => {
        log.push(`open:${podId}`);
        return { ok: true, value: makeStubPod({ id: podId, status: 'idle' }) };
      },
      send: async (podId: PodId, text: string): Promise<IpcResult<void>> => {
        log.push(`send:${podId}:${text}`);
        return { ok: true, value: undefined };
      },
    });
    store.actions.setComposerText(POD, TEXT);

    const result = await store.actions.sendComposer(POD);

    expect(log).toEqual([`open:${POD}`, `send:${POD}:${TEXT}`]);
    expect(result).toEqual({ ok: true, value: undefined });
    expect(runtimeOf(store).composerText).toBe('');
    expect(runtimeOf(store).composerSending).toBe(false);
    expect(runtimeOf(store).composerError).toBeNull();
    // The open's resolved Pod is applied to the list.
    expect(statusOf(store)).toBe('idle');
  });

  it('a failed open issues no send, keeps the text, and resolves the open IpcError', async () => {
    const { api, store } = await storeWithPod('closed');
    const error = ipcError('CWD_MISSING', 'the working directory is gone');
    api.failInvoke('podOpen', error);
    store.actions.setComposerText(POD, TEXT);

    const result = await store.actions.sendComposer(POD);

    expect(api.calls.podOpen).toEqual([[POD]]);
    expect(api.calls.podSend).toHaveLength(0);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    // The SAME object the bridge answered, not a copy.
    expect(result.error).toBe(error);
    expect(runtimeOf(store).composerError).toBe(error);
    expect(runtimeOf(store).composerText).toBe(TEXT);
    expect(runtimeOf(store).composerSending).toBe(false);
    expect(statusOf(store)).toBe('closed');
  });

  it('is sending while the open it issued is pending, and not after', async () => {
    const answer = deferred<IpcResult<Pod>>();
    const { api, store } = await storeWithPod('closed', {
      open: (): Promise<IpcResult<Pod>> => answer.promise,
    });
    store.actions.setComposerText(POD, TEXT);

    const pending = store.actions.sendComposer(POD);
    await flush();

    expect(runtimeOf(store).composerSending).toBe(true);
    // Still waiting on the open, so nothing has been sent.
    expect(api.calls.podSend).toHaveLength(0);

    answer.resolve({ ok: true, value: makeStubPod({ id: POD, status: 'idle' }) });
    const result = await pending;

    expect(result.ok).toBe(true);
    expect(runtimeOf(store).composerSending).toBe(false);
    expect(api.calls.podSend).toEqual([[POD, TEXT]]);
  });
});

describe('sendComposer on any other Pod opens nothing and reconnects nothing', () => {
  /**
   * Every `PodStatus` but `'closed'`. `'closed'` is the subject of the block
   * above; these four are the whole remainder of the union (`events.ts`).
   */
  const OTHER_STATUSES = ['idle', 'running', 'waiting', 'beached'] as const satisfies readonly PodStatus[];

  it.each(OTHER_STATUSES)('%s: no pods.open and no pods.reconnect', async (status) => {
    const { api, store } = await storeWithPod(status);
    store.actions.setComposerText(POD, TEXT);

    await store.actions.sendComposer(POD);

    expect(api.calls.podOpen).toHaveLength(0);
    expect(api.calls.podReconnect).toHaveLength(0);
    // Not vacuous: the send itself still went out, exactly as before.
    expect(api.calls.podSend).toEqual([[POD, TEXT]]);
  });
});

describe('sendComposer for a deleted Pod', () => {
  it('issues no pods.open and no pods.send once deletePod has succeeded', async () => {
    const { api, store } = await storeWithPod('closed');
    // Typed BEFORE the delete, so a stale draft is what the tombstone has to
    // stop; a write after the delete would be refused and prove nothing.
    store.actions.setComposerText(POD, TEXT);

    const deleted = await store.actions.deletePod({ podId: POD, deleteSession: false });
    expect(deleted.ok).toBe(true);

    await store.actions.sendComposer(POD);

    expect(api.calls.podOpen).toHaveLength(0);
    expect(api.calls.podSend).toHaveLength(0);
    // And the delete stays a delete: nothing brought the Pod back.
    expect(store.getState().pods.some((pod) => pod.id === POD)).toBe(false);
    expect(store.getState().runtimes[POD]).toBeUndefined();
  });

  it('a delete that lands while pods.open is pending issues no pods.send once the open succeeds', async () => {
    const answer = deferred<IpcResult<Pod>>();
    const { api, store } = await storeWithPod('closed', {
      open: (): Promise<IpcResult<Pod>> => answer.promise,
    });
    // Typed BEFORE the delete: the send already holds this text when the
    // tombstone lands, so only a check after the open can stop it.
    store.actions.setComposerText(POD, TEXT);

    const pending = store.actions.sendComposer(POD);
    await flush();
    // The open is pending: the send is waiting on it.
    expect(runtimeOf(store).composerSending).toBe(true);

    const deleted = await store.actions.deletePod({ podId: POD, deleteSession: false });
    expect(deleted.ok).toBe(true);

    answer.resolve({ ok: true, value: makeStubPod({ id: POD, status: 'idle' }) });
    // Resolves rather than rejects.
    await expect(pending).resolves.toBeDefined();

    expect(api.calls.podSend).toEqual([]);
    // The open's resolved Pod is not applied: the delete stays a delete.
    expect(store.getState().pods.some((pod) => pod.id === POD)).toBe(false);
  });
});
