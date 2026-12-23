import { memo, type ReactNode } from 'react';

import {
  CONVERSATION_CLEARED_DIVIDER,
  CONVERSATION_CLEARED_SUBTYPE,
  CONVERSATION_COMPACTED_DIVIDER,
  CONVERSATION_COMPACTED_SUBTYPE,
  type ConversationBoundarySubtype,
} from '@shared/conversation-boundary';
import type { EventPayload, Lane, LaneId, NormalizedEvent } from '@shared/contracts/events';
import {
  INFORMATIONAL_LEVEL_LABELS,
  type InformationalLevel,
} from '@shared/informational-banner';
import { STARTUP_RECONCILIATION_REASON } from '@shared/startup-reconciliation-notice';

import { TEST_IDS } from '../contracts/renderer-view';
import { LANE_STATUS_LABEL } from '../lanes/lane-status';
import { testId } from '../shell/contract-runtime';
import { DispatchCard, dispatchedLaneIdOf } from './DispatchCard';
import { ToolDisclosure } from './ToolDisclosure';
import styles from './Transcript.module.css';
import { bashExitCode } from './bash-exit';
import { summarizeToolCall, toolResultCharCount, toolResultSizeLabel } from './tool-summary';
import {
  conversationBoundaryOf,
  informationalBannerOf,
  isStartupReconciliationNotice,
} from './transcript-filter';
import { turnRoleOf } from './turn-role';

/** Verbatim, display-only rendering of an opaque SDK value. Never interpreted. */
function preview(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2) ?? String(value);
  } catch {
    return String(value);
  }
}

function Labelled({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <>
      <span className={styles.eventLabel}>{label}</span>
      {children}
    </>
  );
}

/**
 * EXACT TEXT of the second line under a banner whose stored `data` carries
 * `prevent_continuation: true`: the CLI stopped after that message, and this
 * says so in words.
 */
const BANNER_STOPPED_NOTE = 'Claude Code stopped after this message.';

/** EXACT TEXT of the label on the startup-reconciliation notice's row. */
const RESTART_NOTICE_LABEL = 'Restart notice';

/**
 * The sentence a startup-reconciliation notice's row shows: the stored
 * `data.reason` when `data` is an object whose `reason` is a string, and the
 * shared sentence otherwise. Any other shape is a state, not a defect, so it
 * falls back rather than throwing.
 */
function restartNoticeReason(data: unknown): string {
  if (typeof data !== 'object' || data === null) return STARTUP_RECONCILIATION_REASON;
  const reason: unknown = (data as { reason?: unknown }).reason;
  return typeof reason === 'string' ? reason : STARTUP_RECONCILIATION_REASON;
}

const DIVIDER_COPY: Record<ConversationBoundarySubtype, string> = {
  [CONVERSATION_CLEARED_SUBTYPE]: CONVERSATION_CLEARED_DIVIDER,
  [CONVERSATION_COMPACTED_SUBTYPE]: CONVERSATION_COMPACTED_DIVIDER,
};

/**
 * Where /clear or /compact reset the conversation: a rule and a line of copy.
 *
 * THE COPY IS A SIBLING OF THE SEPARATOR, NEVER ITS CHILD. ARIA treats a
 * separator's children as presentational, so text placed inside it may never be
 * announced. The `<hr>` carries the separator role; the words beside it carry
 * the meaning, as text, so neither the rule's colour nor its presence is the
 * only signal.
 */
function ConversationDivider({ boundary }: { boundary: ConversationBoundarySubtype }) {
  return (
    <div className={styles.boundary}>
      <p className={styles.boundaryText}>{DIVIDER_COPY[boundary]}</p>
      <hr className={styles.boundaryRule} />
    </div>
  );
}

/**
 * Every member of the frozen `EventType` union renders. The switch is
 * exhaustive over the payload discriminant and ends in a `never` assignment,
 * so adding a thirteenth payload to the contract breaks `typecheck:web` here
 * instead of silently dropping events on the floor.
 */
function EventBody({
  payload,
  resultToolName,
}: {
  payload: EventPayload;
  resultToolName: string | undefined;
}) {
  switch (payload.type) {
    case 'user_message':
      return (
        <Labelled label="You">
          <p className={styles.eventText}>{payload.text}</p>
        </Labelled>
      );

    case 'assistant_text':
      return (
        <Labelled label="Claude">
          <p className={styles.eventText}>{payload.text}</p>
        </Labelled>
      );

    case 'thinking':
      return (
        <Labelled label="Thinking">
          <p className={`${styles.eventText} ${styles.muted}`}>{payload.text}</p>
        </Labelled>
      );

    // COMPACT, NOT GONE. The one-line summary replaces the JSON dump on the
    // page; the disclosure brings back EXACTLY what the `<pre>` showed before,
    // through the same `preview()` path, verbatim and display-only.
    case 'tool_use':
      return (
        <Labelled label="Tool">
          <ToolDisclosure
            showLabel="Show tool input"
            hideLabel="Hide tool input"
            summary={summarizeToolCall(payload.name, payload.input)}
            renderBody={() => preview(payload.input)}
          />
        </Labelled>
      );

    // The `└` and the indent belong to THIS row, not to a merged call-and-result
    // row: `tool_use` and `tool_result` are two events with two `seq` values and
    // they are frequently not adjacent. The glyph makes the result READ as
    // attached to the call above it without the two rows becoming one, and when
    // the call is not on screen the result still renders, still legible.
    case 'tool_result': {
      const size = toolResultSizeLabel(toolResultCharCount(payload.content));
      // THREE LABELS, each in words, where a reader who cannot see colour still
      // meets them:
      //  - "Tool result" — not an error. Collapsed.
      //  - "Tool result (exit N)" — a Bash command that exited non-zero (see
      //    `bashExitCode`). The SDK flags it `isError`, but the command ran and
      //    its exit status is its ordinary outcome, so it renders like a
      //    success: collapsed, no failure styling, N stated in the label.
      //  - "Tool result (error)" — every other `isError` result, including one
      //    whose call is not loaded. Expanded, with failure styling.
      // The disclosure's NAME is the same in all three on purpose: it states
      // the action and the size, and the label carries the outcome.
      const exitCode = bashExitCode(payload, resultToolName);
      const failed = payload.isError && exitCode === null;
      const label =
        exitCode !== null
          ? `Tool result (exit ${exitCode})`
          : failed
            ? 'Tool result (error)'
            : 'Tool result';
      return (
        <Labelled label={label}>
          <ToolDisclosure
            attached
            expandedInitially={failed}
            showLabel={`Show tool result (${size})`}
            hideLabel={`Hide tool result (${size})`}
            summary={size}
            bodyClassName={failed ? styles.failed : undefined}
            renderBody={() => preview(payload.content)}
          />
        </Labelled>
      );
    }

    case 'lane_opened':
      return (
        <Labelled label="Lane opened">
          <p className={styles.eventText}>
            {payload.lane.subagentType ?? 'matriarch'}
            {payload.lane.description === null ? '' : ` — ${payload.lane.description}`}
          </p>
        </Labelled>
      );

    case 'lane_closed':
      return (
        <Labelled label="Lane closed">
          <p className={styles.eventText}>
            <span className={styles.status} data-status={payload.status}>
              <span className={styles.dot} aria-hidden="true" />
              {LANE_STATUS_LABEL[payload.status]}
            </span>
          </p>
        </Labelled>
      );

    case 'permission_request':
      return (
        <Labelled label="Permission requested">
          <p className={styles.eventText}>{payload.toolName}</p>
          <pre className={styles.eventCode}>{preview(payload.input)}</pre>
        </Labelled>
      );

    case 'permission_decision':
      return (
        <Labelled label="Permission decision">
          <p className={styles.eventText}>
            {payload.decision}
            {payload.reason === undefined ? '' : ` — ${payload.reason}`}
          </p>
        </Labelled>
      );

    case 'system': {
      // An informational banner the lane router marked is a LABELLED ROW, not a
      // system line, and it is asked FIRST: its subtype carrier answers over a
      // boundary marker on the data carrier. Decided by the filter's own
      // predicate, so the row the default mode keeps is exactly the row drawn
      // as a banner. The level is carried in words by the label and only
      // secondarily by colour; the content is a text child, never parsed as
      // markup, and no level announces itself as an alert. A banner the CLI
      // stopped after (`banner.stopped`) gets a second, muted line under the
      // content saying so, at every level: never the warning colour and never
      // an alert.
      const banner = informationalBannerOf(payload);
      if (banner !== null) {
        // Typed by the level union, so an added or removed level fails to
        // compile here. A suggestion keeps the primary text colour.
        const levelClass: Readonly<Record<InformationalLevel, string | undefined>> = {
          notice: styles.muted,
          suggestion: undefined,
          warning: styles.bannerWarning,
        };
        const override = levelClass[banner.level];
        return (
          <Labelled label={INFORMATIONAL_LEVEL_LABELS[banner.level]}>
            <p
              className={
                override === undefined ? styles.eventText : `${styles.eventText} ${override}`
              }
            >
              {banner.content}
            </p>
            {banner.stopped ? (
              <p className={`${styles.eventText} ${styles.muted}`}>{BANNER_STOPPED_NOTE}</p>
            ) : null}
          </Labelled>
        );
      }
      // A conversation boundary the lane router marked is a DIVIDER, not a
      // system line. Decided by the filter's own predicate, so the row that
      // the default mode keeps is exactly the row drawn as a divider.
      const boundary = conversationBoundaryOf(payload);
      if (boundary !== null) return <ConversationDivider boundary={boundary} />;
      // The boot sweep's startup-reconciliation notice is a LABELLED ROW in
      // plain words, not a system line: the label and the reason sentence, and
      // never the stored data, so no JSON and no lane id. Decided by the
      // filter's own predicate, so the row both modes keep is exactly the row
      // drawn here, on either marker carrier. The row is cosmetic and this
      // renderer has no error boundary, so a missing or non-string reason falls
      // back to the shared sentence and never throws.
      if (isStartupReconciliationNotice(payload)) {
        return (
          <Labelled label={RESTART_NOTICE_LABEL}>
            <p className={styles.eventText}>{restartNoticeReason(payload.data)}</p>
          </Labelled>
        );
      }
      return (
        <Labelled label={`System: ${payload.subtype}`}>
          <pre className={styles.eventCode}>{preview(payload.data)}</pre>
        </Labelled>
      );
    }

    case 'error':
      // Spec 8: a Beached process carries its exit code, and the code is the
      // one detail that tells the user whether it crashed or was killed. Shown
      // when present, omitted when null or absent — never printed as
      // "undefined".
      return (
        <Labelled label="Error">
          <p className={`${styles.eventText} ${styles.failed}`} role="alert">
            {payload.message}
          </p>
          {payload.exitCode === undefined || payload.exitCode === null ? null : (
            <p className={styles.eventMeta}>Exit code {payload.exitCode}</p>
          )}
        </Labelled>
      );

    case 'malformed':
      // Spec 8: the raw line is SHOWN, not skipped. An unparseable line that
      // vanishes from the transcript is indistinguishable from a line that was
      // never sent, which is exactly the failure this event type exists to
      // make visible.
      return (
        <Labelled label="Unparseable stream line">
          <pre className={`${styles.eventCode} ${styles.failed}`} data-raw-line="true">
            {payload.rawLine}
          </pre>
          <p className={styles.eventMeta}>{payload.parseError}</p>
        </Labelled>
      );

    default: {
      const exhaustive: never = payload;
      return <pre className={styles.eventCode}>{preview(exhaustive)}</pre>;
    }
  }
}

export interface TranscriptEventItemProps {
  event: NormalizedEvent;
  /**
   * Lanes this event's dispatch opened, when it is a dispatch. `undefined` for
   * every other event, which keeps `memo` effective: a non-dispatch item's
   * props are referentially identical across re-renders.
   */
  dispatchLanes?: Lane[];
  /**
   * For a `tool_result`, the name on the `tool_use` with the same `toolUseId`
   * among the pane's loaded events; `undefined` when that call is not loaded,
   * and for every other event. A string, never an object, so `memo` stays
   * effective.
   */
  resultToolName?: string;
  onJumpToLane(laneId: LaneId): void;
  /*
   * THE WINDOWED PATH'S THREE ROW PROPS, all `undefined` on the unwindowed
   * path, where the row renders with no `data-index`, no `style` and no ref, so
   * its markup is exactly what it was before windowing existed. Flat numbers
   * and one stable callback rather than an object, so `memo` stays effective.
   */
  /** The row's index in the pane's rendered events, as the windowed layout's index attribute. */
  windowIndex?: number;
  /** The row's top, in px from the events list's top edge, from the windowed layout. */
  windowStart?: number;
  /** The windowed layout's measuring callback, attached as the row's ref. */
  measureElement?: (node: HTMLLIElement | null) => void;
}

function TranscriptEventItemImpl({
  event,
  dispatchLanes,
  resultToolName,
  onJumpToLane,
  windowIndex,
  windowStart,
  measureElement,
}: TranscriptEventItemProps) {
  const isDispatch = dispatchedLaneIdOf(event) !== undefined;

  return (
    <li
      ref={measureElement}
      data-index={windowIndex}
      style={windowStart === undefined ? undefined : { top: `${windowStart}px` }}
      className={styles.event}
      data-testid={testId(TEST_IDS.transcriptEvent, String(event.seq))}
      data-event-type={event.payload.type}
      /*
       * HOW THE ROLE REACHES THE PAGE, channel 1 of 4. This is what CSS keys on
       * and what a test may select by. IT IS NOT AN ACCESSIBILITY CHANNEL and
       * does not count as one: the visible role label ("You", "Claude", …) is
       * the primary carrier for a screen reader and for anyone who cannot
       * distinguish the colours, and it stays real text outside `aria-hidden`.
       */
      data-turn-role={turnRoleOf(event.payload)}
    >
      {isDispatch ? (
        <DispatchCard event={event} lanes={dispatchLanes ?? []} onJumpToLane={onJumpToLane} />
      ) : (
        <EventBody payload={event.payload} resultToolName={resultToolName} />
      )}
    </li>
  );
}

export const TranscriptEventItem = memo(TranscriptEventItemImpl);
