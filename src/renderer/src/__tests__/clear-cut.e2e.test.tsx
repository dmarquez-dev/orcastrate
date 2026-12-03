// @vitest-environment jsdom
/**
 * THE `/clear` CUT, driven through the assembled app.
 *
 * The transcript shows only the events from the Pod's latest `/clear` on. The
 * stub's `events.read` below answers with EVERY event it holds, whatever the
 * request asks for, so the row before the boundary reaches the renderer and
 * only the renderer's cut can keep it off the screen. A `/compact` boundary
 * hides nothing.
 *
 * The boundary events are built with the markers imported from their one
 * shared definition, never quoted, and in the shape the lane router stores:
 * both carriers stamped.
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { NormalizedEvent, Seq } from '@shared/contracts/events';
import type { IpcResult, ReadEventsRequest, ReadEventsResponse } from '@shared/contracts/ipc';
// RELATIVE, NOT `@shared/...`: `hygiene.test.ts` allows a bare `@shared/`
// specifier in this directory only under `@shared/contracts/`, and these
// markers are runtime values outside it.
import {
  CONVERSATION_CLEARED_DIVIDER,
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_DIVIDER,
  CONVERSATION_COMPACTED_SUBTYPE,
  type ConversationBoundarySubtype,
} from '../../../shared/conversation-boundary';
import { TEST_IDS, TRANSCRIPT_FILTER_TEST_IDS } from '../contracts/renderer-view';
import { testId } from '../shell/contract-runtime';
import { stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import {
  BRAVO_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_BRAVO,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from './harness';

installUnhandledRejectionGuard();

const BEFORE = 'before';
const AFTER = 'after';

function userMessage(seq: Seq, text: string): NormalizedEvent {
  return {
    id: seq,
    podId: BRAVO_ID,
    laneId: MATRIARCH_ID,
    seq,
    type: 'user_message',
    payload: { type: 'user_message', text },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

function boundary(seq: Seq, marker: ConversationBoundarySubtype): NormalizedEvent {
  return {
    id: seq,
    podId: BRAVO_ID,
    laneId: MATRIARCH_ID,
    seq,
    type: 'system',
    payload: { type: 'system', subtype: marker, data: { subtypeMarker: marker } },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

/**
 * One idle Pod whose backfill is `before`, a boundary carrying `marker`, and
 * `after`, in one page. Every `events.read` request is recorded in `reads`.
 */
function boundaryApi(marker: ConversationBoundarySubtype): {
  api: StubOrcastrateApi;
  reads: ReadEventsRequest[];
} {
  const reads: ReadEventsRequest[] = [];
  const api = stubOrcastrateApi({
    pods: { list: async () => ({ ok: true, value: [{ ...POD_BRAVO, status: 'idle' }] }) },
    lanes: { list: async () => ({ ok: true, value: [MATRIARCH] }) },
    events: {
      read: async (req: ReadEventsRequest): Promise<IpcResult<ReadEventsResponse>> => {
        reads.push(req);
        return {
          ok: true,
          value: {
            events: [userMessage(1, BEFORE), boundary(2, marker), userMessage(3, AFTER)],
            hasMore: false,
          },
        };
      },
    },
  });
  return { api, reads };
}

/** Mounts the app and waits until `after`, the newest row, is on screen. */
async function mountPrimary(api: StubOrcastrateApi): Promise<HTMLElement> {
  mountWorkspace(api);
  const primary = await screen.findByTestId(TEST_IDS.transcriptPrimary);
  await within(primary).findByText(AFTER);
  await flushPendingWork();
  return primary;
}

describe('a /clear in the backfill', () => {
  it("hides the message before it, and renders the 'Conversation cleared' divider and the message after it", async () => {
    const { api } = boundaryApi(CONVERSATION_CLEARED_SUBTYPE);
    const primary = await mountPrimary(api);

    expect(within(primary).queryByText(BEFORE)).toBeNull();
    expect(within(primary).getByText(CONVERSATION_CLEARED_DIVIDER)).toBeDefined();
    expect(within(primary).getByText(AFTER)).toBeDefined();
  });

  it("still hides the message before it once the filter is switched to show everything", async () => {
    const user = userEvent.setup();
    const { api } = boundaryApi(CONVERSATION_CLEARED_SUBTYPE);
    const primary = await mountPrimary(api);

    const toggle = within(primary).getByTestId(
      testId(TRANSCRIPT_FILTER_TEST_IDS.transcriptFilter, 'primary'),
    );
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    await user.click(toggle);
    // The switch really happened: the pane now shows everything.
    await waitFor(() => {
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
    });

    expect(within(primary).queryByText(BEFORE)).toBeNull();
    expect(within(primary).getByText(CONVERSATION_CLEARED_DIVIDER)).toBeDefined();
    expect(within(primary).getByText(AFTER)).toBeDefined();
  });

  it('issues its first events.read for the Pod with fromLatestClear: true', async () => {
    const { api, reads } = boundaryApi(CONVERSATION_CLEARED_SUBTYPE);
    await mountPrimary(api);

    expect(reads.length).toBeGreaterThan(0);
    expect(reads[0]?.podId).toBe(BRAVO_ID);
    expect(reads[0]?.fromLatestClear).toBe(true);
  });
});

describe('a /compact in the backfill', () => {
  it('hides nothing: the message before it is still rendered', async () => {
    const { api } = boundaryApi(CONVERSATION_COMPACTED_SUBTYPE);
    const primary = await mountPrimary(api);

    expect(within(primary).getByText(BEFORE)).toBeDefined();
    expect(within(primary).getByText(CONVERSATION_COMPACTED_DIVIDER)).toBeDefined();
    expect(within(primary).getByText(AFTER)).toBeDefined();
  });
});
