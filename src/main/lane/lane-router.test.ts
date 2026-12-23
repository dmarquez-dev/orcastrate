/**
 * T5's own coverage of the LaneRouter, replaying the real T2 protocol capture.
 *
 * The ACCEPTANCE suite is T6's (`tests/router/**`); this file exists so the
 * implementation is evidenced at the point it is written. It asserts on
 * structure and correlation only — lane assignment, depth, open/close pairing,
 * ordering, counts — never on model prose, timings or literal id values, per
 * `tests/fixtures/protocol/README.md` "Determinism".
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';

import type { Lane, LaneId, NewEvent } from '../../shared/contracts/events';
import type { LaneRouter, RoutingMode } from '../../shared/contracts/lane-router';
import {
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_SUBTYPE,
} from '../../shared/conversation-boundary';
import { INFORMATIONAL_BANNER_SUBTYPE } from '../../shared/informational-banner';
import { STARTUP_RECONCILIATION_SUBTYPE } from '../../shared/startup-reconciliation-notice';
import { createLaneRouter } from './lane-router';

const FIXTURE_DIR = join(
  fileURLToPath(new URL('../../../', import.meta.url)),
  'tests/fixtures/protocol',
);

const POD_ID = 'pod-fixture';
const MATRIARCH = 'lane-matriarch';

function fixtureLines(file: string): string[] {
  return readFileSync(join(FIXTURE_DIR, file), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0);
}

function findings(): Record<string, unknown> {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, 'findings.json'), 'utf8')) as Record<
    string,
    unknown
  >;
}

function makeRouter(mode: RoutingMode = 'lanes'): LaneRouter {
  let lane = 0;
  let tick = 0;
  return createLaneRouter({
    podId: POD_ID,
    matriarchLaneId: MATRIARCH,
    mode,
    newLaneId: () => `lane-${++lane}`,
    now: () => `2026-01-01T00:00:00.${String(tick++).padStart(3, '0')}Z`,
  });
}

interface Replay {
  router: LaneRouter;
  events: NewEvent[];
  /** Events grouped by the source line (1-based) that produced them. */
  perLine: NewEvent[][];
}

function replay(file: string, mode: RoutingMode = 'lanes'): Replay {
  const router = makeRouter(mode);
  const events: NewEvent[] = [];
  const perLine: NewEvent[][] = [];
  for (const line of fixtureLines(file)) {
    const produced = router.ingest(line);
    perLine.push(produced);
    events.push(...produced);
  }
  return { router, events, perLine };
}

function openedLanes(events: NewEvent[]): Lane[] {
  return events
    .filter((event) => event.payload.type === 'lane_opened')
    .map((event) => (event.payload as { type: 'lane_opened'; lane: Lane }).lane);
}

function closes(events: NewEvent[]): { laneId: LaneId; status: string }[] {
  return events
    .filter((event) => event.payload.type === 'lane_closed')
    .map((event) => event.payload as { type: 'lane_closed'; laneId: LaneId; status: string });
}

const ALL_FIXTURES = [
  '01-parallel-dispatch.ndjson',
  '02-nested-dispatch.ndjson',
  '03-tool-result-close.ndjson',
  '04-orphaned-calf.ndjson',
  '05-malformed.ndjson',
  '06-permission-prompt.ndjson',
];

// ---------------------------------------------------------------------------

describe('routing mode comes from the probe, not the spec (criterion 2)', () => {
  it('findings.json recommends "lanes"', () => {
    const probe = findings();
    expect(probe['recommendedRoutingMode']).toBe('lanes');
    expect((probe['parentToolUseId'] as Record<string, unknown>)['correlates']).toBe(true);
    expect((probe['nesting'] as Record<string, unknown>)['distinguishableFromDepth1']).toBe(true);
  });
});

describe('lanes mode — 01-parallel-dispatch (criterion 3)', () => {
  let result: Replay;
  beforeEach(() => {
    result = replay('01-parallel-dispatch.ndjson');
  });

  it('opens exactly two Calves, keyed by the dispatching tool_use_id', () => {
    const lanes = openedLanes(result.events);
    expect(lanes).toHaveLength(2);
    expect(lanes.map((lane) => lane.toolUseId)).toEqual([
      'toolu_01WX1FPH7kp2Umpa7GHKHcMe',
      'toolu_014RozzngRfFYKEoprURtB63',
    ]);
    expect(lanes.every((lane) => lane.kind === 'calf')).toBe(true);
    expect(lanes.every((lane) => lane.depth === 1)).toBe(true);
    expect(lanes.every((lane) => lane.parentLaneId === MATRIARCH)).toBe(true);
  });

  it('titles each Calf from subagent_type and description', () => {
    for (const lane of openedLanes(result.events)) {
      expect(lane.subagentType).toBe('leaf');
      expect(lane.description).toBe('Report current directory name');
    }
  });

  it('the two Calves’ events never cross', () => {
    const [first, second] = openedLanes(result.events);
    const laneOf = new Map<string, LaneId>([
      ['toolu_01WX1FPH7kp2Umpa7GHKHcMe', first!.id],
      ['toolu_014RozzngRfFYKEoprURtB63', second!.id],
    ]);

    let checked = 0;
    for (const [index, line] of fixtureLines('01-parallel-dispatch.ndjson').entries()) {
      const message = JSON.parse(line) as { parent_tool_use_id?: string | null };
      const expected = laneOf.get(message.parent_tool_use_id ?? '');
      if (expected === undefined) continue;
      for (const event of result.perLine[index] ?? []) {
        if (event.payload.type === 'lane_opened' || event.payload.type === 'lane_closed') continue;
        expect(event.laneId).toBe(expected);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('routes parent_tool_use_id === null to the Matriarch', () => {
    // Line 25 is the dispatch tool_result, line 31 the Matriarch's final text.
    for (const index of [24, 30]) {
      for (const event of result.perLine[index] ?? []) {
        expect(event.laneId).toBe(MATRIARCH);
      }
    }
  });
});

describe('nesting — 02-nested-dispatch (criterion 5)', () => {
  it('recovers depth 2 despite task_started arriving before its tool_use', () => {
    const result = replay('02-nested-dispatch.ndjson');
    const lanes = openedLanes(result.events);
    expect(lanes).toHaveLength(2);

    const depth1 = lanes.find((lane) => lane.toolUseId === 'toolu_01HRtvRjfnEzDHHi12VzRDbq');
    const depth2 = lanes.find((lane) => lane.toolUseId === 'toolu_015KWKbkSggrkWHhrmaMsubr');

    expect(depth1?.depth).toBe(1);
    expect(depth1?.parentLaneId).toBe(MATRIARCH);
    expect(depth2?.depth).toBe(2);
    expect(depth2?.parentLaneId).toBe(depth1?.id);
    expect(depth2?.subagentType).toBe('leaf');
  });

  it('banks the agentId from the early task_started (line 7) before the lane opens', () => {
    const result = replay('02-nested-dispatch.ndjson');
    // task_started for the depth-2 lane is line 7; the tool_use is line 8.
    expect(result.perLine[6]?.some((e) => e.payload.type === 'lane_opened')).toBe(false);
    expect(result.perLine[7]?.[0]?.payload.type).toBe('lane_opened');

    const depth2 = result.router.getLaneByToolUseId('toolu_015KWKbkSggrkWHhrmaMsubr');
    expect(depth2?.agentId).toBe('a92a45ac57181e2b6');
  });
});

describe('malformed input — 05-malformed (criterion 6)', () => {
  it('never throws and never drops a subsequent event', () => {
    const lines = fixtureLines('05-malformed.ndjson');
    const router = makeRouter();
    const perLine = lines.map((line) => {
      let produced: NewEvent[] = [];
      expect(() => {
        produced = router.ingest(line);
      }).not.toThrow();
      return produced;
    });
    // The deliberately bad lines are 11 (truncated JSON), 13 (not JSON) and 15
    // (1-based). Line 15's `quantum_flux` is a type the fixture invented; an
    // unknown type is malformed because the router has no route for it, not
    // because only the routed types are real (`tool_progress` is real and
    // routed, see "tool_progress heartbeats" below).
    for (const index of [10, 12, 14]) {
      expect(perLine[index]?.map((e) => e.payload.type)).toEqual(['malformed']);
    }
    // The well-formed lines around them still produce events.
    for (const index of [9, 11, 13, 15]) {
      expect(perLine[index]?.length).toBeGreaterThan(0);
      expect(perLine[index]?.every((e) => e.payload.type !== 'malformed')).toBe(true);
    }
  });

  it('reports the reason and keeps the raw line', () => {
    const router = makeRouter();
    const truncated = fixtureLines('05-malformed.ndjson')[10]!;
    const [event] = router.ingest(truncated);
    expect(event?.payload).toMatchObject({ type: 'malformed', rawLine: truncated });
    expect((event?.payload as { parseError: string }).parseError.length).toBeGreaterThan(0);

    const unknownType = fixtureLines('05-malformed.ndjson')[14]!;
    const [unknown] = router.ingest(unknownType);
    expect((unknown?.payload as { parseError: string }).parseError).toContain('quantum_flux');
  });

  it('survives inputs no stream would ever produce', () => {
    const router = makeRouter();
    for (const input of [null, undefined, 42, [], '', '   ', '{', { type: 7 }, { nope: true }]) {
      expect(() => router.ingest(input)).not.toThrow();
    }
    expect(() => router.onTurnBoundary()).not.toThrow();
  });
});

describe('ordering and totality (criteria 7 and 8)', () => {
  it.each(ALL_FIXTURES)('%s: no event ever carries an unknown laneId', (file) => {
    const result = replay(file);
    const known = new Set<LaneId>([MATRIARCH]);
    for (const event of [...result.events, ...result.router.onTurnBoundary()]) {
      if (event.payload.type === 'lane_opened') {
        known.add(event.payload.lane.id);
      }
      expect(event.laneId, `${file}: event ${event.type} on unknown lane`).not.toBeNull();
      expect(known.has(event.laneId), `${file}: unknown laneId for ${event.type}`).toBe(true);
      if (event.payload.type === 'lane_closed') {
        expect(known.has(event.payload.laneId)).toBe(true);
      }
    }
  });

  it.each(ALL_FIXTURES)('%s: lane_opened precedes the tool_use that dispatched it', (file) => {
    const result = replay(file);
    const opened = new Set<LaneId>();
    for (const event of result.events) {
      if (event.payload.type === 'lane_opened') opened.add(event.payload.lane.id);
      if (event.payload.type === 'tool_use' && event.payload.dispatchedLaneId !== undefined) {
        expect(opened.has(event.payload.dispatchedLaneId)).toBe(true);
      }
    }
  });

  it('routes an unknown parent_tool_use_id to the Matriarch rather than dropping it', () => {
    const router = makeRouter();
    const events = router.ingest({
      type: 'assistant',
      parent_tool_use_id: 'toolu_neverSeen',
      message: { role: 'assistant', content: [{ type: 'text', text: 'orphan' }] },
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.laneId).toBe(MATRIARCH);
  });
});

describe('close logic (criterion 9)', () => {
  it('03: the terminal task_updated closes the Calf as done', () => {
    const result = replay('03-tool-result-close.ndjson');
    const closed = closes(result.events);
    expect(closed).toHaveLength(1);
    expect(closed[0]?.status).toBe('done');
    // Line 16 is the terminal task_updated; line 18 is the dispatch tool_result.
    expect(result.perLine[15]?.some((e) => e.payload.type === 'lane_closed')).toBe(true);
    expect(result.perLine[17]?.some((e) => e.payload.type === 'lane_closed')).toBe(false);
    expect(result.router.onTurnBoundary()).toEqual([]);
  });

  it('04: a launch acknowledgement does NOT close the lane; the turn boundary orphans it', () => {
    const result = replay('04-orphaned-calf.ndjson');
    // Line 6 is the "Async agent launched successfully" tool_result.
    expect(result.perLine[5]?.some((e) => e.payload.type === 'lane_closed')).toBe(false);
    expect(closes(result.events)).toHaveLength(0);
    expect(result.router.lanes()[1]?.status).toBe('running');

    const boundary = result.router.onTurnBoundary();
    expect(closes(boundary)).toHaveLength(1);
    expect(closes(boundary)[0]?.status).toBe('orphaned');
    // Idempotent.
    expect(result.router.onTurnBoundary()).toEqual([]);
  });

  it('01: both Calves close as done, none orphaned', () => {
    const result = replay('01-parallel-dispatch.ndjson');
    expect(closes(result.events).map((c) => c.status)).toEqual(['done', 'done']);
    expect(result.router.onTurnBoundary()).toEqual([]);
  });
});

describe('agentIds (criterion 10)', () => {
  it('populates the lane -> agent id map from system/task_started.task_id', () => {
    const result = replay('01-parallel-dispatch.ndjson');
    const map = result.router.agentIds();
    expect([...map.values()].sort()).toEqual(['a2dd230aec02c375a', 'a381eac5e0ec75778']);
    for (const [laneId] of map) {
      expect(result.router.lanes().some((lane) => lane.id === laneId)).toBe(true);
    }
  });

  it('06: the agentId matches the id the probe recorded', () => {
    const result = replay('06-permission-prompt.ndjson');
    expect([...result.router.agentIds().values()]).toEqual(['a3d3c9443c6195211']);
  });
});

describe('inline mode (criterion 4)', () => {
  it('collapses every laneId onto the Matriarch while keeping the lane lifecycle', () => {
    const result = replay('01-parallel-dispatch.ndjson', 'inline');
    expect(result.events.every((event) => event.laneId === MATRIARCH)).toBe(true);

    const lanes = openedLanes(result.events);
    expect(lanes).toHaveLength(2);
    expect(lanes.every((lane) => lane.id !== MATRIARCH)).toBe(true);
    expect(closes(result.events).map((c) => c.status)).toEqual(['done', 'done']);
    expect([...result.router.agentIds().values()].sort()).toEqual([
      'a2dd230aec02c375a',
      'a381eac5e0ec75778',
    ]);
  });

  it('produces the same event shape as lanes mode apart from laneId', () => {
    const lanesRun = replay('03-tool-result-close.ndjson', 'lanes');
    const inlineRun = replay('03-tool-result-close.ndjson', 'inline');
    expect(inlineRun.events.map((e) => e.type)).toEqual(lanesRun.events.map((e) => e.type));
    expect(inlineRun.events.map((e) => e.payload)).toEqual(lanesRun.events.map((e) => e.payload));
  });
});

describe('determinism (criterion 11)', () => {
  it.each(ALL_FIXTURES)('%s: two replays are byte-identical', (file) => {
    const first = replay(file);
    const second = replay(file);
    expect(JSON.stringify(second.events)).toBe(JSON.stringify(first.events));
    expect(JSON.stringify(second.router.onTurnBoundary())).toBe(
      JSON.stringify(first.router.onTurnBoundary()),
    );
  });
});

describe('restore (resume)', () => {
  it('adopts persisted lanes without re-emitting lane_opened', () => {
    const first = replay('03-tool-result-close.ndjson');
    const persisted = first.router.lanes();

    const resumed = makeRouter();
    resumed.restore({ lanes: persisted });
    expect(resumed.lanes()).toHaveLength(persisted.length);
    expect(resumed.getLaneByToolUseId('toolu_01QVVXmmWAUwwvbkGnKD8Hxw')?.depth).toBe(1);

    const events = resumed.ingest(fixtureLines('03-tool-result-close.ndjson')[2]!);
    expect(events.some((e) => e.payload.type === 'lane_opened')).toBe(false);
    expect(events.some((e) => e.payload.type === 'tool_use')).toBe(true);

    // Idempotent.
    resumed.restore({ lanes: persisted });
    expect(resumed.lanes()).toHaveLength(persisted.length);
  });
});

describe('maxLaneDepth', () => {
  it('attaches a dispatch beyond the cap to its nearest ancestor lane', () => {
    const result = replay('02-nested-dispatch.ndjson');
    const deep = result.router.lanes().find((lane) => lane.depth === 2)!;

    let lane = 0;
    let tick = 0;
    const capped = createLaneRouter({
      podId: POD_ID,
      matriarchLaneId: MATRIARCH,
      mode: 'lanes',
      newLaneId: () => `lane-${++lane}`,
      now: () => `2026-01-01T00:00:00.${String(tick++).padStart(3, '0')}Z`,
      maxLaneDepth: 1,
    });
    for (const line of fixtureLines('02-nested-dispatch.ndjson')) capped.ingest(line);

    expect(capped.lanes().filter((l) => l.kind === 'calf')).toHaveLength(1);
    const alias = capped.getLaneByToolUseId('toolu_015KWKbkSggrkWHhrmaMsubr');
    expect(alias?.toolUseId).toBe('toolu_01HRtvRjfnEzDHHi12VzRDbq');
    expect(deep.depth).toBe(2);
  });
});

describe('only an agent task_started opens a lane', () => {
  const TOOL_USE = 'toolu_bash_1';
  const TASK = 'task_bash_1';

  function started(taskType?: string): Record<string, unknown> {
    const message: Record<string, unknown> = {
      type: 'system',
      subtype: 'task_started',
      task_id: TASK,
      tool_use_id: TOOL_USE,
      description: 'a background task',
    };
    if (taskType !== undefined) message['task_type'] = taskType;
    return message;
  }

  const updatedCompleted = {
    type: 'system',
    subtype: 'task_updated',
    task_id: TASK,
    patch: { status: 'completed' },
  };
  const notificationCompleted = {
    type: 'system',
    subtype: 'task_notification',
    task_id: TASK,
    status: 'completed',
  };
  const progress = {
    type: 'system',
    subtype: 'task_progress',
    task_id: TASK,
    tool_use_id: TOOL_USE,
  };

  function laneLifecycle(events: NewEvent[]): NewEvent[] {
    return events.filter(
      (event) => event.payload.type === 'lane_opened' || event.payload.type === 'lane_closed',
    );
  }

  function systemSubtypes(events: NewEvent[]): { laneId: LaneId; subtype: string }[] {
    return events
      .filter((event) => event.payload.type === 'system')
      .map((event) => ({
        laneId: event.laneId,
        subtype: (event.payload as { type: 'system'; subtype: string }).subtype,
      }));
  }

  it('local_bash: task_started then a terminal task_updated opens and closes no lane', () => {
    const router = makeRouter();
    const first = router.ingest(started('local_bash'));
    const second = router.ingest(updatedCompleted);
    expect(laneLifecycle(first)).toEqual([]);
    expect(laneLifecycle(second)).toEqual([]);
  });

  it('local_bash: its task_progress is one Matriarch system event and opens no lane', () => {
    const router = makeRouter();
    router.ingest(started('local_bash'));
    const produced = router.ingest(progress);
    expect(produced).toHaveLength(1);
    expect(produced[0]?.laneId).toBe(MATRIARCH);
    expect(produced[0]?.payload.type).toBe('system');
    expect(laneLifecycle(produced)).toEqual([]);
  });

  it('local_bash: a terminal task_notification opens and closes no lane', () => {
    const router = makeRouter();
    const first = router.ingest(started('local_bash'));
    const second = router.ingest(notificationCompleted);
    expect(laneLifecycle(first)).toEqual([]);
    expect(laneLifecycle(second)).toEqual([]);
  });

  it('local_bash: the turn boundary has nothing to orphan', () => {
    const router = makeRouter();
    router.ingest(started('local_bash'));
    expect(router.onTurnBoundary()).toEqual([]);
  });

  it('local_bash: lanes(), getLaneByToolUseId and agentIds gain nothing', () => {
    const router = makeRouter();
    router.ingest(started('local_bash'));
    const lanes = router.lanes();
    expect(lanes).toHaveLength(1);
    expect(lanes[0]?.id).toBe(MATRIARCH);
    expect(router.getLaneByToolUseId(TOOL_USE)).toBeNull();
    expect([...router.agentIds().values()]).not.toContain(TASK);
  });

  it('local_bash: task_started, task_updated and task_notification each stay one Matriarch system event', () => {
    const router = makeRouter();
    const events = [
      ...router.ingest(started('local_bash')),
      ...router.ingest(updatedCompleted),
      ...router.ingest(notificationCompleted),
    ];
    expect(systemSubtypes(events)).toEqual([
      { laneId: MATRIARCH, subtype: 'task_started' },
      { laneId: MATRIARCH, subtype: 'task_updated' },
      { laneId: MATRIARCH, subtype: 'task_notification' },
    ]);
  });

  it('local_workflow: another non-agent task_type opens and closes no lane', () => {
    const router = makeRouter();
    const first = router.ingest(started('local_workflow'));
    const second = router.ingest(updatedCompleted);
    expect(laneLifecycle(first)).toEqual([]);
    expect(laneLifecycle(second)).toEqual([]);
  });

  it('local_agent: task_started then a terminal task_updated opens then closes one lane as done', () => {
    const router = makeRouter();
    const events = [...router.ingest(started('local_agent')), ...router.ingest(updatedCompleted)];
    const opened = openedLanes(events);
    expect(opened).toHaveLength(1);
    expect(closes(events)).toEqual([{ type: 'lane_closed', laneId: opened[0]?.id, status: 'done' }]);
    const lifecycle = laneLifecycle(events).map((event) => event.payload.type);
    expect(lifecycle).toEqual(['lane_opened', 'lane_closed']);
  });

  it('no task_type field (omitted on purpose, as older CLIs send it): opens then closes one lane as done', () => {
    const router = makeRouter();
    const events = [...router.ingest(started()), ...router.ingest(updatedCompleted)];
    const opened = openedLanes(events);
    expect(opened).toHaveLength(1);
    expect(closes(events)).toEqual([{ type: 'lane_closed', laneId: opened[0]?.id, status: 'done' }]);
    const lifecycle = laneLifecycle(events).map((event) => event.payload.type);
    expect(lifecycle).toEqual(['lane_opened', 'lane_closed']);
  });
});

describe("a terminal task closes its Calf as 'stopped' on a stop and as 'done' otherwise", () => {
  const TOOL_USE = 'toolu_calf_stop_1';
  const TASK = 'task_calf_stop_1';

  /**
   * A router holding ONE running Calf lane whose `agentId` is `TASK`, opened
   * the way a live dispatch opens it: the `Agent` tool_use, then its agent
   * `task_started`. All of that is asserted before the caller acts.
   */
  function routerWithRunningCalf(): { router: LaneRouter; laneId: LaneId } {
    const router = makeRouter();
    const events = [
      ...router.ingest({
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: TOOL_USE,
              name: 'Agent',
              input: { subagent_type: 'general-purpose', description: 'a calf' },
            },
          ],
        },
      }),
      ...router.ingest({
        type: 'system',
        subtype: 'task_started',
        task_id: TASK,
        tool_use_id: TOOL_USE,
        task_type: 'local_agent',
        description: 'a calf',
      }),
    ];
    const opened = openedLanes(events);
    expect(opened).toHaveLength(1);
    const laneId = opened[0]?.id;
    if (laneId === undefined) throw new Error('the dispatch opened no lane');
    expect(closes(events)).toEqual([]);
    expect(laneOf(router, laneId)?.status).toBe('running');
    expect(router.agentIds().get(laneId)).toBe(TASK);
    return { router, laneId };
  }

  function laneOf(router: LaneRouter, laneId: LaneId): Lane | undefined {
    return router.lanes().find((lane) => lane.id === laneId);
  }

  function terminal(subtype: 'task_updated' | 'task_notification', status: string): Record<string, unknown> {
    return subtype === 'task_updated'
      ? { type: 'system', subtype, task_id: TASK, patch: { status } }
      : { type: 'system', subtype, task_id: TASK, status };
  }

  it("task_updated with patch.status 'killed' closes the running Calf lane as stopped", () => {
    const { router, laneId } = routerWithRunningCalf();

    const produced = router.ingest(terminal('task_updated', 'killed'));

    expect(closes(produced)).toEqual([{ type: 'lane_closed', laneId, status: 'stopped' }]);
    const lane = laneOf(router, laneId);
    expect(lane?.status).toBe('stopped');
    expect(lane?.endedAt).toEqual(expect.any(String));
  });

  it("task_notification with status 'stopped' closes the running Calf lane as stopped", () => {
    const { router, laneId } = routerWithRunningCalf();

    const produced = router.ingest(terminal('task_notification', 'stopped'));

    expect(closes(produced)).toEqual([{ type: 'lane_closed', laneId, status: 'stopped' }]);
    const lane = laneOf(router, laneId);
    expect(lane?.status).toBe('stopped');
    expect(lane?.endedAt).toEqual(expect.any(String));
  });

  // Every other member of `TERMINAL_TASK_STATUSES` on `task_updated`, and the
  // two non-stop statuses the SDK declares for `task_notification`.
  it.each([
    ['task_updated', 'completed'],
    ['task_updated', 'failed'],
    ['task_updated', 'error'],
    ['task_updated', 'cancelled'],
    ['task_updated', 'canceled'],
    ['task_updated', 'aborted'],
    ['task_notification', 'completed'],
    ['task_notification', 'failed'],
  ] as const)("%s with status '%s' closes the running Calf lane as done", (subtype, status) => {
    const { router, laneId } = routerWithRunningCalf();

    const produced = router.ingest(terminal(subtype, status));

    expect(closes(produced)).toEqual([{ type: 'lane_closed', laneId, status: 'done' }]);
    const lane = laneOf(router, laneId);
    expect(lane?.status).toBe('done');
    expect(lane?.endedAt).toEqual(expect.any(String));
  });

  // The SDK declares `task_updated`'s `patch.status` as 'pending' | 'running'
  // | 'completed' | 'failed' | 'killed' | 'paused' and `task_notification`'s
  // `status` as 'completed' | 'failed' | 'stopped'. A stop word arriving on
  // the message that does not declare it is read as any other terminal
  // status, not as a stop.
  it.each([
    ['task_updated', 'stopped'],
    ['task_notification', 'killed'],
  ] as const)("%s with status '%s' closes the running Calf lane as done", (subtype, status) => {
    const { router, laneId } = routerWithRunningCalf();

    const produced = router.ingest(terminal(subtype, status));

    expect(closes(produced)).toEqual([{ type: 'lane_closed', laneId, status: 'done' }]);
    expect(laneOf(router, laneId)?.status).toBe('done');
  });

  it("task_updated 'killed' then task_notification 'stopped' for the same task closes the Calf lane once, as stopped", () => {
    const { router, laneId } = routerWithRunningCalf();

    const first = router.ingest(terminal('task_updated', 'killed'));
    const second = router.ingest(terminal('task_notification', 'stopped'));

    expect(closes([...first, ...second])).toEqual([{ type: 'lane_closed', laneId, status: 'stopped' }]);
    expect(closes(second)).toEqual([]);
  });
});

describe('tool_progress heartbeats', () => {
  // Verbatim from a live CLI stream (the SDK's `SDKToolProgressMessage`).
  const HEARTBEAT =
    '{"type":"tool_progress","tool_use_id":"toolu_01CrUATENdEdH51LgQLmHxXj-heartbeat-0","tool_name":"Bash","parent_tool_use_id":"toolu_01CrUATENdEdH51LgQLmHxXj","elapsed_time_seconds":30,"heartbeat":true,"session_id":"85f2ae11-b177-4115-827f-6ef6a73c9058","uuid":"078b8513-5a39-4aef-a963-9aff6c452c13"}';

  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  function progressFor(parent: string, taskId?: string): Record<string, unknown> {
    const message: Record<string, unknown> = {
      type: 'tool_progress',
      tool_use_id: `${parent}-heartbeat-0`,
      tool_name: 'Bash',
      parent_tool_use_id: parent,
      elapsed_time_seconds: 30,
      heartbeat: true,
      session_id: 'probe',
      uuid: 'probe',
    };
    if (taskId !== undefined) message['task_id'] = taskId;
    return message;
  }

  it('the live heartbeat line is one Matriarch system event, not malformed', () => {
    const router = makeRouter();
    const events = router.ingest(HEARTBEAT);
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(event?.payload.type).toBe('system');
    expect((event?.payload as { subtype: string }).subtype).toBe('tool_progress');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);

    // R2: the received fields reach `payload.data` unchanged.
    expect((event?.payload as { data: unknown }).data).toMatchObject({
      tool_use_id: 'toolu_01CrUATENdEdH51LgQLmHxXj-heartbeat-0',
      tool_name: 'Bash',
      parent_tool_use_id: 'toolu_01CrUATENdEdH51LgQLmHxXj',
      elapsed_time_seconds: 30,
      heartbeat: true,
    });
  });

  it('a heartbeat whose parent is an Agent-opened lane stays on the Matriarch and leaves lanes() alone', () => {
    const router = makeRouter();
    const DISPATCH = 'toolu_agent_dispatch_1';
    const opened = router.ingest({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: DISPATCH,
            name: 'Agent',
            input: { subagent_type: 'general-purpose', description: 'a calf' },
          },
        ],
      },
    });
    expect(openedLanes(opened)).toHaveLength(1);
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(progressFor(DISPATCH, 'task_agent_1'));
    expect(events).toHaveLength(1);
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { subtype: string }).subtype).toBe('tool_progress');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it('a heartbeat whose parent is a registered local_agent task never materializes it', () => {
    const router = makeRouter();
    const DISPATCH = 'toolu_agent_dispatch_2';
    const TASK = 'task_agent_2';
    router.ingest({
      type: 'system',
      subtype: 'task_started',
      task_id: TASK,
      tool_use_id: DISPATCH,
      task_type: 'local_agent',
      description: 'a registered calf',
    });
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(progressFor(DISPATCH, TASK));
    expect(events).toHaveLength(1);
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { subtype: string }).subtype).toBe('tool_progress');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it('any other unknown top-level type is still malformed with the exact reason', () => {
    const router = makeRouter();
    const events = router.ingest('{"type":"quantum_flux"}');
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toMatchObject({
      type: 'malformed',
      parseError: 'unrecognized message type "quantum_flux"',
    });
  });
});

describe("every top-level type of the SDK's SDKMessage union has a case in route", () => {
  // The case labels of `switch (type)` in `LaneRouter.route`.
  const ROUTED_MESSAGE_TYPES = [
    'assistant',
    'user',
    'system',
    'result',
    'rate_limit_event',
    'tool_progress',
    'tool_use_summary',
    'stream_event',
    'prompt_suggestion',
    'conversation_reset',
    'auth_status',
  ] as const;
  type RoutedMessageType = (typeof ROUTED_MESSAGE_TYPES)[number];

  // The reason `route`'s `default` gives a type it has no case for.
  const UNROUTED_REASON = 'unrecognized message type';

  function unrouted(events: NewEvent[]): NewEvent[] {
    return events.filter(
      (event) =>
        event.payload.type === 'malformed' &&
        (event.payload as { parseError: string }).parseError.startsWith(UNROUTED_REASON),
    );
  }

  it('the listed types are exactly the installed SDK\'s SDKMessage["type"] (checked by the compiler, not at run time)', () => {
    expectTypeOf<SDKMessage['type']>().toEqualTypeOf<RoutedMessageType>();
  });

  it.each(ROUTED_MESSAGE_TYPES)('a message of type %s reaches a case, not default', (type) => {
    const router = makeRouter();
    const events = router.ingest({ type });
    expect(unrouted(events)).toEqual([]);
  });

  it('a type with no case reaches default, which the check above detects', () => {
    const router = makeRouter();
    expect(unrouted(router.ingest({ type: 'quantum_flux' }))).toHaveLength(1);
  });
});

describe('tool_use_summary', () => {
  // Shaped as the SDK's `SDKToolUseSummaryMessage`: every field it declares.
  function summaryFor(precedingToolUseIds: string[]): Record<string, unknown> {
    return {
      type: 'tool_use_summary',
      summary: 'Read two files and ran the tests',
      preceding_tool_use_ids: precedingToolUseIds,
      uuid: 'summary-uuid-1',
      session_id: 'session-1',
    };
  }

  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  it('is one Matriarch system event, not malformed', () => {
    const router = makeRouter();
    const message = summaryFor(['toolu_a', 'toolu_b']);
    const events = router.ingest(message);
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(event?.payload.type).toBe('system');
    expect((event?.payload as { subtype: string }).subtype).toBe('tool_use_summary');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect((event?.payload as { data: unknown }).data).toMatchObject({
      summary: 'Read two files and ran the tests',
      preceding_tool_use_ids: ['toolu_a', 'toolu_b'],
    });
  });

  it('naming an Agent-opened lane among its preceding ids stays on the Matriarch and leaves lanes() alone', () => {
    const router = makeRouter();
    const DISPATCH = 'toolu_agent_dispatch_summary';
    const opened = router.ingest({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: DISPATCH,
            name: 'Agent',
            input: { subagent_type: 'general-purpose', description: 'a calf' },
          },
        ],
      },
    });
    expect(openedLanes(opened)).toHaveLength(1);
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(summaryFor([DISPATCH]));
    expect(events).toHaveLength(1);
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { subtype: string }).subtype).toBe('tool_use_summary');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });
});

describe('stream_event', () => {
  // Shaped as the SDK's `SDKPartialAssistantMessage`: every field it declares.
  const DELTA = {
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'text_delta', text: 'Hel' },
  };

  function streamEventFor(parentToolUseId: string | null): Record<string, unknown> {
    return {
      type: 'stream_event',
      event: DELTA,
      parent_tool_use_id: parentToolUseId,
      uuid: 'stream-uuid-1',
      session_id: 'session-1',
      ttft_ms: 412,
    };
  }

  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  it('is one Matriarch system event, not malformed', () => {
    const router = makeRouter();
    const events = router.ingest(streamEventFor(null));
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(event?.payload.type).toBe('system');
    expect((event?.payload as { subtype: string }).subtype).toBe('stream_event');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect((event?.payload as { data: unknown }).data).toMatchObject({
      event: DELTA,
      ttft_ms: 412,
    });
  });

  it('whose parent is an Agent-opened lane stays on the Matriarch and leaves lanes() alone', () => {
    const router = makeRouter();
    const DISPATCH = 'toolu_agent_dispatch_stream';
    const opened = router.ingest({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: DISPATCH,
            name: 'Agent',
            input: { subagent_type: 'general-purpose', description: 'a calf' },
          },
        ],
      },
    });
    expect(openedLanes(opened)).toHaveLength(1);
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(streamEventFor(DISPATCH));
    expect(events).toHaveLength(1);
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { subtype: string }).subtype).toBe('stream_event');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });
});

describe('prompt_suggestion', () => {
  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  it('is one Matriarch system event, not malformed', () => {
    const router = makeRouter();
    // Shaped as the SDK's `SDKPromptSuggestionMessage`: every field it declares.
    const events = router.ingest({
      type: 'prompt_suggestion',
      suggestion: 'Now run the tests',
      uuid: 'suggestion-uuid-1',
      session_id: 'session-1',
    });
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(event?.payload.type).toBe('system');
    expect((event?.payload as { subtype: string }).subtype).toBe('prompt_suggestion');
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect((event?.payload as { data: unknown }).data).toMatchObject({
      suggestion: 'Now run the tests',
    });
  });
});

describe('conversation boundaries: /clear and /compact', () => {
  // Shaped as the SDK's `SDKConversationResetMessage`, emitted on /clear.
  const RESET =
    '{"type":"conversation_reset","new_conversation_id":"new-conversation-1","uuid":"reset-uuid-1","session_id":"session-1"}';

  // Shaped as the SDK's `SDKCompactBoundaryMessage`, emitted on /compact.
  function compactBoundary(): Record<string, unknown> {
    return {
      type: 'system',
      subtype: 'compact_boundary',
      compact_metadata: { trigger: 'manual', pre_tokens: 48213 },
      uuid: 'compact-uuid-1',
      session_id: 'session-1',
    };
  }

  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  it('conversation_reset is one Matriarch system event stamped with the cleared marker, and leaves lanes() alone', () => {
    const router = makeRouter();
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(RESET);
    expect(events).toHaveLength(1);
    const [event] = events;
    // These two first, so a failure prints what was stored instead.
    expect((event?.payload as { parseError?: unknown }).parseError).toBeUndefined();
    expect(event?.payload).toMatchObject({
      type: 'system',
      subtype: CONVERSATION_CLEARED_SUBTYPE,
      data: {
        subtypeMarker: CONVERSATION_CLEARED_SUBTYPE,
        new_conversation_id: 'new-conversation-1',
      },
    });
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it('compact_boundary is one Matriarch system event stamped with the compacted marker, and leaves lanes() alone', () => {
    const router = makeRouter();
    const before = JSON.stringify(router.lanes());
    const message = compactBoundary();

    const events = router.ingest(message);
    expect(events).toHaveLength(1);
    const [event] = events;
    expect((event?.payload as { parseError?: unknown }).parseError).toBeUndefined();
    expect(event?.payload).toMatchObject({
      type: 'system',
      subtype: CONVERSATION_COMPACTED_SUBTYPE,
      data: { subtypeMarker: CONVERSATION_COMPACTED_SUBTYPE, subtype: 'compact_boundary' },
    });
    const data = (event?.payload as { data: Record<string, unknown> }).data;
    expect(data['compact_metadata']).toEqual(message['compact_metadata']);
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it("conversation_reset: the event's raw is the message as received, with no subtypeMarker", () => {
    const router = makeRouter();
    const message: Record<string, unknown> = JSON.parse(RESET) as Record<string, unknown>;
    const received = structuredClone(message);

    const [event] = router.ingest(message);
    expect(event?.raw).toEqual(received);
    expect(Object.prototype.hasOwnProperty.call(event?.raw, 'subtypeMarker')).toBe(false);
  });

  it("compact_boundary: the event's raw is the message as received, with no subtypeMarker", () => {
    const router = makeRouter();
    const message = compactBoundary();
    const received = structuredClone(message);

    const [event] = router.ingest(message);
    expect(event?.raw).toEqual(received);
    expect(Object.prototype.hasOwnProperty.call(event?.raw, 'subtypeMarker')).toBe(false);
  });

  it.each([CONVERSATION_CLEARED_SUBTYPE, CONVERSATION_COMPACTED_SUBTYPE])(
    'a CLI system line whose subtype is %s is refused as malformed, not stored as system',
    (marker) => {
      const router = makeRouter();
      const events = router.ingest({ type: 'system', subtype: marker, reason: 'spoofed' });
      expect(events).toHaveLength(1);
      expect(events[0]?.type).toBe('malformed');
      expect(events[0]?.laneId).toBe(MATRIARCH);
      expect((events[0]?.payload as { parseError?: unknown }).parseError).toBe(
        `system subtype ${JSON.stringify(marker)} is reserved for Orcastrate's conversation-boundary divider`,
      );
      expect(events.filter((e) => e.type === 'system')).toEqual([]);
    },
  );

  it('a CLI subtype that merely starts with a marker is an ordinary Matriarch system event', () => {
    const router = makeRouter();
    const subtype = `${CONVERSATION_CLEARED_SUBTYPE}_v2`;
    const events = router.ingest({ type: 'system', subtype });
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('system');
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { subtype: unknown }).subtype).toBe(subtype);
  });
});

describe('informational banners from the CLI', () => {
  // Shaped as the SDK's `SDKInformationalMessage`: `content`, `level`, an
  // optional `tool_use_id` and `prevent_continuation`, `uuid` and `session_id`.
  // Every test reads the banner marker from the shared module, the value the
  // renderer compares to.
  function banner(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      type: 'system',
      subtype: 'informational',
      level: 'notice',
      content: 'Your plan renews tomorrow',
      uuid: 'informational-uuid-1',
      session_id: 'session-1',
      ...extra,
    };
  }

  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  function payloadOf(event: NewEvent | undefined): { subtype: unknown; data: Record<string, unknown> } {
    return event?.payload as { subtype: unknown; data: Record<string, unknown> };
  }

  it.each(['notice', 'suggestion', 'warning'])(
    'a %s banner is one Matriarch system event stamped with the banner marker, and leaves lanes() alone',
    (level) => {
      const router = makeRouter();
      const before = JSON.stringify(router.lanes());
      const content = `a ${level} from the CLI`;

      const events = router.ingest(banner({ level, content }));
      expect(events).toHaveLength(1);
      const [event] = events;
      expect(event?.type).toBe('system');
      expect(event?.laneId).toBe(MATRIARCH);
      expect(payloadOf(event).subtype).toBe(INFORMATIONAL_BANNER_SUBTYPE);
      expect(payloadOf(event).data['subtypeMarker']).toBe(INFORMATIONAL_BANNER_SUBTYPE);
      expect(payloadOf(event).data['subtype']).toBe('informational');
      expect(payloadOf(event).data['level']).toBe(level);
      expect(payloadOf(event).data['content']).toBe(content);
      expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
      expect(JSON.stringify(router.lanes())).toBe(before);
    },
  );

  it("a banner's raw is the message as received, and its data is a new object keeping every CLI field", () => {
    const router = makeRouter();
    const message = banner({
      level: 'warning',
      tool_use_id: 'toolu_informational_1',
      prevent_continuation: true,
    });
    const received = structuredClone(message);

    const [event] = router.ingest(message);
    expect(event?.raw).toEqual(received);
    expect(Object.prototype.hasOwnProperty.call(event?.raw, 'subtypeMarker')).toBe(false);

    const data = payloadOf(event).data;
    expect(data).not.toBe(message);
    expect(data['tool_use_id']).toBe('toolu_informational_1');
    expect(data['prevent_continuation']).toBe(true);
    expect(data['uuid']).toBe('informational-uuid-1');
    expect(data['session_id']).toBe('session-1');
  });

  it('a banner whose tool_use_id names a registered Calf still lands on the Matriarch and opens no lane', () => {
    const router = makeRouter();
    const DISPATCH = 'toolu_informational_dispatch';
    router.ingest({
      type: 'system',
      subtype: 'task_started',
      task_id: 'task_informational_1',
      tool_use_id: DISPATCH,
      task_type: 'local_agent',
      description: 'a registered calf',
    });
    expect(router.getLaneByToolUseId(DISPATCH)).not.toBeNull();
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(banner({ tool_use_id: DISPATCH }));
    expect(events).toHaveLength(1);
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect(events.filter((e) => e.payload.type === 'lane_opened')).toEqual([]);
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(payloadOf(events[0]).subtype).toBe(INFORMATIONAL_BANNER_SUBTYPE);
    expect(payloadOf(events[0]).data['tool_use_id']).toBe(DISPATCH);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it("the router's banner marker replaces a CLI subtypeMarker", () => {
    const router = makeRouter();
    const message = banner({ subtypeMarker: STARTUP_RECONCILIATION_SUBTYPE });

    const events = router.ingest(message);
    expect(events).toHaveLength(1);
    expect(payloadOf(events[0]).subtype).toBe(INFORMATIONAL_BANNER_SUBTYPE);
    expect(payloadOf(events[0]).data['subtypeMarker']).toBe(INFORMATIONAL_BANNER_SUBTYPE);
    // The CLI's own value stays on the message, and so on the event's raw.
    expect(message['subtypeMarker']).toBe(STARTUP_RECONCILIATION_SUBTYPE);
    expect((events[0]?.raw as { subtypeMarker?: unknown }).subtypeMarker).toBe(
      STARTUP_RECONCILIATION_SUBTYPE,
    );
  });

  it.each([
    ['level info', { level: 'info' }],
    ['level error', { level: 'error' }],
    ['no level', { level: undefined }],
    ['a non-string level', { level: ['notice'] }],
    ['no content', { content: undefined }],
    ['empty content', { content: '' }],
    ['non-string content', { content: 42 }],
  ] as const)('an informational message with %s is an ordinary unmarked system event', (_name, extra) => {
    const router = makeRouter();
    const message = banner(extra);
    // `undefined` above means the field is absent, not present and undefined.
    for (const [key, value] of Object.entries(extra)) {
      if (value === undefined) delete message[key];
    }
    const received = structuredClone(message);

    const events = router.ingest(message);
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(payloadOf(event).subtype).toBe('informational');
    expect(payloadOf(event).data).not.toHaveProperty('subtypeMarker');
    expect(payloadOf(event).data).toEqual(received);
    expect(JSON.stringify(event?.payload)).not.toContain(INFORMATIONAL_BANNER_SUBTYPE);
  });

  it('a CLI system line whose subtype is the banner marker is refused as malformed, not stored as system', () => {
    const router = makeRouter();
    const events = router.ingest(banner({ subtype: INFORMATIONAL_BANNER_SUBTYPE, reason: 'spoofed' }));
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('malformed');
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { parseError?: unknown }).parseError).toBe(
      `system subtype ${JSON.stringify(INFORMATIONAL_BANNER_SUBTYPE)} is reserved for Orcastrate's informational banner`,
    );
    expect((events[0]?.payload as { rawLine?: unknown }).rawLine).toContain('spoofed');
    expect(events.filter((e) => e.type === 'system')).toEqual([]);
  });

  it('a CLI subtype that merely starts with the banner marker is an ordinary Matriarch system event', () => {
    const router = makeRouter();
    const subtype = `${INFORMATIONAL_BANNER_SUBTYPE}_v2`;
    const events = router.ingest(banner({ subtype }));
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('system');
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect(payloadOf(events[0]).subtype).toBe(subtype);
    expect(payloadOf(events[0]).data).not.toHaveProperty('subtypeMarker');
  });

  it('an info banner carrying the banner marker as subtypeMarker is stored with no marker at all', () => {
    const router = makeRouter();
    const events = router.ingest(
      banner({ level: 'info', subtypeMarker: INFORMATIONAL_BANNER_SUBTYPE }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe('system');
    expect(payloadOf(events[0]).subtype).toBe('informational');
    expect(payloadOf(events[0]).data).not.toHaveProperty('subtypeMarker');
    expect(JSON.stringify(events[0]?.payload)).not.toContain(INFORMATIONAL_BANNER_SUBTYPE);
  });
});

describe('auth_status', () => {
  // Shaped as the SDK's `SDKAuthStatusMessage`: `isAuthenticating`, `output`
  // lines, an optional `error`, `uuid` and `session_id`. A non-empty string
  // `error` is a diagnostic; anything else is plumbing.
  const ERROR_TEXT = 'OAuth token has expired';
  const FAILED = JSON.stringify({
    type: 'auth_status',
    isAuthenticating: false,
    output: ['Refreshing credentials'],
    error: ERROR_TEXT,
    uuid: 'auth-uuid-1',
    session_id: 'session-1',
  });

  const NOT_ERROR = new Set(['malformed', 'system', 'lane_opened', 'lane_closed']);
  const LIFECYCLE = new Set(['malformed', 'lane_opened', 'lane_closed']);

  function progress(extra: Record<string, unknown> = {}): string {
    return JSON.stringify({
      type: 'auth_status',
      isAuthenticating: true,
      output: ['Opening browser to sign in', 'Waiting for authorization'],
      uuid: 'auth-uuid-2',
      session_id: 'session-1',
      ...extra,
    });
  }

  it('with a non-empty string error is one Matriarch error event, and leaves lanes() alone', () => {
    const router = makeRouter();
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(FAILED);
    expect(events).toHaveLength(1);
    const [event] = events;
    // These two first, so a failure prints what was stored instead.
    expect((event?.payload as { parseError?: unknown }).parseError).toBeUndefined();
    expect(event?.payload).toEqual({
      type: 'error',
      message: `auth_status: ${ERROR_TEXT}`,
      exitCode: null,
    });
    expect(event?.type).toBe('error');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(events.filter((e) => NOT_ERROR.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it('with no error is one Matriarch system event carrying the message, and leaves lanes() alone', () => {
    const router = makeRouter();
    const before = JSON.stringify(router.lanes());

    const events = router.ingest(progress());
    expect(events).toHaveLength(1);
    const [event] = events;
    expect((event?.payload as { parseError?: unknown }).parseError).toBeUndefined();
    expect(event?.payload).toMatchObject({ type: 'system', subtype: 'auth_status' });
    const data = (event?.payload as { data: Record<string, unknown> }).data;
    expect(data['isAuthenticating']).toBe(true);
    expect(data['output']).toEqual(['Opening browser to sign in', 'Waiting for authorization']);
    expect(event?.type).toBe('system');
    expect(event?.laneId).toBe(MATRIARCH);
    expect(events.filter((e) => LIFECYCLE.has(e.payload.type))).toEqual([]);
    expect(JSON.stringify(router.lanes())).toBe(before);
  });

  it('with an empty or non-string error is a system event, not an error', () => {
    for (const error of ['', 42, null, false, ['not', 'a', 'string'], { message: 'x' }]) {
      const router = makeRouter();
      const before = JSON.stringify(router.lanes());
      const label = `error ${JSON.stringify(error)}`;

      const events = router.ingest(progress({ error }));
      expect(events, label).toHaveLength(1);
      const [event] = events;
      expect(event?.type, label).toBe('system');
      expect(event?.laneId, label).toBe(MATRIARCH);
      expect(event?.payload, label).toMatchObject({ type: 'system', subtype: 'auth_status' });
      expect((event?.payload as { data: Record<string, unknown> }).data['error'], label).toEqual(
        error,
      );
      expect(events.filter((e) => LIFECYCLE.has(e.payload.type)), label).toEqual([]);
      expect(JSON.stringify(router.lanes()), label).toBe(before);
    }
  });
});

describe('a CLI message cannot pose as the startup-reconciliation notice', () => {
  // The renderer shows a `system` event in both filter modes when its subtype,
  // or its `data.subtypeMarker`, equals this marker. Only Orcastrate's own boot
  // sweep may write either carrier, and it does not go through the router.
  // The tests read the shared definition, the value the renderer compares to.
  const MARKER: string = STARTUP_RECONCILIATION_SUBTYPE;

  function systemEvents(events: NewEvent[]): NewEvent[] {
    return events.filter((event) => event.payload.type === 'system');
  }

  function onlySystemData(events: NewEvent[]): unknown {
    const system = systemEvents(events);
    expect(system).toHaveLength(1);
    return (system[0]?.payload as { data: unknown }).data;
  }

  it('general system branch: a top-level subtypeMarker never reaches the stored data', () => {
    const router = makeRouter();
    const message = { type: 'system', subtype: 'hook_started', subtypeMarker: MARKER, hook: 'x' };
    const data = onlySystemData(router.ingest(message));
    expect(data).toBeTypeOf('object');
    expect(data).not.toHaveProperty('subtypeMarker');
    // Everything else the CLI sent is still there.
    expect(data).toMatchObject({ type: 'system', subtype: 'hook_started', hook: 'x' });
  });

  it('strips the key whatever its value, not only the reconciliation marker', () => {
    const router = makeRouter();
    for (const value of [
      'resume_fallback',
      null,
      42,
      { nested: MARKER },
      CONVERSATION_CLEARED_SUBTYPE,
      CONVERSATION_COMPACTED_SUBTYPE,
    ]) {
      const data = onlySystemData(
        router.ingest({ type: 'system', subtype: 'init', subtypeMarker: value }),
      );
      expect(data, safeLabel(value)).not.toHaveProperty('subtypeMarker');
    }
  });

  it('task_progress on a resolved Calf lane: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const DISPATCH = 'toolu_marker_dispatch';
    const opened = router.ingest({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        role: 'assistant',
        content: [
          {
            type: 'tool_use',
            id: DISPATCH,
            name: 'Agent',
            input: { subagent_type: 'general-purpose', description: 'a calf' },
          },
        ],
      },
    });
    const [calf] = openedLanes(opened);
    expect(calf).toBeDefined();

    const events = router.ingest({
      type: 'system',
      subtype: 'task_progress',
      tool_use_id: DISPATCH,
      subtypeMarker: MARKER,
    });
    const system = systemEvents(events);
    expect(system).toHaveLength(1);
    // The lane-resolved branch, not the Matriarch fallback.
    expect(system[0]?.laneId).toBe(calf?.id);
    expect((system[0]?.payload as { data: unknown }).data).not.toHaveProperty('subtypeMarker');
  });

  it('tool_progress: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'tool_progress',
        tool_use_id: 'toolu_x-heartbeat-0',
        tool_name: 'Bash',
        elapsed_time_seconds: 30,
        subtypeMarker: MARKER,
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ tool_name: 'Bash', elapsed_time_seconds: 30 });
  });

  it('tool_use_summary: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'tool_use_summary',
        summary: 'Ran one command',
        preceding_tool_use_ids: ['toolu_y'],
        uuid: 'summary-uuid-2',
        session_id: 'session-2',
        subtypeMarker: MARKER,
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ summary: 'Ran one command' });
  });

  it('stream_event: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const event = { type: 'message_stop' };
    const data = onlySystemData(
      router.ingest({
        type: 'stream_event',
        event,
        parent_tool_use_id: null,
        uuid: 'stream-uuid-2',
        session_id: 'session-2',
        subtypeMarker: MARKER,
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ event });
  });

  it('prompt_suggestion: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'prompt_suggestion',
        suggestion: 'Commit the change',
        uuid: 'suggestion-uuid-2',
        session_id: 'session-2',
        subtypeMarker: MARKER,
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ suggestion: 'Commit the change' });
  });

  it("conversation_reset: the router's cleared marker replaces a CLI subtypeMarker", () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'conversation_reset',
        new_conversation_id: 'new-conversation-2',
        uuid: 'reset-uuid-2',
        session_id: 'session-2',
        subtypeMarker: MARKER,
      }),
    );
    expect((data as { subtypeMarker?: unknown }).subtypeMarker).toBe(CONVERSATION_CLEARED_SUBTYPE);
    expect(data).toMatchObject({ new_conversation_id: 'new-conversation-2' });
  });

  it("compact_boundary: the router's compacted marker replaces a CLI subtypeMarker", () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'system',
        subtype: 'compact_boundary',
        compact_metadata: { trigger: 'auto', pre_tokens: 150000 },
        uuid: 'compact-uuid-2',
        session_id: 'session-2',
        subtypeMarker: MARKER,
      }),
    );
    expect((data as { subtypeMarker?: unknown }).subtypeMarker).toBe(
      CONVERSATION_COMPACTED_SUBTYPE,
    );
    expect(data).toMatchObject({ compact_metadata: { trigger: 'auto', pre_tokens: 150000 } });
  });

  it('auth_status: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'auth_status',
        isAuthenticating: true,
        output: ['Waiting for authorization'],
        uuid: 'auth-uuid-3',
        session_id: 'session-2',
        subtypeMarker: MARKER,
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ isAuthenticating: true, output: ['Waiting for authorization'] });
  });

  it('rate_limit_event: a subtypeMarker inside rate_limit_info never reaches the stored data', () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'rate_limit_event',
        rate_limit_info: { status: 'allowed', subtypeMarker: MARKER },
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ status: 'allowed' });
  });

  it('rate_limit_event: absent or non-object rate_limit_info is stored as before', () => {
    const router = makeRouter();
    expect(onlySystemData(router.ingest({ type: 'rate_limit_event' }))).toBeNull();
    expect(
      onlySystemData(router.ingest({ type: 'rate_limit_event', rate_limit_info: null })),
    ).toBeNull();
    expect(
      onlySystemData(router.ingest({ type: 'rate_limit_event', rate_limit_info: MARKER })),
    ).toBe(MARKER);
  });

  it('result: the stored data carries no subtypeMarker', () => {
    const router = makeRouter();
    const data = onlySystemData(
      router.ingest({
        type: 'result',
        subtype: 'success',
        is_error: false,
        result: '',
        terminal_reason: 'completed',
        subtypeMarker: MARKER,
      }),
    );
    expect(data).not.toHaveProperty('subtypeMarker');
    expect(data).toMatchObject({ subtype: 'success' });
  });

  it('a CLI system message whose own subtype is the marker is stored as malformed, not system', () => {
    const router = makeRouter();
    const events = router.ingest({ type: 'system', subtype: MARKER, reason: 'spoofed' });
    expect(events).toHaveLength(1);
    expect(events[0]?.payload.type).toBe('malformed');
    expect(systemEvents(events)).toEqual([]);
    expect(events[0]?.laneId).toBe(MATRIARCH);
    expect((events[0]?.payload as { rawLine: string }).rawLine).toContain('spoofed');
  });

  it("stripping copies: the message handed in, and the event's raw, keep their subtypeMarker", () => {
    const router = makeRouter();
    const message = { type: 'system', subtype: 'init', subtypeMarker: MARKER };
    const info = { status: 'allowed', subtypeMarker: MARKER };
    const limit = { type: 'rate_limit_event', rate_limit_info: info };

    const [systemEvent] = router.ingest(message);
    const [limitEvent] = router.ingest(limit);

    expect(message.subtypeMarker).toBe(MARKER);
    expect(info.subtypeMarker).toBe(MARKER);
    expect((systemEvent?.raw as { subtypeMarker?: unknown }).subtypeMarker).toBe(MARKER);
    expect(
      ((limitEvent?.raw as { rate_limit_info: { subtypeMarker?: unknown } }).rate_limit_info)
        .subtypeMarker,
    ).toBe(MARKER);
  });
});

function safeLabel(value: unknown): string {
  return `subtypeMarker ${JSON.stringify(value)}`;
}
