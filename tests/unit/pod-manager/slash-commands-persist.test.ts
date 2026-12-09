/**
 * The stored terminal slash-command set: every `system`/`init` a live session
 * ingests stores the string members of its `terminal_slash_commands`, and each
 * session that starts is seeded with the Pod's stored set, so a reopened Pod's
 * first `push:podCommands` already hides its terminal-only commands.
 *
 * Driven through the ASSEMBLED pipeline (the real `PodManager`, the real
 * `PodRunner`, the real SQLite store) over the fixture-driven fake SDK, so
 * every `system` message reaches the manager exactly as a CLI's would. The
 * store is replaced only at the one read or write a test makes fail.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { EventStoreError } from '../../../src/shared/contracts/event-store';
import type { PodId } from '../../../src/shared/contracts/events';
import {
  EVENT_CHANNELS,
  INVOKE_CHANNELS,
  type PodCommandsPush,
} from '../../../src/shared/contracts/ipc';
import { makeHarness, tick, type Harness } from '../ipc/helpers';
import { waitFor } from '../pod/helpers';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function cmd(name: string): { name: string; description: string; argumentHint: string; aliases: string[] } {
  return { name, description: `${name} description`, argumentHint: '', aliases: [] };
}

/** The catalog every read in this file answers unless a test says otherwise. */
const CATALOG = (): unknown[] => [cmd('a'), cmd('doctor'), cmd('b')];

let uuids = 0;

/** A `system`/`init`; `terminal` omitted leaves the field out entirely. */
function init(terminal?: unknown): Record<string, unknown> {
  uuids += 1;
  return {
    type: 'system',
    subtype: 'init',
    session_id: 'cc-session-1',
    uuid: `init-uuid-${uuids}`,
    ...(terminal !== undefined ? { terminal_slash_commands: terminal } : {}),
  };
}

function commandsChanged(commands: unknown[]): Record<string, unknown> {
  uuids += 1;
  return {
    type: 'system',
    subtype: 'commands_changed',
    commands,
    session_id: 'cc-session-1',
    uuid: `commands-changed-uuid-${uuids}`,
  };
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

type Answer = () => Promise<unknown>;

/** A harness whose per-Pod `supportedCommands` answer is chosen before each open. */
interface CommandsHarness extends Harness {
  answers: Map<PodId, Answer>;
}

const harnesses: { dispose(): Promise<void> }[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  while (harnesses.length > 0) await harnesses.pop()?.dispose();
});

function harness(): CommandsHarness {
  const answers = new Map<PodId, Answer>();
  const h = makeHarness({
    supportedCommands: (podId) => answers.get(podId),
  });
  harnesses.push(h);
  return Object.assign(h, { answers });
}

async function create(h: CommandsHarness, title: string): Promise<PodId> {
  const created = await h.invoke<{ id: PodId }>('pod:create', {
    title,
    cwd: process.cwd(),
    permissionMode: 'default',
  });
  if (!created.ok) throw new Error(`pod:create failed: ${created.error.code}`);
  return created.value.id;
}

/** Arms the Pod's read answer for its next session and opens it through the IPC surface. */
async function open(h: CommandsHarness, podId: PodId, answer: Answer): Promise<void> {
  h.answers.set(podId, answer);
  const opened = await h.invoke('pod:open', podId);
  if (!opened.ok) throw new Error(`pod:open failed: ${opened.error.code}`);
}

function commandPushes(h: Harness, podId: PodId): PodCommandsPush[] {
  return h.pushesOn<PodCommandsPush>(EVENT_CHANNELS.podCommands).filter((push) => push.podId === podId);
}

function names(push: PodCommandsPush | undefined): string[] | undefined {
  return push?.commands.map((command) => command.name);
}

function listedNames(h: Harness, podId: PodId): string[] {
  return h.manager.listSlashCommands(podId).map((command) => command.name);
}

async function emit(h: Harness, podId: PodId, message: unknown): Promise<void> {
  h.sdk(podId).emitMessage(message);
  await tick(3);
}

/** How many `system`/`init` events the store holds for the Pod. */
function storedInits(h: Harness, podId: PodId): number {
  return h.store
    .readEvents({ podId })
    .filter((event) => event.payload.type === 'system' && event.payload.subtype === 'init').length;
}

const never: Answer = () => new Promise<unknown>(() => undefined);

/**
 * Opens a new Pod whose read answers `a`, `doctor`, `b`, and has its session
 * ingest an init naming `['doctor']`. Asserts, as preconditions, the first
 * push of all three, the push of `['a', 'b']` after the init, and the stored
 * `['doctor']`. The session is left open.
 */
async function openAndStoreDoctor(h: CommandsHarness, title = 'Persist Pod'): Promise<PodId> {
  const podId = await create(h, title);
  await open(h, podId, async () => CATALOG());
  await waitFor(() => commandPushes(h, podId).length === 1, 'the first push');
  expect(names(commandPushes(h, podId)[0])).toEqual(['a', 'doctor', 'b']);

  await emit(h, podId, init(['doctor']));
  expect(commandPushes(h, podId).map(names)).toEqual([
    ['a', 'doctor', 'b'],
    ['a', 'b'],
  ]);
  expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor']);
  return podId;
}

/** `openAndStoreDoctor`, then `closePod`. Returns the push count at the close. */
async function storeDoctorAndClose(h: CommandsHarness): Promise<{ podId: PodId; before: number }> {
  const podId = await openAndStoreDoctor(h);
  await h.manager.closePod(podId);
  expect(h.store.getPod(podId)?.status).toBe('closed');
  return { podId, before: commandPushes(h, podId).length };
}

function beach(h: Harness, podId: PodId): void {
  h.sdk(podId).failStream(
    Object.assign(new Error('Claude Code process exited with code 3'), { exitCode: 3 }),
  );
}

// ---------------------------------------------------------------------------
// The write on every init
// ---------------------------------------------------------------------------

describe('every system/init stores its terminal set', () => {
  it("stores an init's terminal_slash_commands for the Pod", async () => {
    const h = harness();
    const podId = await create(h, 'Persist Pod');
    await open(h, podId, async () => CATALOG());

    await emit(h, podId, init(['doctor', 'x']));

    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor', 'x']);
  });

  it('stores only the string members of terminal_slash_commands, in order', async () => {
    const h = harness();
    const podId = await create(h, 'Persist Pod');
    await open(h, podId, async () => CATALOG());

    await emit(h, podId, init(['doctor', 7, null, 'x']));

    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor', 'x']);
  });

  it('stores [] over an earlier set when an init has no terminal_slash_commands field', async () => {
    const h = harness();
    const podId = await create(h, 'Persist Pod');
    await open(h, podId, async () => CATALOG());
    await emit(h, podId, init(['doctor']));
    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor']);

    await emit(h, podId, init());

    expect(h.store.getTerminalSlashCommands(podId)).toEqual([]);
  });

  it('stores [] over an earlier set when terminal_slash_commands is a string, not an array', async () => {
    const h = harness();
    const podId = await create(h, 'Persist Pod');
    await open(h, podId, async () => CATALOG());
    await emit(h, podId, init(['doctor']));
    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor']);

    await emit(h, podId, init('doctor'));

    expect(h.store.getTerminalSlashCommands(podId)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The seed when a session starts
// ---------------------------------------------------------------------------

describe('a session starts seeded with the stored set', () => {
  it("hides the stored set from a reopened Pod's first push, which arrives before any init", async () => {
    const h = harness();
    const { podId, before } = await storeDoctorAndClose(h);
    expect(storedInits(h, podId)).toBe(1);

    await open(h, podId, async () => CATALOG());
    await waitFor(() => commandPushes(h, podId).length > before, "the second session's first push");

    // No init has reached the second session: the only one stored is the first session's.
    expect(storedInits(h, podId)).toBe(1);
    expect(names(commandPushes(h, podId)[before])).toEqual(['a', 'b']);
  });

  it("hides the stored set from a reopened Pod's first list when it arrives by commands_changed", async () => {
    const h = harness();
    const { podId, before } = await storeDoctorAndClose(h);

    await open(h, podId, never);
    await tick(3);
    expect(commandPushes(h, podId)).toHaveLength(before);

    await emit(h, podId, commandsChanged(CATALOG()));

    expect(commandPushes(h, podId).slice(before).map(names)).toEqual([['a', 'b']]);
  });

  it("replaces the seeded set with the reopened session's first init: [] shows every command and stores []", async () => {
    const h = harness();
    const { podId, before } = await storeDoctorAndClose(h);
    await open(h, podId, async () => CATALOG());
    await waitFor(() => commandPushes(h, podId).length > before, "the second session's first push");
    expect(names(commandPushes(h, podId)[before])).toEqual(['a', 'b']);

    await emit(h, podId, init([]));

    expect(commandPushes(h, podId).slice(before).map(names)).toEqual([
      ['a', 'b'],
      ['a', 'doctor', 'b'],
    ]);
    expect(h.store.getTerminalSlashCommands(podId)).toEqual([]);
  });

  it("answers listSlashCommands on a reopened Pod, before any init, with the second session's first push", async () => {
    const h = harness();
    const { podId, before } = await storeDoctorAndClose(h);
    await open(h, podId, async () => CATALOG());
    await waitFor(() => commandPushes(h, podId).length > before, "the second session's first push");
    expect(storedInits(h, podId)).toBe(1);

    const first = commandPushes(h, podId)[before];
    expect(h.manager.listSlashCommands(podId)).toEqual(first?.commands);
  });

  it("filters a Pod's first session by nothing, even when another Pod has a stored set", async () => {
    const h = harness();
    await openAndStoreDoctor(h, 'Pod A');

    const podB = await create(h, 'Pod B');
    await open(h, podB, async () => CATALOG());
    await waitFor(() => commandPushes(h, podB).length > 0, "Pod B's first push");

    expect(names(commandPushes(h, podB)[0])).toEqual(['a', 'doctor', 'b']);
  });
});

// ---------------------------------------------------------------------------
// A Pod with no live session
// ---------------------------------------------------------------------------

describe('a Pod with no live session reports no list, whatever is stored', () => {
  it('answers [] from listSlashCommands for a beached Pod with a stored set', async () => {
    const h = harness();
    const podId = await openAndStoreDoctor(h);
    expect(listedNames(h, podId)).toEqual(['a', 'b']);

    beach(h, podId);
    await tick(3);

    expect(h.store.getPod(podId)?.status).toBe('beached');
    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor']);
    expect(h.manager.listSlashCommands(podId)).toEqual([]);
  });

  it("seeds a reconnect after a beach: the new session's first push hides the stored set", async () => {
    const h = harness();
    const podId = await openAndStoreDoctor(h);
    beach(h, podId);
    await tick(3);
    expect(h.store.getPod(podId)?.status).toBe('beached');
    const before = commandPushes(h, podId).length;

    h.answers.set(podId, async () => CATALOG());
    const reconnected = await h.invoke(INVOKE_CHANNELS.podReconnect, podId);
    expect(reconnected.ok).toBe(true);
    await waitFor(() => commandPushes(h, podId).length > before, "the new session's first push");

    expect(names(commandPushes(h, podId)[before])).toEqual(['a', 'b']);
  });

  it('answers [] from listSlashCommands for a closed Pod with a stored set', async () => {
    const h = harness();
    const podId = await openAndStoreDoctor(h);
    expect(listedNames(h, podId)).toEqual(['a', 'b']);

    await h.manager.closePod(podId);

    expect(h.store.getPod(podId)?.status).toBe('closed');
    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor']);
    expect(h.manager.listSlashCommands(podId)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Store failures
// ---------------------------------------------------------------------------

describe('a failing store read or write', () => {
  it('opens the Pod idle, logs one warn naming it, and filters nothing when the stored-set read throws', async () => {
    const h = harness();
    const podId = await create(h, 'Persist Pod');
    h.store.setTerminalSlashCommands(podId, ['doctor']);
    expect(h.store.getTerminalSlashCommands(podId)).toEqual(['doctor']);
    vi.spyOn(h.store, 'getTerminalSlashCommands').mockImplementation(() => {
      throw new EventStoreError('IO', 'getTerminalSlashCommands: disk I/O error');
    });

    h.answers.set(podId, async () => CATALOG());
    const opened = await h.invoke('pod:open', podId);
    expect(opened.ok).toBe(true);
    expect(h.store.getPod(podId)?.status).toBe('idle');
    await waitFor(() => commandPushes(h, podId).length > 0, 'the first push');

    const warned = h.logged.filter((entry) => entry.level === 'warn');
    expect(warned).toHaveLength(1);
    expect(String(warned[0]?.args[0])).toContain(podId);
    expect(names(commandPushes(h, podId)[0])).toEqual(['a', 'doctor', 'b']);
  });

  it('still pushes and keeps the stream, logging an error naming the Pod, when the stored-set write throws', async () => {
    const h = harness();
    const podId = await create(h, 'Persist Pod');
    await open(h, podId, async () => CATALOG());
    await waitFor(() => commandPushes(h, podId).length === 1, 'the first push');
    vi.spyOn(h.store, 'setTerminalSlashCommands').mockImplementation(() => {
      throw new EventStoreError('IO', 'setTerminalSlashCommands: disk I/O error');
    });

    await emit(h, podId, init(['doctor']));

    expect(commandPushes(h, podId).map(names)).toEqual([
      ['a', 'doctor', 'b'],
      ['a', 'b'],
    ]);
    const errors = h.logged.filter((entry) => entry.level === 'error');
    expect(errors.some((entry) => String(entry.args[0]).includes(podId))).toBe(true);

    await emit(h, podId, commandsChanged([cmd('c')]));

    expect(commandPushes(h, podId).map(names)).toEqual([
      ['a', 'doctor', 'b'],
      ['a', 'b'],
      ['c'],
    ]);
  });
});
