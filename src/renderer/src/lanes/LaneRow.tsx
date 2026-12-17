import { memo } from 'react';
import type { CSSProperties } from 'react';

import type { LaneId } from '@shared/contracts/events';

import type { LaneRowVm } from '../contracts/renderer-state';
import { TEST_IDS, type LaneRailProps } from '../contracts/renderer-view';
import { POD_STATUS_LABEL } from '../pods/pod-status';
import { statusToken, testId } from '../shell/contract-runtime';
import { CalfControls } from './CalfControls';
import { formatElapsed } from './format-elapsed';
import { LANE_STATUS_LABEL } from './lane-status';
import styles from './LaneRail.module.css';

/**
 * The row's inner select button. Not in `TEST_IDS`: the contract lists only the
 * ids that cross a task boundary, and the row container plus the three action
 * ids cover everything T8 drives. This one exists so LaneRail's own tests can
 * click selection without matching the enclosing `<li>`.
 */
export const LANE_ROW_SELECT_TEST_ID = 'lane-row-select';

export interface LaneRowProps {
  row: LaneRowVm;
  onSelect(laneId: LaneId): void;
  onStop: LaneRailProps['onStop'];
  onSteerSend: LaneRailProps['onSteerSend'];
}

/**
 * One lane rail row (spec 5.1): agent type, description, status, elapsed time,
 * and an unread indicator.
 *
 * NO TIMER, NO CLOCK. `elapsedMs` arrives on the view model already computed by
 * the state layer, and this component only formats it. That is what makes a
 * `done` lane's row stop re-rendering: nothing in this subtree schedules work,
 * so with `memo` and an unchanged `row` object React never revisits it.
 *
 * The row is a `<li>` holding a select `<button>` plus sibling action buttons —
 * buttons cannot legally nest, and every affordance has to be keyboard
 * operable, so the click target for selection is a real button rather than a
 * `<li onClick>`.
 *
 * NO PIN CONTROL (`contracts/lane-pin-removal.ts`). The select button below IS
 * the show-in-follower gesture: `onSelect` is wired to `showLane`, which opens
 * or focuses the follower pane. Closing is the follower pane's own
 * `transcript-unpin`. What the row still owes a screen-reader user is WHICH
 * pane its lane is in — `aria-pressed` went with the button, so that marking
 * lives in the select button's accessible name.
 *
 * TEST IDS. `TEST_IDS.laneRow` is documented `lane-row:<laneId>` and is carried
 * by the `<li>`, the element that ENCLOSES the whole row. The two action ids
 * — `laneRowUnread`, `laneRowSteer` — are documented WITHOUT a
 * suffix and are rendered literally, exactly as `TEST_IDS` spells them; the
 * enclosing row disambiguates them, so a suite reaches them with
 * `within(getByTestId('lane-row:<id>'))`. That is the same pattern T7's
 * permission cards use. The inner select button therefore takes an internal id
 * that `TEST_IDS` does not list, which the contract explicitly permits. The
 * Calf controls' ids (`CALF_CONTROL_TEST_IDS`) are bare in the same way.
 *
 * THE CALF CONTROLS. A row draws Stop and Steer if and only if its lane is a
 * Calf, is running, and has an agent id — the three clauses below. Anything
 * else (the Matriarch, a Calf at done, orphaned or stopped, a Calf with no
 * agent id) draws neither, and no form. The controls and the Steer form's
 * draft live in `CalfControls.tsx`, which this row mounts only while its lane
 * qualifies; this file stays a pure function of its props.
 */
function LaneRowImpl({ row, onSelect, onStop, onSteerSend }: LaneRowProps) {
  const { lane } = row;
  const laneId = lane.id;

  const hasCalfControls =
    lane.kind === 'calf' &&
    lane.status === 'running' &&
    lane.agentId !== null;

  return (
    <li
      className={styles.row}
      data-testid={testId(TEST_IDS.laneRow, laneId)}
      data-matriarch={row.isMatriarch ? 'true' : 'false'}
      data-in-primary-pane={row.inPrimaryPane ? 'true' : 'false'}
      data-in-follower-pane={row.inFollowerPane ? 'true' : 'false'}
      data-focused-follower={row.focusedFollower ? 'true' : 'false'}
    >
      <button
        type="button"
        className={styles.rowMain}
        data-testid={testId(LANE_ROW_SELECT_TEST_ID, laneId)}
        aria-current={row.inPrimaryPane || row.inFollowerPane ? 'true' : undefined}
        onClick={() => onSelect(laneId)}
      >
        <span className={styles.agentType}>
          {row.agentType}
          {row.isMatriarch ? <span className={styles.srOnly}> (Matriarch, pinned to top)</span> : null}
          {row.inFollowerPane ? (
            <span className={styles.srOnly}>
              {row.focusedFollower ? ' (shown in the second pane, focused)' : ' (shown in the second pane)'}
            </span>
          ) : null}
        </span>

        {row.unreadEventCount > 0 ? (
          <span
            className={styles.unread}
            data-testid={TEST_IDS.laneRowUnread}
            data-unread-count={row.unreadEventCount}
          >
            <span aria-hidden="true">{row.unreadEventCount}</span>
            <span className={styles.srOnly}>{row.unreadEventCount} unread events</span>
          </span>
        ) : null}

        <span className={styles.description}>
          {row.description === null ? (
            <span className={styles.srOnly}>No description</span>
          ) : (
            row.description
          )}
        </span>

        <span className={styles.meta}>
          {/*
           * ONE MARK (`contracts/status-dot-motion.ts`). The dot below used to
           * sit beside a separate working indicator, so a running lane drew two
           * marks for one fact. The dot absorbed the pulse and the indicator
           * left the row.
           *
           * The markup is unchanged and takes no new prop: the motion is a CSS
           * rule keyed off the `data-status` this span already carries, in the
           * row's own stylesheet, so this row still holds no clock and this
           * component still takes data and nothing else. The dot stays
           * `aria-hidden` and textless — the word beside it is what carries the
           * status; hue is the second carrier and the pulse the third.
           *
           * WHICH VOCABULARY (`contracts/lane-row-pod-status.ts` section 3).
           * ONE span, carrying EXACTLY ONE of two attributes — never both,
           * never neither. The Matriarch's lane is `running` for the Pod's
           * whole life, because `LaneStatus.running` is a LIFETIME flag the
           * schema enforces, so a row keyed off it pulsed forever. When the
           * state layer hands down a `podStatus`, the row reports THAT — the
           * Pod's `running` is an ACTIVITY flag that clears at turn end.
           *
           * The attributes stay mutually exclusive because the two unions
           * collide on the literal `running`, the one word where they
           * disagree. `[data-status]` therefore still selects exactly one
           * element per row and still holds only `LaneStatus` values, so every
           * existing query and every existing hue rule keeps working unedited.
           */}
          {row.podStatus === null ? (
            <span className={styles.status} data-status={row.status}>
              <span className={styles.dot} aria-hidden="true" />
              {LANE_STATUS_LABEL[row.status]}
            </span>
          ) : (
            <span
              className={styles.status}
              data-pod-status={row.podStatus}
              // The hue is REUSED, not duplicated: the same inline custom
              // property the Pod tab already sets, resolving to the same
              // `--oc-status-*` token. No token is recoloured and no new one
              // is introduced.
              style={{ '--pod-status-color': `var(${statusToken(row.podStatus)})` } as CSSProperties}
            >
              <span className={styles.dot} aria-hidden="true" />
              {POD_STATUS_LABEL[row.podStatus]}
            </span>
          )}
          <span>
            <span className={styles.srOnly}>Elapsed </span>
            {formatElapsed(row.elapsedMs)}
          </span>
          {row.awaitingPermission ? (
            <span className={styles.awaiting}>
              <span className={styles.awaitingDot} aria-hidden="true" />
              Awaiting permission
            </span>
          ) : null}
        </span>
      </button>

      {hasCalfControls ? (
        <CalfControls
          laneId={laneId}
          agentType={row.agentType}
          onStop={onStop}
          onSteerSend={onSteerSend}
        />
      ) : null}
    </li>
  );
}

export const LaneRow = memo(LaneRowImpl);
