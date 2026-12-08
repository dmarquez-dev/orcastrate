// @vitest-environment jsdom
/**
 * `usePodStart`, `usePodStop` and `usePodReconnect`: the notification each
 * raises, under which key, and what each resolves.
 *
 * WHY `useNotify` IS MOCKED, AND NOTHING ELSE. The notification KEY is not in
 * the DOM — the viewport renders a kind and a message, never the key a later
 * `notify` replaces in place — so the only place a test can read it is the
 * `notify` call itself. The mock records those calls. Everything else is real:
 * the `WorkspaceProvider` and its actions over `stubOrcastrateApi`.
 *
 * THE WORDINGS ARE LOCAL LITERALS, so a wording change in the product fails
 * here rather than being agreed with.
 */
import { act, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Pod, PodId } from '@shared/contracts/events';
import type { IpcResult } from '@shared/contracts/ipc';
import type { PodStartVerb } from '../contracts/renderer-state';
import type { NotificationRequest, Notifier } from '../notifications';

const notifier = vi.hoisted(() => ({
  notify: vi.fn<(request: NotificationRequest) => void>(),
  dismiss: vi.fn<(key: string) => void>(),
}));

vi.mock('../notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notifications')>();
  return { ...actual, useNotify: (): Notifier => notifier };
});

import { WorkspaceProvider, usePods } from '../state';
import {
  ipcError,
  makeStubPod,
  registerWorkspaceProvider,
  renderWithWorkspace,
  stubOrcastrateApi,
  type StubApiOverrides,
  type StubOrcastrateApi,
} from '../test-utils';
import { usePodReconnect, usePodStart, usePodStop } from './pod-lifecycle-actions';

const LISTED_ID = 'pod-listed';
const LISTED_TITLE = 'Alpha';
const UNLISTED_ID = 'pod-not-in-the-list';
const BEACHED_ID = 'pod-beached';
const RECONNECTED_TITLE = 'Bravo';
// Differs from `LISTED_TITLE`, so a notice naming the listed title instead of
// the resolved Pod's fails.
const OPENED_TITLE = 'Charlie';

beforeAll(() => {
  registerWorkspaceProvider(WorkspaceProvider);
});

beforeEach(() => {
  notifier.notify.mockClear();
  notifier.dismiss.mockClear();
});

interface Hooks {
  start: (podId: PodId, verb: PodStartVerb) => Promise<boolean>;
  stop: (podId: PodId) => Promise<boolean>;
  reconnect: (podId: PodId) => Promise<boolean>;
  listedIds: PodId[];
}

/**
 * Mounts both hooks below the real provider over a stub listing `Alpha` and a
 * beached Pod, and waits until the list has loaded, so `Alpha` is listed and
 * `UNLISTED_ID` is absent from a list that is not empty.
 */
async function mountHooks(
  overrides: StubApiOverrides['pods'] = {},
): Promise<{ api: StubOrcastrateApi; hooks: () => Hooks }> {
  let latest: Hooks | null = null;
  function Harness(): null {
    latest = {
      start: usePodStart(),
      stop: usePodStop(),
      reconnect: usePodReconnect(),
      listedIds: usePods().value.map((tab) => tab.pod.id),
    };
    return null;
  }

  const api = stubOrcastrateApi({
    pods: {
      list: async () => ({
        ok: true,
        value: [
          makeStubPod({ id: LISTED_ID, title: LISTED_TITLE, status: 'idle' }),
          makeStubPod({ id: BEACHED_ID, title: RECONNECTED_TITLE, status: 'beached' }),
        ],
      }),
      ...overrides,
    },
  });
  renderWithWorkspace(<Harness />, { api });

  const hooks = (): Hooks => {
    if (latest === null) throw new Error('the hook harness never rendered');
    return latest;
  };
  await waitFor(() => {
    // Membership, not order: the list's order is the state layer's business.
    expect([...hooks().listedIds].sort()).toEqual([BEACHED_ID, LISTED_ID].sort());
  });
  return { api, hooks };
}

async function run(call: () => Promise<boolean>): Promise<boolean> {
  let resolved: boolean | undefined;
  await act(async () => {
    resolved = await call();
  });
  if (resolved === undefined) throw new Error('the hook function never resolved');
  return resolved;
}

describe('usePodStop', () => {
  it('stops a listed Pod, raises "Pod stopped: Alpha" keyed pod-close, and resolves true', async () => {
    const { api, hooks } = await mountHooks();

    const ok = await run(() => hooks().stop(LISTED_ID));

    expect(ok).toBe(true);
    expect(api.calls.podClose).toEqual([[LISTED_ID]]);
    expect(notifier.notify.mock.calls).toEqual([
      [{ kind: 'info', message: `Pod stopped: ${LISTED_TITLE}`, key: 'pod-close' }],
    ]);
    // The standing outcome is dismissed as the stop STARTS, before it settles.
    expect(notifier.dismiss.mock.calls).toEqual([['pod-close']]);
    expect(notifier.dismiss.mock.invocationCallOrder[0]).toBeLessThan(
      notifier.notify.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('stops an unlisted Pod and raises the untitled "Pod stopped" keyed pod-close', async () => {
    const { api, hooks } = await mountHooks();

    const ok = await run(() => hooks().stop(UNLISTED_ID));

    expect(ok).toBe(true);
    // The stop still reaches main for a Pod the renderer does not list.
    expect(api.calls.podClose).toEqual([[UNLISTED_ID]]);
    expect(notifier.notify.mock.calls).toEqual([
      [{ kind: 'info', message: 'Pod stopped', key: 'pod-close' }],
    ]);
  });

  it("raises main's message verbatim as an error keyed pod-close, and resolves false, when the stop fails", async () => {
    const { api, hooks } = await mountHooks();
    const message = 'pods.close refused the Pod in pod-lifecycle-actions.test';
    api.failInvoke('podClose', ipcError('INTERNAL', message));

    const ok = await run(() => hooks().stop(LISTED_ID));

    expect(ok).toBe(false);
    expect(notifier.notify.mock.calls).toEqual([[{ kind: 'error', message, key: 'pod-close' }]]);
  });
});

describe('usePodReconnect', () => {
  it('calls pods.reconnect and never pods.open, and raises "Pod reconnected: <title>" keyed pod-open', async () => {
    const reconnect = vi.fn(
      async (podId: PodId): Promise<IpcResult<Pod>> => ({
        ok: true,
        value: makeStubPod({ id: podId, title: RECONNECTED_TITLE, status: 'running' }),
      }),
    );
    const { api, hooks } = await mountHooks({ reconnect });

    const ok = await run(() => hooks().reconnect(BEACHED_ID));

    expect(ok).toBe(true);
    expect(reconnect.mock.calls).toEqual([[BEACHED_ID]]);
    expect(api.calls.podOpen).toEqual([]);
    expect(notifier.notify.mock.calls).toEqual([
      [{ kind: 'info', message: `Pod reconnected: ${RECONNECTED_TITLE}`, key: 'pod-open' }],
    ]);
    expect(notifier.dismiss.mock.calls).toEqual([['pod-open']]);
  });

  it("raises main's message verbatim as an error keyed pod-open, and resolves false, when the reconnect fails", async () => {
    const { api, hooks } = await mountHooks();
    const message = 'pods.reconnect refused the Pod in pod-lifecycle-actions.test';
    api.failInvoke('podReconnect', ipcError('INTERNAL', message));

    const ok = await run(() => hooks().reconnect(BEACHED_ID));

    expect(ok).toBe(false);
    expect(api.calls.podReconnect).toEqual([[BEACHED_ID]]);
    expect(api.calls.podOpen).toEqual([]);
    expect(notifier.notify.mock.calls).toEqual([[{ kind: 'error', message, key: 'pod-open' }]]);
  });
});

/**
 * The hook does not read the Pod's status — which control offers Start is the
 * composer's business — so these start the listed idle Pod `Alpha`.
 */
describe('usePodStart', () => {
  it('calls pods.open exactly once and pods.reconnect never', async () => {
    const { api, hooks } = await mountHooks();

    const ok = await run(() => hooks().start(LISTED_ID, 'start'));

    expect(ok).toBe(true);
    expect(api.calls.podOpen).toEqual([[LISTED_ID]]);
    expect(api.calls.podReconnect).toEqual([]);
  });

  it.each<{ verb: PodStartVerb; message: string }>([
    { verb: 'start', message: `Pod started: ${OPENED_TITLE}` },
    { verb: 'resume', message: `Pod resumed: ${OPENED_TITLE}` },
  ])(
    'raises $message keyed pod-open for verb $verb, titled from the resolved Pod, and resolves true',
    async ({ verb, message }) => {
      const open = vi.fn(
        async (podId: PodId): Promise<IpcResult<Pod>> => ({
          ok: true,
          value: makeStubPod({ id: podId, title: OPENED_TITLE, status: 'idle' }),
        }),
      );
      const { hooks } = await mountHooks({ open });

      const ok = await run(() => hooks().start(LISTED_ID, verb));

      expect(ok).toBe(true);
      expect(open.mock.calls).toEqual([[LISTED_ID]]);
      expect(notifier.notify.mock.calls).toEqual([[{ kind: 'info', message, key: 'pod-open' }]]);
    },
  );

  it.each<PodStartVerb>(['start', 'resume'])(
    "raises main's message verbatim as an error keyed pod-open, no info, and resolves false, when the open fails (verb %s)",
    async (verb) => {
      const { api, hooks } = await mountHooks();
      const message = 'pods.open refused the Pod in pod-lifecycle-actions.test';
      api.failInvoke('podOpen', ipcError('INTERNAL', message));

      const ok = await run(() => hooks().start(LISTED_ID, verb));

      expect(ok).toBe(false);
      expect(api.calls.podOpen).toEqual([[LISTED_ID]]);
      expect(api.calls.podReconnect).toEqual([]);
      // The whole call list, so an info notice raised beside the error fails too.
      expect(notifier.notify.mock.calls).toEqual([[{ kind: 'error', message, key: 'pod-open' }]]);
    },
  );

  it('dismisses pod-open before pods.open is issued', async () => {
    const { api, hooks } = await mountHooks();
    // One log for the dismiss, the invoke and the notice, so their order is
    // read from a single sequence. The invoke is wrapped after construction so
    // the stub's own recording and default reply stay in place.
    const log: string[] = [];
    notifier.dismiss.mockImplementationOnce((key) => {
      log.push(`dismiss ${key}`);
    });
    notifier.notify.mockImplementationOnce((request) => {
      log.push(`notify ${request.key ?? '(no key)'}`);
    });
    const issueOpen = api.pods.open;
    api.pods.open = async (podId) => {
      log.push(`pods.open ${podId}`);
      return issueOpen(podId);
    };

    const ok = await run(() => hooks().start(LISTED_ID, 'resume'));

    expect(ok).toBe(true);
    expect(log).toEqual(['dismiss pod-open', `pods.open ${LISTED_ID}`, 'notify pod-open']);
    expect(api.calls.podOpen).toEqual([[LISTED_ID]]);
  });
});
