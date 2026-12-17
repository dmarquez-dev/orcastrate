// @vitest-environment jsdom
/**
 * Wording the product depends on, and the permission-mode surface (acceptance
 * criteria 7 and 8).
 *
 * Copy is pinned here in two ways, depending on where its words are declared.
 *
 * `BYPASS_PERMISSIONS_WARNING` is a contract value, declared in `contracts/`
 * rather than in this suite. What the app renders for it is compared with
 * `toBe` against the imported value — never by substring, and never against a
 * literal retyped here. These tests show that the app renders exactly what the
 * contract declares; a rewording of the contract itself is not a failure in
 * this file.
 *
 * Every other user-visible string asserted here is a literal typed out in this
 * file: `BEACHED_SENTENCE`, `CLOSED_SENTENCE`, `DELETE_HISTORY_SENTENCE`, the
 * `FILTER_*` labels, and the control names `RECONNECT_NAME`, `START_NAME` and
 * `RESUME_NAME`. The sentences and the filter labels are each asserted twice:
 * against the literal, so the WORDS are fixed, and against what the app
 * renders them from (`disabledMessage`, `DELETE_POD_COPY`,
 * `filterToggleLabel`), so the app and its own declaration cannot drift apart.
 * The literal alone would not see that drift, and the app's value alone would
 * pass whatever the sentence became. The control names are asserted against
 * the literal only, by accessible name and text: this file imports no app
 * constant for them. The block comments further down say the same.
 */

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { NormalizedEvent, PermissionMode, Pod, PodStatus, Seq } from '@shared/contracts/events';
import type { ComposerState } from '../contracts/renderer-state';
import {
  BYPASS_PERMISSIONS_WARNING,
  PERMISSION_MODE_OPTIONS,
  TEST_IDS,
  TRANSCRIPT_FILTER_TEST_IDS,
} from '../contracts/renderer-view';
import { disabledMessage } from '../composer/Composer';
import { COMPOSER_RECONNECT_TEST_ID, COMPOSER_START_TEST_ID } from '../composer';
import { DELETE_POD_COPY, DELETE_POD_TEST_IDS } from '../pods/DeletePodDialog';
import { POD_TAB_DELETE_TEST_ID } from '../pods/PodTab';
import { filterToggleLabel } from '../transcript';
import { testId } from '../shell/contract-runtime';
import { makeStubPod, stubOrcastrateApi, type StubOrcastrateApi } from '../test-utils';

import {
  BRAVO_ID,
  CALF_EARLY,
  CALF_EARLY_ID,
  CALF_LATE,
  CALF_LATE_ID,
  MATRIARCH,
  MATRIARCH_ID,
  POD_ALPHA,
  POD_BRAVO,
  flushPendingWork,
  installUnhandledRejectionGuard,
  mountWorkspace,
} from './harness';

installUnhandledRejectionGuard();

// ---------------------------------------------------------------------------
// Criterion 8: exhaustive over the widened PermissionMode union
// ---------------------------------------------------------------------------

/**
 * THE TYPE-LEVEL CHECK. An object literal annotated `Record<PermissionMode, T>`
 * must name every member of the union and may name nothing else. The union is
 * derived from the SDK's `PermissionMode`, so this literal stops compiling the
 * moment an SDK upgrade adds a mode or removes one. That is what makes the
 * runtime assertions below exhaustive rather than a count written down twice.
 */
const EVERY_PERMISSION_MODE: Record<PermissionMode, true> = {
  default: true,
  acceptEdits: true,
  plan: true,
  bypassPermissions: true,
  dontAsk: true,
  auto: true,
};

const ALL_MODES = Object.keys(EVERY_PERMISSION_MODE) as PermissionMode[];

/**
 * A second, weaker type-level statement, recorded for the reader: the array's
 * element type and the union are the same type. It is currently trivial —
 * `PERMISSION_MODE_OPTIONS` is declared `readonly PermissionModeOption[]`, so
 * its `mode` is the union by construction — and it exists to fail if the frozen
 * contract is ever narrowed to a literal tuple that drops a member.
 */
type OptionMode = (typeof PERMISSION_MODE_OPTIONS)[number]['mode'];
type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const OPTIONS_COVER_THE_UNION: Exact<OptionMode, PermissionMode> = true;

describe('PERMISSION_MODE_OPTIONS', () => {
  it('holds exactly the members of the PermissionMode union, once each', () => {
    expect(OPTIONS_COVER_THE_UNION).toBe(true);
    const modes = PERMISSION_MODE_OPTIONS.map((option) => option.mode);
    expect([...modes].sort()).toEqual([...ALL_MODES].sort());
    expect(new Set(modes).size).toBe(modes.length);
  });

  it('lists the modes in display order, with the danger option last', () => {
    expect(PERMISSION_MODE_OPTIONS.map((option) => option.mode)).toEqual([
      'default',
      'acceptEdits',
      'plan',
      'dontAsk',
      'auto',
      'bypassPermissions',
    ]);
  });

  it('marks bypassPermissions, and only bypassPermissions, as a danger option', () => {
    expect(PERMISSION_MODE_OPTIONS.filter((option) => option.danger).map((option) => option.mode)).toEqual([
      'bypassPermissions',
    ]);
  });

  it('renders one option in the New Pod dialog per union member', async () => {
    const user = userEvent.setup();
    mountWorkspace(stubOrcastrateApi());

    await user.click(await screen.findByTestId(TEST_IDS.newPodButton));
    const dialog = await screen.findByTestId(TEST_IDS.newPodDialog);

    for (const mode of ALL_MODES) {
      const option = within(dialog).getByTestId(testId(TEST_IDS.newPodModeOption, mode));
      expect(option.getAttribute('type'), `option for ${mode}`).toBe('radio');
    }
    // No extras, and the count comes from the union rather than from a literal.
    expect(within(dialog).getAllByTestId(/^new-pod-mode:/)).toHaveLength(ALL_MODES.length);
  });
});

// ---------------------------------------------------------------------------
// Criterion 7: BYPASS_PERMISSIONS_WARNING, verbatim, in both places
// ---------------------------------------------------------------------------

/**
 * A main process that answers `open` with the Pod it actually persisted. The
 * default stub's `open` returns a freshly defaulted Pod, which would silently
 * reset `permissionMode` — see T8's report.
 */
function creatingApi(): StubOrcastrateApi {
  let created: Pod | null = null;
  return stubOrcastrateApi({
    pods: {
      list: async () => ({ ok: true, value: created === null ? [] : [created] }),
      create: async (req) => {
        created = makeStubPod({
          id: 'pod-created',
          title: req.title,
          cwd: req.cwd,
          permissionMode: req.permissionMode,
          envOverrides: req.envOverrides ?? {},
        });
        return { ok: true, value: created };
      },
      open: async (podId) => ({
        ok: true,
        value:
          created !== null && created.id === podId
            ? { ...created, status: 'running' }
            : makeStubPod({ id: podId, status: 'running' }),
      }),
    },
  });
}

describe('BYPASS_PERMISSIONS_WARNING', () => {
  it('is the dialog option summary and the created Pod tab badge, word for word', async () => {
    const user = userEvent.setup();
    mountWorkspace(creatingApi());

    await user.click(await screen.findByTestId(TEST_IDS.newPodButton));
    const dialog = await screen.findByTestId(TEST_IDS.newPodDialog);

    // In the option itself, before anything is selected. `getByText` with a
    // string matches the WHOLE normalized text of an element, so this is the
    // verbatim sentence and not a substring of a longer one.
    const summary = within(dialog).getByText(BYPASS_PERMISSIONS_WARNING);
    expect(summary.textContent).toBe(BYPASS_PERMISSIONS_WARNING);

    await user.click(within(dialog).getByTestId(testId(TEST_IDS.newPodModeOption, 'bypassPermissions')));
    expect(screen.getByTestId(TEST_IDS.newPodBypassWarning).textContent).toBe(
      BYPASS_PERMISSIONS_WARNING,
    );

    await user.type(within(dialog).getByTestId(TEST_IDS.newPodTitleInput), 'Danger');
    await user.click(within(dialog).getByTestId(TEST_IDS.newPodBrowseButton));
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(within(dialog).getByTestId(TEST_IDS.newPodSubmit));

    const badge = await screen.findByTestId(
      testId(TEST_IDS.podTabBypassBadge, 'pod-created'),
    );
    expect(badge.getAttribute('aria-label')).toBe(BYPASS_PERMISSIONS_WARNING);
    expect(badge.textContent).toBe(BYPASS_PERMISSIONS_WARNING);
  });
});

// ---------------------------------------------------------------------------
// Steer on a Calf lane never writes the Pod composer, and sends nothing
// ---------------------------------------------------------------------------

describe('Steer on a Calf lane', () => {
  it("opens the row's own input, leaves the Pod composer empty, and sends nothing", async () => {
    const user = userEvent.setup();
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [POD_ALPHA, POD_BRAVO] }) },
      lanes: {
        list: async (podId) => ({
          ok: true,
          value: podId === BRAVO_ID ? [MATRIARCH, CALF_EARLY, CALF_LATE] : [],
        }),
      },
    });

    mountWorkspace(api);

    await user.click(await screen.findByTestId(testId(TEST_IDS.podTab, BRAVO_ID)));
    const earlyRow = await screen.findByTestId(testId(TEST_IDS.laneRow, CALF_EARLY_ID));

    // The Calf with no `agentId` has nothing to address, so the affordance is
    // not offered at all.
    const lateRow = screen.getByTestId(testId(TEST_IDS.laneRow, CALF_LATE_ID));
    expect(within(lateRow).queryByTestId(TEST_IDS.laneRowSteer)).toBeNull();

    const composerInput = screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;
    expect(composerInput.value).toBe('');

    const steer = within(earlyRow).getByTestId(TEST_IDS.laneRowSteer);
    await user.click(steer);
    await flushPendingWork();

    // Not vacuous: the activation really happened. The row's own form is open,
    // addressed to the Calf by its agent type.
    expect(CALF_EARLY.subagentType).toBe('explorer');
    expect(steer.getAttribute('aria-expanded')).toBe('true');
    expect(within(earlyRow).getByRole('textbox', { name: 'Message for explorer' })).toBeDefined();

    // The Pod composer is untouched, and nothing was sent through it.
    expect((screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement).value).toBe('');
    expect(api.calls.podSend).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The composer sentences for a beached and a closed Pod, pinned verbatim
// ---------------------------------------------------------------------------

/**
 * A BEACHED POD'S AND A CLOSED POD'S COMPOSERS ARE BOTH DISABLED BY STATUS,
 * each with its own sentence and its own control. A `'beached'` Pod's composer
 * is read-only with `BEACHED_SENTENCE`, and the Reconnect control beside it is
 * the way out; a `'closed'` Pod's composer is read-only with
 * `CLOSED_SENTENCE`, and its Start or Resume control is the way out. An open
 * Pod's composer shows neither sentence.
 *
 * Each sentence is compared two ways: against the literal, so the WORDS are
 * pinned, and against `disabledMessage`, so the copy the app renders and the
 * copy the composer declares cannot drift apart while agreeing with each
 * other.
 */
const BEACHED_SENTENCE = 'This Pod is beached. Reconnect it before sending a message.';
const CLOSED_SENTENCE = 'This Pod is stopped. Start or resume it before sending a message.';

/** The composer's own copy for the rung a beached Pod lands on. */
function beachedCopy(): string | null {
  const state: ComposerState = {
    podId: 'pod-1',
    text: '',
    disabled: true,
    disabledReason: 'beached',
    startVerb: null,
    sending: false,
    error: null,
  };
  return disabledMessage(state);
}

/** The composer's own copy for the rung a closed Pod lands on. */
function closedCopy(): string | null {
  const state: ComposerState = {
    podId: 'pod-1',
    text: '',
    disabled: true,
    disabledReason: 'closed',
    startVerb: 'start',
    sending: false,
    error: null,
  };
  return disabledMessage(state);
}

function apiWithStatus(status: PodStatus): StubOrcastrateApi {
  return stubOrcastrateApi({
    pods: {
      list: async () => ({
        ok: true,
        value: [makeStubPod({ id: 'pod-1', title: 'Alpha', status })],
      }),
    },
  });
}

describe('the composer sentence for a Pod that is beached', () => {
  it('is the contract copy, word for word, and the composer agrees with it', () => {
    expect(beachedCopy()).toBe(BEACHED_SENTENCE);
  });

  it('is shown, verbatim, for a Pod main reported as beached', async () => {
    const api = apiWithStatus('beached');
    mountWorkspace(api);

    const note = await screen.findByTestId('composer-disabled-note');
    // The note carries an aria-hidden `[!]` marker beside the sentence, so the
    // sentence is matched as its own text node rather than as the whole row.
    // `getByText` with a string matches an element's OWN text nodes in full,
    // so this is the verbatim sentence and not a substring of a longer one —
    // the aria-hidden `[!]` marker beside it is an element and is not counted.
    expect(within(note).getByText(BEACHED_SENTENCE)).toBe(note);
    expect(note.textContent).toContain(beachedCopy());

    // Disabled, and the reason is stated in TEXT rather than by appearance.
    const input = screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute('aria-describedby')).toContain(note.id);
    // Reconnect stands in Send's slot: no Send is rendered for a beached Pod.
    expect(screen.getByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeDefined();
    expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();

    // Nothing was opened or reconnected to learn this: the status came from
    // the reply.
    expect(api.calls.podOpen).toEqual([]);
    expect(api.calls.podReconnect).toEqual([]);
  });

  // The three open members of `PodStatus`. `'closed'` has its own sentence,
  // pinned in the describe below, and `'beached'` is the test above.
  for (const status of ['idle', 'running', 'waiting'] as const) {
    it(`is absent, with an enabled composer, for a Pod main reported as ${status}`, async () => {
      const api = apiWithStatus(status);
      mountWorkspace(api);

      await screen.findByTestId(testId(TEST_IDS.podTab, 'pod-1'));
      await waitFor(() => {
        expect(screen.queryByTestId('composer-disabled-note')).toBeNull();
      });
      expect(screen.queryByText(BEACHED_SENTENCE)).toBeNull();
      expect(screen.queryByText(CLOSED_SENTENCE)).toBeNull();

      const input = screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;
      expect(input.readOnly).toBe(false);

      // Nothing is opened just by showing a live Pod: this is the HMR case.
      expect(api.calls.podOpen).toEqual([]);
    });
  }
});

describe('the composer sentence for a Pod that is closed', () => {
  it('is the contract copy word for word, the composer agrees with it, and it is shown verbatim for a Pod main reported as closed', async () => {
    // Pinned twice: the words, and the composer's own declaration of them.
    expect(closedCopy()).toBe(CLOSED_SENTENCE);

    const api = apiWithStatus('closed');
    mountWorkspace(api);

    const note = await screen.findByTestId('composer-disabled-note');
    // `getByText` with a string matches an element's OWN text nodes in full,
    // so this is the verbatim sentence; the aria-hidden `[!]` marker beside it
    // is an element and is not counted.
    expect(within(note).getByText(CLOSED_SENTENCE)).toBe(note);
    expect(note.textContent).toContain(closedCopy());

    // Disabled, and the reason is stated in TEXT rather than by appearance.
    const input = screen.getByTestId(TEST_IDS.composerInput) as HTMLTextAreaElement;
    expect(input.readOnly).toBe(true);
    expect(input.getAttribute('aria-describedby')).toContain(note.id);
    // Start or Resume stands in Send's slot: no Send is rendered for a closed
    // Pod.
    expect(screen.getByTestId(COMPOSER_START_TEST_ID)).toBeDefined();
    expect(screen.queryByTestId(TEST_IDS.composerSend)).toBeNull();

    // Nothing was opened or reconnected to learn this: the status came from
    // the reply.
    expect(api.calls.podOpen).toEqual([]);
    expect(api.calls.podReconnect).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// The copy this session added, pinned verbatim
// ---------------------------------------------------------------------------

/**
 * USER-VISIBLE STRINGS, AND WHY EACH IS PINNED AS WORDS.
 *
 * Each sentence and filter label is asserted TWICE: once against a literal
 * typed out here, so the WORDS are fixed and a rewording is a test failure
 * rather than silent drift; and once against the constant the app renders
 * from, so the app and its own declaration cannot drift apart while agreeing
 * with each other. A single comparison against the imported constant would be
 * a tautology — it would pass whatever the sentence became. The control names
 * are the exception: they are asserted against the literal only, by
 * accessible name and text, because this file imports no app constant for
 * them.
 */

/**
 * `pods.delete` has always removed the Pod's transcript history and no dialog
 * has ever said so. This is that sentence.
 */
const DELETE_HISTORY_SENTENCE = "This Pod's transcript history is removed permanently.";

/**
 * The beached Pod's way back: the composer's Reconnect control, by its
 * accessible name. A Pod that simply is not running has no such control —
 * its way back is the Start or Resume control named below.
 */
const RECONNECT_NAME = 'Reconnect';

/**
 * A closed Pod's way back: the composer's Start or Resume control, by its
 * accessible name. `Start` for a Pod with no stored session id, `Resume` for
 * one with a session to resume.
 */
const START_NAME = 'Start';
const RESUME_NAME = 'Resume';

/**
 * The filter toggle's name, WITH THE COUNT IN WORDS.
 *
 * "Hidden" as a bare label leaves a user unable to tell an empty lane from a
 * filtered one, and a count that exists only as a visual badge is not
 * available to a screen reader at all.
 */
const FILTER_SHOW_TWO = 'Show 2 hidden system events';
const FILTER_HIDE_TWO = 'Hide 2 system events';
/** With nothing to hide the button still renders, and drops the count. */
const FILTER_SHOW_NONE = 'Show system events';

/**
 * THE SINGULAR, WHICH IS THE CASE THIS FILE DID NOT COVER AND THE DEFECT LIVED
 * IN (`contracts/transcript-filter-amendment.ts` section 3).
 *
 * Every constant above is n === 2 or n === 0, and a label built as
 * `Show ${n} hidden system events` renders all three of them correctly while
 * saying "Show 1 hidden system events" at one. The three constants above would
 * therefore have passed unchanged through the defect for as long as it lived,
 * which is what makes these two additions the whole point of touching this
 * file rather than an ornament on it.
 *
 * `LaneRail.tsx`'s `finishedLabel` is the local precedent that already gets
 * the same construction right, and it is pinned in `panes.e2e.test.tsx` at
 * both one and two for the same reason.
 */
const FILTER_SHOW_ONE = 'Show 1 hidden system event';
const FILTER_HIDE_ONE = 'Hide 1 system event';

const DELETABLE: Pod = makeStubPod({
  id: 'pod-doomed',
  title: 'Doomed',
  status: 'closed',
  ccSessionId: 'cc-session-doomed',
});

const BEACHED_POD: Pod = makeStubPod({ id: 'pod-beached', title: 'Beached', tabOrder: 0, status: 'beached' });
const CLOSED_POD: Pod = makeStubPod({
  id: 'pod-closed',
  title: 'Closed',
  tabOrder: 1,
  status: 'closed',
  ccSessionId: null,
});
const RESUMABLE_POD: Pod = makeStubPod({
  id: 'pod-resumable',
  title: 'Resumable',
  tabOrder: 2,
  status: 'closed',
  ccSessionId: 'cc-session-resumable',
});

function listing(pods: Pod[]): StubOrcastrateApi {
  return stubOrcastrateApi({ pods: { list: async () => ({ ok: true, value: pods }) } });
}

describe('the delete confirmation', () => {
  it('says the transcript history is removed permanently, word for word', async () => {
    const user = userEvent.setup();
    mountWorkspace(listing([DELETABLE]));

    await user.click(await screen.findByTestId(testId(POD_TAB_DELETE_TEST_ID, DELETABLE.id)));
    const dialog = await screen.findByTestId(DELETE_POD_TEST_IDS.dialog);

    // `getByText` with a string matches an element's OWN text in full, so this
    // is the verbatim sentence and not a substring of a longer one.
    const sentence = within(dialog).getByText(DELETE_HISTORY_SENTENCE);
    expect(sentence.textContent).toBe(DELETE_HISTORY_SENTENCE);
    // ...and the dialog's own declaration says the same thing.
    expect(DELETE_POD_COPY.historyWarning).toBe(DELETE_HISTORY_SENTENCE);
    // The dialog POINTS at it: the sentence is the description a screen reader
    // is given, not a paragraph a sighted reader may or may not scan.
    expect(dialog.getAttribute('aria-describedby')).toBe(sentence.getAttribute('id'));
  });
});

describe('the way back for a Pod with no process', () => {
  it("offers Reconnect, by name, in a beached Pod's composer, and its Start control and no Reconnect in a closed one's", async () => {
    const user = userEvent.setup();
    mountWorkspace(listing([BEACHED_POD, CLOSED_POD]));

    // The beached Pod is leftmost and active first.
    await screen.findByTestId(testId(TEST_IDS.podTab, BEACHED_POD.id));
    const control = await screen.findByTestId(COMPOSER_RECONNECT_TEST_ID);
    expect(screen.getByRole('button', { name: RECONNECT_NAME })).toBe(control);
    expect(control.textContent).toBe(RECONNECT_NAME);
    expect(screen.queryByTestId(COMPOSER_START_TEST_ID)).toBeNull();

    // Two not-open Pods in ONE reply: the closed one offers Start, and no
    // Reconnect.
    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, CLOSED_POD.id)));
    const start = await screen.findByTestId(COMPOSER_START_TEST_ID);
    expect(screen.getByRole('button', { name: START_NAME })).toBe(start);
    expect(screen.queryByTestId(COMPOSER_RECONNECT_TEST_ID)).toBeNull();
    expect(screen.queryByRole('button', { name: RECONNECT_NAME })).toBeNull();
  });

  it('names the closed Pod\'s control Start with no session id and Resume with one, by accessible name', async () => {
    const user = userEvent.setup();
    mountWorkspace(listing([CLOSED_POD, RESUMABLE_POD]));
    expect(CLOSED_POD.ccSessionId).toBeNull();
    expect(typeof RESUMABLE_POD.ccSessionId).toBe('string');

    // The Pod with no session id is leftmost and active first.
    await screen.findByTestId(testId(TEST_IDS.podTab, CLOSED_POD.id));
    const start = await screen.findByTestId(COMPOSER_START_TEST_ID);
    expect(screen.getByRole('button', { name: START_NAME })).toBe(start);
    expect(start.textContent).toBe(START_NAME);
    expect(screen.queryByRole('button', { name: RESUME_NAME })).toBeNull();

    await user.click(screen.getByTestId(testId(TEST_IDS.podTab, RESUMABLE_POD.id)));
    await waitFor(() => {
      expect(screen.getByTestId(COMPOSER_START_TEST_ID).textContent).toBe(RESUME_NAME);
    });
    expect(screen.getByRole('button', { name: RESUME_NAME })).toBe(
      screen.getByTestId(COMPOSER_START_TEST_ID),
    );
    expect(screen.queryByRole('button', { name: START_NAME })).toBeNull();
  });
});

function systemEvent(seq: Seq, subtype: string): NormalizedEvent {
  return {
    id: seq,
    podId: BRAVO_ID,
    laneId: MATRIARCH_ID,
    seq,
    type: 'system',
    payload: { type: 'system', subtype, data: { note: subtype } },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

/** A visible companion, so the pane renders its transcript and not its empty copy. */
function assistantSays(seq: Seq, text: string): NormalizedEvent {
  return {
    id: seq,
    podId: BRAVO_ID,
    laneId: MATRIARCH_ID,
    seq,
    type: 'assistant_text',
    payload: { type: 'assistant_text', text },
    createdAt: '2026-01-01T00:01:00.000Z',
  };
}

describe('the transcript filter toggle', () => {
  it('states the count it is hiding, in words, in both modes and when there is nothing to hide', async () => {
    const user = userEvent.setup();
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [POD_BRAVO] }) },
      lanes: { list: async () => ({ ok: true, value: [MATRIARCH] }) },
    });
    mountWorkspace(api);

    const primary = await screen.findByTestId(TEST_IDS.transcriptPrimary);
    const toggle = within(primary).getByTestId(
      testId(TRANSCRIPT_FILTER_TEST_IDS.transcriptFilter, 'primary'),
    );

    // ALWAYS PRESENT, and never disabled: an affordance that appears only when
    // it has work to do is one a user never learns exists.
    expect(toggle.getAttribute('aria-label')).toBe(FILTER_SHOW_NONE);
    expect(toggle.hasAttribute('disabled')).toBe(false);
    expect(
      within(primary).queryByTestId(TRANSCRIPT_FILTER_TEST_IDS.transcriptFilterCount),
    ).toBeNull();

    act(() => {
      api.emit.podEvent({
        podId: BRAVO_ID,
        events: [systemEvent(1, 'hook_started'), systemEvent(2, 'hook_progress')],
      });
    });

    expect(toggle.getAttribute('aria-label')).toBe(FILTER_SHOW_TWO);
    await user.click(toggle);
    expect(toggle.getAttribute('aria-label')).toBe(FILTER_HIDE_TWO);

    // ...and the producer says the same three things.
    expect(filterToggleLabel('conversation', 0)).toBe(FILTER_SHOW_NONE);
    expect(filterToggleLabel('conversation', 2)).toBe(FILTER_SHOW_TWO);
    expect(filterToggleLabel('everything', 2)).toBe(FILTER_HIDE_TWO);
  });

  it('is singular at exactly one hidden event, in both modes', async () => {
    const user = userEvent.setup();
    const api = stubOrcastrateApi({
      pods: { list: async () => ({ ok: true, value: [POD_BRAVO] }) },
      lanes: { list: async () => ({ ok: true, value: [MATRIARCH] }) },
    });
    mountWorkspace(api);

    const primary = await screen.findByTestId(TEST_IDS.transcriptPrimary);

    /*
     * A REAL ONE-HIDDEN-EVENT STREAM. The visible event is pushed alongside
     * the hidden one deliberately: with only the system event in the lane the
     * pane renders its filtered-empty copy instead of the transcript, which is
     * a different code path carrying its own copy of this phrase, and the
     * count would then be one for a reason this test did not arrange.
     */
    act(() => {
      api.emit.podEvent({
        podId: BRAVO_ID,
        events: [systemEvent(1, 'hook_started'), assistantSays(2, 'and one visible reply')],
      });
    });

    /*
     * Asserted through `getByRole('button', { name })`, which is what a
     * keyboard user actually resolves the control by — strictly stronger than
     * reading `aria-label` off a node found by test id, because it fails if
     * the element stops being a button or the name stops being reachable.
     */
    const collapsed = within(primary).getByRole('button', { name: FILTER_SHOW_ONE });
    expect(collapsed.getAttribute('aria-pressed')).toBe('false');
    // The count badge agrees, so "1" is really one and not a rounded label.
    expect(
      within(primary).getByTestId(TRANSCRIPT_FILTER_TEST_IDS.transcriptFilterCount).textContent,
    ).toBe('1');

    await user.click(collapsed);

    const expanded = within(primary).getByRole('button', { name: FILTER_HIDE_ONE });
    expect(expanded).toBe(collapsed);
    expect(expanded.getAttribute('aria-pressed')).toBe('true');
    // The event it was hiding is now on screen: the name is about something.
    expect(within(primary).getByTestId('transcript-event:1').getAttribute('data-event-type')).toBe(
      'system',
    );

    // ...and the producer says the same two things, so the app and its own
    // declaration cannot drift apart while agreeing with each other.
    expect(filterToggleLabel('conversation', 1)).toBe(FILTER_SHOW_ONE);
    expect(filterToggleLabel('everything', 1)).toBe(FILTER_HIDE_ONE);
  });
});
