/**
 * The permission mode the CLI reports, kept on the Pod row and pushed on
 * `push:podPermissionMode`.
 *
 * Main reads `permissionMode` from every `system`/`init` and `system`/`status`
 * message of an open Pod's session. It writes the row and then pushes exactly
 * once when the session is not disposed, the value is an allowed mode, and the
 * row exists and holds a different mode. Otherwise it writes nothing, pushes
 * nothing and logs nothing.
 *
 * Driven through `PodManager` with the scripted runner double in `./helpers`,
 * so every stream message is chosen by the test and the store is real SQLite,
 * whose CHECK on `pods.permission_mode` is what a disallowed write would hit.
 *
 * In these tests "pushes nothing" compares the whole `attemptedCounts()`
 * record before and after the delivery. For a delivery to an OPEN session the
 * one exception is `push:podEvent`, which rises by exactly 1: the ingest guard
 * stores every `system` message on the Matriarch lane and pushes it, and that
 * push is not this feature's. After a close or during a delete the ingest is
 * skipped too, so there the whole record is equal with no exception. "Writes
 * nothing" means no `updatePod` whose patch has a `permissionMode` key was
 * made by the delivery, and "logs nothing" compares the length of `logged`
 * before and after it.
 */

import { afterEach, describe, expect, it } from 'vitest';

import type { PermissionMode, PodId } from '../../../src/shared/contracts/events';
import { EVENT_CHANNELS, type PodPermissionModePush } from '../../../src/shared/contracts/ipc';
import type { PodRunnerHandlers } from '../../../src/shared/contracts/pod-runner';
import { eventsFor, makeManagerHarness, type ManagerHarness } from './helpers';

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

function init(permissionMode: unknown): Record<string, unknown> {
  return {
    type: 'system',
    subtype: 'init',
    session_id: 'cc-session-1',
    uuid: 'init-uuid',
    model: 'claude-sonnet-x',
    permissionMode,
  };
}

let statusCounter = 0;

/** A `system`/`status` carrying `permissionMode`, as the SDK's `SDKStatusMessage` does. */
function status(permissionMode: unknown): Record<string, unknown> {
  statusCounter += 1;
  return {
    type: 'system',
    subtype: 'status',
    status: null,
    permissionMode,
    uuid: `status-uuid-${statusCounter}`,
    session_id: 'cc-session-1',
  };
}

/** A compacting status, which carries no `permissionMode` at all (fixture 07's shape). */
function compacting(): Record<string, unknown> {
  statusCounter += 1;
  return {
    type: 'system',
    subtype: 'status',
    status: 'compacting',
    uuid: `status-uuid-${statusCounter}`,
    session_id: 'cc-session-1',
  };
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

const harnesses: ManagerHarness[] = [];

afterEach(async () => {
  while (harnesses.length > 0) await harnesses.pop()?.dispose();
});

/** A fresh harness for one test, disposed by `afterEach`. */
function harness(): ManagerHarness {
  const h = makeManagerHarness();
  harnesses.push(h);
  return h;
}

/** Creates a Pod in `mode` through the manager and opens it. */
async function openPodIn(h: ManagerHarness, mode: PermissionMode): Promise<PodId> {
  const podId = h.manager.createPod({
    title: 'Permission mode',
    cwd: 'C:/permission-mode-pod',
    permissionMode: mode,
  }).id;
  await h.manager.openPod(podId);
  return podId;
}

/** The handlers the Pod's newest runner was started with. */
function handlersOf(h: ManagerHarness, podId: PodId): PodRunnerHandlers {
  const handlers = h.runner(podId).handlers;
  if (handlers === null) throw new Error(`pod ${podId} has no handlers`);
  return handlers;
}

/** Every `updatePod` patch carrying `permissionMode`, from write index `from` on. */
function modeWritesSince(h: ManagerHarness, from: number): unknown[] {
  return h.spy.writes
    .slice(from)
    .filter((write) => write.method === 'updatePod')
    .map((write) => write.args[1])
    .filter((patch) => typeof patch === 'object' && patch !== null && 'permissionMode' in patch);
}

/** What one delivery changed, measured the way the file header defines it. */
interface Observed {
  attemptedBefore: Record<string, number>;
  attemptedAfter: Record<string, number>;
  modeWrites: unknown[];
  logsBefore: number;
  logsAfter: number;
}

/**
 * The record an open session's delivery that pushes nothing of its own leaves:
 * `before` with `push:podEvent` raised by exactly the one push the ingest makes
 * for the stored `system` message, and every other channel unchanged.
 */
function withIngestPush(before: Record<string, number>): Record<string, number> {
  return { ...before, [EVENT_CHANNELS.podEvent]: (before[EVENT_CHANNELS.podEvent] ?? 0) + 1 };
}

/** Delivers `message` through `handlers` and records what it changed. */
function deliver(h: ManagerHarness, handlers: PodRunnerHandlers, message: unknown): Observed {
  const attemptedBefore = h.attemptedCounts();
  const writesBefore = h.spy.writes.length;
  const logsBefore = h.logged.length;
  handlers.onMessage(message);
  return {
    attemptedBefore,
    attemptedAfter: h.attemptedCounts(),
    modeWrites: modeWritesSince(h, writesBefore),
    logsBefore,
    logsAfter: h.logged.length,
  };
}

// ---------------------------------------------------------------------------
// A reported mode that differs from the row
// ---------------------------------------------------------------------------

describe('a reported mode that differs from the row', () => {
  it('an init reporting plan to a default Pod writes plan to the row and pushes it once', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');

    deliver(h, handlersOf(h, podId), init('plan'));

    expect(h.raw.getPod(podId)?.permissionMode).toBe('plan');
    expect(h.pushesOn<PodPermissionModePush>(EVENT_CHANNELS.podPermissionMode)).toEqual([
      { podId, permissionMode: 'plan' },
    ]);
  });

  it('a status reporting acceptEdits to a default Pod writes and pushes it once, and is still stored on the Matriarch lane', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');
    const matriarch = h.raw.getMatriarchLane(podId)?.id;
    const statusEvents = (): number =>
      eventsFor(h, podId).filter(
        (event) =>
          event.laneId === matriarch &&
          event.type === 'system' &&
          event.payload.type === 'system' &&
          event.payload.subtype === 'status',
      ).length;
    const before = statusEvents();

    deliver(h, handlersOf(h, podId), status('acceptEdits'));

    expect(h.raw.getPod(podId)?.permissionMode).toBe('acceptEdits');
    expect(h.pushesOn<PodPermissionModePush>(EVENT_CHANNELS.podPermissionMode)).toEqual([
      { podId, permissionMode: 'acceptEdits' },
    ]);
    expect(statusEvents() - before).toBe(1);
  });

  it('the row write keeps the row lastActiveAt', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');
    h.raw.updatePod(podId, { lastActiveAt: '2020-01-01T00:00:00.000Z' });

    deliver(h, handlersOf(h, podId), status('plan'));

    const pod = h.raw.getPod(podId);
    expect(pod?.permissionMode).toBe('plan');
    expect(pod?.lastActiveAt).toBe('2020-01-01T00:00:00.000Z');
  });

  it('a Pod closed and reopened after reporting bypassPermissions starts its new runner in bypassPermissions', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');
    deliver(h, handlersOf(h, podId), status('bypassPermissions'));

    await h.manager.closePod(podId);
    await h.manager.openPod(podId);

    const runners = h.runners(podId);
    expect(runners).toHaveLength(2);
    expect(runners[runners.length - 1]?.options.permissionMode).toBe('bypassPermissions');
  });
});

// ---------------------------------------------------------------------------
// A report that changes nothing
// ---------------------------------------------------------------------------

describe('a report that changes nothing', () => {
  it('a compacting status with no permissionMode keeps a plan Pod in plan, with no push and no write', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'plan');

    const seen = deliver(h, handlersOf(h, podId), compacting());

    expect(h.raw.getPod(podId)?.permissionMode).toBe('plan');
    expect(seen.attemptedAfter).toEqual(withIngestPush(seen.attemptedBefore));
    expect(seen.modeWrites).toEqual([]);
  });

  it('a status reporting manual keeps a default Pod in default, with no log, no push and no write', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');

    const seen = deliver(h, handlersOf(h, podId), status('manual'));

    expect(h.raw.getPod(podId)?.permissionMode).toBe('default');
    expect(seen.logsAfter).toBe(seen.logsBefore);
    expect(seen.attemptedAfter).toEqual(withIngestPush(seen.attemptedBefore));
    expect(seen.modeWrites).toEqual([]);
  });

  it('a status reporting the number 42 keeps a default Pod in default, with no log, no push and no write', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');

    const seen = deliver(h, handlersOf(h, podId), status(42));

    expect(h.raw.getPod(podId)?.permissionMode).toBe('default');
    expect(seen.logsAfter).toBe(seen.logsBefore);
    expect(seen.attemptedAfter).toEqual(withIngestPush(seen.attemptedBefore));
    expect(seen.modeWrites).toEqual([]);
  });

  it('an init reporting default to a default Pod makes no write and no push', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');

    const seen = deliver(h, handlersOf(h, podId), init('default'));

    expect(seen.modeWrites).toEqual([]);
    expect(seen.attemptedAfter).toEqual(withIngestPush(seen.attemptedBefore));
  });
});

// ---------------------------------------------------------------------------
// The report that follows Orcastrate's own change
// ---------------------------------------------------------------------------

describe("the report that follows Orcastrate's own change", () => {
  it('after setPermissionMode(plan), a status reporting plan makes no write and no push', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');
    const writesAtStart = h.spy.writes.length;

    await h.manager.setPermissionMode(podId, 'plan');
    const seen = deliver(h, handlersOf(h, podId), status('plan'));

    expect(seen.modeWrites).toEqual([]);
    expect(seen.attemptedAfter).toEqual(withIngestPush(seen.attemptedBefore));
    expect(modeWritesSince(h, writesAtStart)).toEqual([{ permissionMode: 'plan' }]);
    expect(h.attemptedCounts()[EVENT_CHANNELS.podPermissionMode]).toBe(0);
  });

  it('after updatePod with acceptEdits on an open Pod, a status reporting acceptEdits makes no write and no push', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');

    h.manager.updatePod({ podId, permissionMode: 'acceptEdits' });
    const seen = deliver(h, handlersOf(h, podId), status('acceptEdits'));

    expect(seen.modeWrites).toEqual([]);
    expect(seen.attemptedAfter).toEqual(withIngestPush(seen.attemptedBefore));
  });
});

// ---------------------------------------------------------------------------
// A disposed session
// ---------------------------------------------------------------------------

describe('a report reaching a disposed session', () => {
  it('a status reporting plan after closePod leaves the row in default, with no push and no write', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');
    const handlers = handlersOf(h, podId);
    await h.manager.closePod(podId);

    const seen = deliver(h, handlers, status('plan'));

    // The ingest is skipped for a disposed session too, so here the whole
    // record is equal, `push:podEvent` included.
    expect(seen.attemptedAfter).toEqual(seen.attemptedBefore);
    expect(seen.modeWrites).toEqual([]);
    expect(h.raw.getPod(podId)?.permissionMode).toBe('default');
  });

  it('a status reporting plan while deletePod is under way makes no push and no write, and the row is deleted', async () => {
    const h = harness();
    const podId = await openPodIn(h, 'default');
    const handlers = handlersOf(h, podId);

    const deleting = h.manager.deletePod(podId);
    // The session is already disposed and the row is not yet deleted: the
    // window a report could otherwise write into.
    expect(h.raw.getPod(podId)).not.toBeNull();
    const attemptedBefore = h.attemptedCounts();
    const writesBefore = h.spy.writes.length;
    handlers.onMessage(status('plan'));
    await deleting;

    expect(h.attemptedCounts()).toEqual(attemptedBefore);
    expect(modeWritesSince(h, writesBefore)).toEqual([]);
    expect(h.raw.getPod(podId)).toBeNull();
  });
});
