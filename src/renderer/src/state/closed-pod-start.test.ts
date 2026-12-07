/**
 * A closed Pod is started only by `openPod`; `sendComposer` refuses it, and no
 * status makes `sendComposer` issue `pods.open` or `pods.reconnect`.
 *
 * The rules (`WorkspaceActions.sendComposer` and `WorkspaceActions.openPod` in
 * `contracts/renderer-state.ts`):
 *   - `sendComposer` checks the bridge, then empty text (`INVALID_ARGUMENT`),
 *     then a Pod listed as `'closed'` (`NOT_RUNNING`, no IPC of any kind, the
 *     draft kept, `sending` never set), then an in-flight send, then sends.
 *   - `openPod` issues one `pods.open`. A failure resolves the bridge's own
 *     `IpcError` and applies nothing; a success is applied to the Pod list
 *     unless `deletePod` removed the Pod while the open was in flight.
 *   - Making a Pod active opens nothing: the startup auto-select, the
 *     post-Create activation and `setActivePod` issue no `pods.open`.
 *
 * WHAT BECAME OF EACH CASE OF THE FILE THIS ONE REPLACES
 * (`composer-send-open.test.ts`, which asserted that `sendComposer` on a closed
 * Pod issued `pods.open` before `pods.send`):
 *   - "issues pods.open, then pods.send, in that order, and clears the text on
 *     success" -> REPLACED by the closed refusal: no IPC, the `NOT_RUNNING`
 *     error resolved and recorded as one object, the draft kept
 *     (`sendComposer on a closed Pod` below).
 *   - "a failed open issues no send, keeps the text, and resolves the open
 *     IpcError" -> MOVED to `openPod`: a failed open resolves the bridge's own
 *     `IpcError`, leaves the status `'closed'` and issues no `pods.reconnect`
 *     (`openPod` below).
 *   - "is sending while the open it issued is pending, and not after" ->
 *     REPLACED by the closed refusal: `sending` is false while and after the
 *     call, because no open is ever issued from it.
 *   - "<status>: no pods.open and no pods.reconnect", for `'idle'`,
 *     `'running'`, `'waiting'` and `'beached'` -> CARRIED unchanged.
 *   - "issues no pods.open and no pods.send once deletePod has succeeded" ->
 *     CARRIED unchanged.
 *   - "a delete that lands while pods.open is pending issues no pods.send once
 *     the open succeeds" -> MOVED to `openPod`: an open that resolves after the
 *     delete does not bring the deleted Pod's row back.
 *
 * Node environment: `./stub-api` is imported directly, not through the
 * `test-utils` barrel, because the barrel pulls in React Testing Library.
 */

import { describe, expect, it } from 'vitest';

import type { Pod, PodStatus } from '@shared/contracts/events';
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
const CLOSED_POD_SEND_ERROR = {
  code: 'NOT_RUNNING',
  message: 'Start or resume this Pod before sending a message.',
} as const;

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** A promise whose settlement the test controls. */
interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let settle: ((value: T) => void) | null = null;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return {
    promise,
    resolve: (value: T) => {
      if (settle === null) throw new Error('deferred: the promise executor did not run');
      settle(value);
    },
  };
}

function newStore(api: StubOrcastrateApi): WorkspaceStateStore {
  return new WorkspaceStateStore(api, { now: () => '2026-01-01T00:00:00.000Z' });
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
  const store = newStore(api);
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
  it('issues no IPC and resolves the NOT_RUNNING refusal', async () => {
    const { api, store } = await storeWithPod('closed');
    store.actions.setComposerText(POD, TEXT);

    const result = await store.actions.sendComposer(POD);

    expect(api.calls.podSend).toHaveLength(0);
    expect(api.calls.podOpen).toHaveLength(0);
    expect(api.calls.podReconnect).toHaveLength(0);
    expect(result).toEqual({ ok: false, error: CLOSED_POD_SEND_ERROR });
  });

  it('records the very error object it resolves in the composer', async () => {
    const { store } = await storeWithPod('closed');
    store.actions.setComposerText(POD, TEXT);

    const result = await store.actions.sendComposer(POD);

    if (result.ok) throw new Error('expected the closed Pod to be refused');
    expect(result.error).toEqual(CLOSED_POD_SEND_ERROR);
    expect(runtimeOf(store).composerError).toBe(result.error);
  });

  it('keeps the draft and is never sending, while or after the call', async () => {
    const { store } = await storeWithPod('closed');
    store.actions.setComposerText(POD, TEXT);

    // Every state the store commits during the call, so a `sending` flag set
    // and cleared again inside it is seen too.
    const sendingSeen: boolean[] = [];
    const unsubscribe = store.subscribe(() => {
      const runtime = store.getState().runtimes[POD];
      if (runtime !== undefined) sendingSeen.push(runtime.composerSending);
    });

    const pending = store.actions.sendComposer(POD);
    expect(runtimeOf(store).composerSending).toBe(false);
    expect(runtimeOf(store).composerText).toBe(TEXT);
    await pending;
    unsubscribe();

    // The refusal is recorded, so at least one state was committed and the
    // listener is not vacuous.
    expect(sendingSeen.length).toBeGreaterThan(0);
    expect(sendingSeen.every((sending) => !sending)).toBe(true);
    expect(runtimeOf(store).composerSending).toBe(false);
    expect(runtimeOf(store).composerText).toBe(TEXT);
  });

  it('answers whitespace-only text with the empty-text error, not the closed refusal', async () => {
    const { api, store } = await storeWithPod('closed');
    store.actions.setComposerText(POD, '   \n\t ');

    const result = await store.actions.sendComposer(POD);

    expect(result).toEqual({
      ok: false,
      error: { code: 'INVALID_ARGUMENT', message: 'Type a message before sending.' },
    });
    expect(api.calls.podSend).toHaveLength(0);
    expect(api.calls.podOpen).toHaveLength(0);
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
});

describe('openPod', () => {
  it('applies the resolved Pod to the list once a held open resolves (positive control)', async () => {
    const answer = deferred<IpcResult<Pod>>();
    const { store } = await storeWithPod('closed', {
      open: (): Promise<IpcResult<Pod>> => answer.promise,
    });

    const pending = store.actions.openPod(POD);
    await flush();
    // Held: nothing applied yet.
    expect(statusOf(store)).toBe('closed');

    answer.resolve({ ok: true, value: makeStubPod({ id: POD, status: 'idle' }) });
    await expect(pending).resolves.toMatchObject({ ok: true });

    expect(statusOf(store)).toBe('idle');
  });

  it('keeps a Pod deleted while its open was pending deleted once the open resolves', async () => {
    const answer = deferred<IpcResult<Pod>>();
    const { store } = await storeWithPod('closed', {
      open: (): Promise<IpcResult<Pod>> => answer.promise,
    });

    const pending = store.actions.openPod(POD);
    await flush();

    const deleted = await store.actions.deletePod({ podId: POD, deleteSession: false });
    expect(deleted.ok).toBe(true);

    const opened = makeStubPod({ id: POD, status: 'idle' });
    answer.resolve({ ok: true, value: opened });
    // Resolves rather than rejects, with the open's result unchanged.
    await expect(pending).resolves.toEqual({ ok: true, value: opened });

    // The resolved Pod is not applied: the delete stays a delete.
    expect(store.getState().pods.some((pod) => pod.id === POD)).toBe(false);
    expect(store.getState().runtimes[POD]).toBeUndefined();
  });

  it('a failed open resolves the bridge IpcError itself, leaves the Pod closed, and reconnects nothing', async () => {
    const { api, store } = await storeWithPod('closed');
    const error = ipcError('CWD_MISSING', 'the working directory is gone');
    api.failInvoke('podOpen', error);

    const result = await store.actions.openPod(POD);

    expect(api.calls.podOpen).toEqual([[POD]]);
    if (result.ok) throw new Error('expected the open to fail');
    // The SAME object the bridge answered, not a copy.
    expect(result.error).toBe(error);
    expect(statusOf(store)).toBe('closed');
    expect(api.calls.podReconnect).toHaveLength(0);
  });
});

describe('activating a Pod opens nothing', () => {
  it('records one pods.open for a direct openPod call (positive control for the instrument)', async () => {
    const { api, store } = await storeWithPod('closed');

    await store.actions.openPod(POD);

    expect(api.calls.podOpen).toEqual([[POD]]);
  });

  it('the startup auto-select of a closed Pod listed first issues no pods.open', async () => {
    const api = stubOrcastrateApi({
      pods: {
        list: async (): Promise<IpcResult<Pod[]>> => ({
          ok: true,
          value: [
            makeStubPod({ id: POD, tabOrder: 0, status: 'closed' }),
            makeStubPod({ id: 'pod-live', tabOrder: 1, status: 'running' }),
          ],
        }),
      },
    });
    const store = newStore(api);

    const listed = await store.actions.refreshPods();
    await flush();

    expect(listed.ok).toBe(true);
    expect(store.getState().activePodId).toBe(POD);
    expect(api.calls.podOpen).toHaveLength(0);
  });

  it('createPod and the activation it makes issue no pods.open', async () => {
    const api = stubOrcastrateApi();
    const store = newStore(api);

    const created = await store.actions.createPod({
      title: 'Fresh',
      cwd: '/stub/workspace',
      permissionMode: 'default',
    });
    await flush();

    if (!created.ok) throw new Error('expected the stub pods.create to answer');
    expect(api.calls.podCreate).toHaveLength(1);
    expect(store.getState().activePodId).toBe(created.value.id);
    expect(api.calls.podOpen).toHaveLength(0);
  });

  it('setActivePod on a listed closed Pod issues no pods.open', async () => {
    const api = stubOrcastrateApi({
      pods: {
        list: async (): Promise<IpcResult<Pod[]>> => ({
          ok: true,
          value: [
            makeStubPod({ id: 'pod-live', tabOrder: 0, status: 'running' }),
            makeStubPod({ id: POD, tabOrder: 1, status: 'closed' }),
          ],
        }),
      },
    });
    const store = newStore(api);
    await store.actions.refreshPods();
    await flush();
    // The running Pod was auto-selected, so the switch below is a real one.
    expect(store.getState().activePodId).toBe('pod-live');

    store.actions.setActivePod(POD);
    await flush();

    expect(store.getState().activePodId).toBe(POD);
    expect(statusOf(store)).toBe('closed');
    expect(api.calls.podOpen).toHaveLength(0);
  });
});
