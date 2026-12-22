// @vitest-environment jsdom
/**
 * A LIVE PUSH AND THE TOOL-RESULT ROWS ALREADY ON SCREEN, driven through the
 * whole workspace.
 *
 * Each `tool_result` row sizes its payload when it renders, and for content
 * that is not a string that sizing serialises the whole payload. The rows are
 * memoized, and every prop the pane hands an existing row keeps its identity
 * across a push: the event object survives the merge, the tool name is a
 * string, a non-dispatch row gets no lane list, and the jump-to-lane callback
 * is stable. So a push that adds an unrelated event should leave every
 * already-rendered result row un-rendered, and its payload unsized.
 *
 * WHY THE SIZING FUNCTION IS WRAPPED. Whether a memoized row re-rendered is
 * invisible in the DOM: its output is identical either way. The sizing
 * function is the payload work in question, so it is wrapped in a spy that
 * calls the real function and returns its result. Every rendered label stays
 * exactly what the real code produces, which the size assertions below check.
 *
 * THE POSITIVE CONTROL. A counter that never moves would pass the unchanged
 * assertion for the wrong reason, so a second test pushes a NEW result row and
 * shows the counter does move when a row really renders.
 */

import { act, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Lane, NormalizedEvent, Seq } from '@shared/contracts/events';

vi.mock('../transcript/tool-summary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../transcript/tool-summary')>();
  return {
    ...actual,
    // Pass-through: the real function runs and its result is returned as is.
    toolResultCharCount: vi.fn(actual.toolResultCharCount),
  };
});

import { TEST_IDS } from '../contracts/renderer-view';
import { toolResultCharCount } from '../transcript/tool-summary';
import { stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import {
  BRAVO_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_BRAVO,
  assistantEvent,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from './harness';

installUnhandledRejectionGuard();

const sizingSpy = vi.mocked(toolResultCharCount);

beforeEach(() => {
  sizingSpy.mockClear();
});

/** How many times any row has sized a tool result so far in this test. */
function sizingCalls(): number {
  return sizingSpy.mock.calls.length;
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function toolUseEvent(seq: Seq, toolUseId: string, name: string, input: unknown): NormalizedEvent {
  return {
    id: seq,
    podId: BRAVO_ID,
    laneId: MATRIARCH_ID,
    seq,
    type: 'tool_use',
    payload: { type: 'tool_use', toolUseId, name, input },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

function toolResultEvent(seq: Seq, toolUseId: string, content: unknown): NormalizedEvent {
  return {
    id: seq,
    podId: BRAVO_ID,
    laneId: MATRIARCH_ID,
    seq,
    type: 'tool_result',
    payload: { type: 'tool_result', toolUseId, isError: false, content },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

/** String content: sized by its length, 12 characters. */
const STRING_CONTENT = 'const a = 1;';
const STRING_RESULT_BUTTON = 'Show tool result (12 chars)';

/**
 * Structured content: sized by serialising it, which is the costly branch.
 * `[{"type":"text","text":"ok"}]` is 29 characters.
 */
const STRUCTURED_CONTENT = [{ type: 'text', text: 'ok' }];
const STRUCTURED_RESULT_BUTTON = 'Show tool result (29 chars)';

/** A call loaded with no result yet, so a pushed result has its call on screen. */
const PENDING_TOOL_USE_ID = 'toolu-glob';

/** The result the positive control pushes: 19 characters of string content. */
const PUSHED_CONTENT = 'two lines\nof output';
const PUSHED_RESULT_BUTTON = 'Show tool result (19 chars)';

const LANES: Lane[] = [MATRIARCH];

/** Two results on screen, each after its own call, and one call still open. */
const LOADED_EVENTS: NormalizedEvent[] = [
  toolUseEvent(1, 'toolu-read', 'Read', { file_path: 'src/a.ts' }),
  toolResultEvent(2, 'toolu-read', STRING_CONTENT),
  toolUseEvent(3, 'toolu-grep', 'Grep', { pattern: 'memo' }),
  toolResultEvent(4, 'toolu-grep', STRUCTURED_CONTENT),
  toolUseEvent(5, PENDING_TOOL_USE_ID, 'Glob', { pattern: '*.ts' }),
];

function workspaceApi(): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [POD_BRAVO] }) },
    lanes: {
      list: async (podId) => ({ ok: true, value: podId === BRAVO_ID ? LANES : [] }),
    },
    events: {
      read: async (req) => ({
        ok: true,
        value: {
          events:
            req.podId === BRAVO_ID
              ? LOADED_EVENTS.filter(
                  (event) => req.laneId === undefined || event.laneId === req.laneId,
                )
              : [],
          hasMore: false,
        },
      }),
    },
  });
}

/**
 * Mounts the workspace and waits until both loaded result rows are on screen,
 * labelled with the real sizes, and pending work has drained.
 */
async function mountWithResultsShown(): Promise<{ api: StubOrcastrateApi; pane: HTMLElement }> {
  const api = workspaceApi();
  mountWorkspace(api);
  const pane = await screen.findByTestId(TEST_IDS.transcriptPrimary);
  await within(pane).findByRole('button', { name: STRING_RESULT_BUTTON });
  await within(pane).findByRole('button', { name: STRUCTURED_RESULT_BUTTON });
  await flushPendingWork();
  return { api, pane };
}

/** One live event to the Matriarch's lane, the lane the primary pane shows. */
function push(api: StubOrcastrateApi, event: NormalizedEvent): void {
  act(() => {
    api.emit.podEvent({ podId: BRAVO_ID, events: [event] });
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('tool-result rows already on screen when a live event is pushed', () => {
  it("a push re-runs no already-rendered tool_result row's payload work", async () => {
    const { api, pane } = await mountWithResultsShown();

    const before = sizingCalls();
    // The spy is wired to the rows: both loaded results were sized at least once.
    expect(before).toBeGreaterThanOrEqual(2);

    const pushedText = 'a live push after the tool results';
    push(api, assistantEvent(6, MATRIARCH_ID, pushedText));
    // The pushed text on screen shows the pane re-rendered with the push.
    await within(pane).findByText(pushedText);

    expect(
      sizingCalls(),
      `tool-result payload sizing calls: ${String(before)} before the push`,
    ).toBe(before);
  });

  it('a pushed tool_result row sizes its payload, so the counter does move', async () => {
    const { api, pane } = await mountWithResultsShown();

    const before = sizingCalls();

    push(api, toolResultEvent(6, PENDING_TOOL_USE_ID, PUSHED_CONTENT));
    await within(pane).findByRole('button', { name: PUSHED_RESULT_BUTTON });

    expect(sizingCalls()).toBeGreaterThan(before);
  });
});
