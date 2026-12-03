import { useId, type CSSProperties, type DragEvent, type JSX, type KeyboardEvent } from 'react';

import type { PodTabVm } from '../contracts/renderer-state';
import { BYPASS_PERMISSIONS_WARNING, TEST_IDS } from '../contracts/renderer-view';
import { statusToken, testId } from '../shell/contract-runtime';
import a11y from '../shell/a11y.module.css';
import { forkControlFor } from './fork-control';
import { POD_STATUS_LABEL } from './pod-status';
import styles from './PodBar.module.css';

/*
 * The two icon glyphs. This app draws its icons as characters — `+` on New
 * Pod, `−` on a removed env row, `BYPASS` on the bypass chip — and has no SVG
 * anywhere, so a glyph is the convention rather than a shortcut. Each rides in
 * an `aria-hidden` span with a `data-icon` attribute: the name is what a screen
 * reader gets, `data-icon` is what a test asserts the SHAPE by, and neither is
 * a colour.
 */
const CROSS = '×';
const FORK = '⑂';

/**
 * The DELETE control: `pod-tab-delete:<podId>`. Present for EVERY Pod, in
 * every status, a running one included: deleting a Pod with a live process
 * stops that process first, and the confirmation dialog stands between this
 * control and the delete.
 *
 * NOT in the frozen `TEST_IDS`, deliberately. That object's own note allows an
 * id a component adds for its internal use as long as it does not collide, and
 * `pod-tab-delete` collides with nothing (`pod-tab:` and `pod-tab-permission:`
 * / `pod-tab-bypass:` are all anchored on their own colon).
 */
export const POD_TAB_DELETE_TEST_ID = 'pod-tab-delete';

/**
 * The FORK control: `pod-tab-fork:<podId>`. Present for EVERY Pod, in every
 * status. When the Pod cannot be forked it is `aria-disabled` — never
 * `disabled` — so a keyboard user can still land on it and hear why.
 */
export const POD_TAB_FORK_TEST_ID = 'pod-tab-fork';

export interface PodTabProps {
  tab: PodTabVm;
  index: number;
  total: number;
  dragging: boolean;
  dropTarget: boolean;
  /**
   * The tab's ancestry sentence (`forkAncestryFor`), or null for a Pod that
   * was never forked. Computed by the bar from the current list, because the
   * parent's title belongs to a different tab.
   */
  ancestry: string | null;
  /** A fork of THIS Pod is in flight. The Fork control reports busy. */
  forking: boolean;
  /** Fork the Pod. Called only when the Pod is eligible and not already forking. */
  onFork(): void;
  onSelect(): void;
  /**
   * Opens the DELETE CONFIRMATION. It does not delete anything — no component
   * below `PodsChrome` reaches `deletePod`, and the confirmation is the only
   * route to it.
   */
  onDelete(): void;
  /** Keyboard reorder. `delta` is -1 or +1; the bar clamps. */
  onMove(delta: number): void;
  /** Roving focus between tabs, for the unmodified arrow keys. */
  onFocusSibling(delta: number): void;
  onDragStart(): void;
  onDragEnter(): void;
  onDrop(): void;
  onDragEnd(): void;
}

/**
 * One Pod bar tab.
 *
 * The tab itself is the `<button>` that selects the Pod, so it is the element
 * that carries `pod-tab:<podId>`; the fork and delete controls are siblings
 * rather than buttons nested inside a button.
 *
 * NO CONTROL HERE STARTS, STOPS OR RECONNECTS THE POD. Sending a message
 * starts a closed Pod, `/exit` in the composer stops an open one, and a
 * beached Pod's Reconnect sits in the composer's beached note. The tab offers
 * the same two controls in every status.
 */
export function PodTab({
  tab,
  index,
  total,
  dragging,
  dropTarget,
  ancestry,
  forking,
  onFork,
  onSelect,
  onDelete,
  onMove,
  onFocusSibling,
  onDragStart,
  onDragEnter,
  onDrop,
  onDragEnd,
}: PodTabProps): JSX.Element {
  const { pod, active, opened, status, awaitingPermission, pendingPermissionCount, unreadEventCount } =
    tab;
  const bypass = pod.permissionMode === 'bypassPermissions';

  const fork = forkControlFor(pod);
  const forkAvailable = fork.eligibility === 'eligible' && !forking;

  const ancestryId = useId();
  const forkReasonId = useId();

  const itemClass = [
    styles.tabItem,
    active ? styles.tabItemActive : '',
    dragging ? styles.tabItemDragging : '',
    dropTarget ? styles.tabItemDropTarget : '',
  ]
    .filter(Boolean)
    .join(' ');

  const tabClass = [styles.tab, active ? styles.tabActive : '', opened ? '' : styles.tabClosed]
    .filter(Boolean)
    .join(' ');

  // A genuinely dynamic value a static class cannot carry: the status hue is
  // chosen by `statusToken(status)` at render time (frozen `renderer-theme.ts`).
  const dotStyle = { '--pod-status-color': `var(${statusToken(status)})` } as CSSProperties;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    const reorder = event.ctrlKey || event.metaKey;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (reorder) onMove(-1);
      else onFocusSibling(-1);
      return;
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (reorder) onMove(1);
      else onFocusSibling(1);
    }
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>): void {
    // Without this the browser refuses the drop.
    event.preventDefault();
  }

  return (
    <li className={itemClass}>
      <button
        aria-current={active ? 'true' : undefined}
        aria-describedby={ancestry === null ? undefined : ancestryId}
        aria-keyshortcuts="Control+ArrowLeft Control+ArrowRight"
        className={tabClass}
        data-pod-tab-index={index}
        data-testid={testId(TEST_IDS.podTab, pod.id)}
        draggable
        onClick={onSelect}
        onDragEnd={onDragEnd}
        onDragEnter={onDragEnter}
        onDragOver={handleDragOver}
        onDragStart={onDragStart}
        onDrop={onDrop}
        onKeyDown={handleKeyDown}
        // The ancestry sentence, shown on hover as well as described: a fork's
        // tab says where it came from to a pointer user and a screen reader.
        title={ancestry ?? undefined}
        type="button"
      >
        {/*
          ONE MARK, NOT TWO. This dot used to have a separate working indicator
          beside it, mounted for `'running'` alone. Two adjacent marks for one
          state read as two states, so the dot absorbed the motion: the pulse is
          a `@keyframes` in `PodBar.module.css` keyed to
          `.statusDot[data-status='running']`, and it rides the attribute this
          element ALREADY carries.

          Nothing is added here to drive it — no prop, no class read from
          script, no test id, no accessible name, no text. The component stays
          presentational: it takes data and nothing else, and the stylesheet
          derives the motion from the status the tab was already telling it.

          The motion stays the THIRD carrier of meaning, after the status word
          and the dot's SHAPE: the `srOnly` sentence below still opens with
          `POD_STATUS_LABEL[status]`, and `prefers-reduced-motion: reduce`
          stops the pulse without taking the dot away.

          `'running'` alone animates, and NOT `'waiting'`. That state means the
          Pod is blocked on the USER; it already carries the busiest dot shape
          in the set plus the permission badge, and animating there would tell
          the user to wait for a machine that is waiting for them.
        */}
        <span className={styles.statusDot} data-status={status} style={dotStyle} />
        <span className={a11y.srOnly}>
          {`${POD_STATUS_LABEL[status]}.${opened ? '' : ' Not opened.'} Pod ${index + 1} of ${total}.`}
        </span>
        <span className={styles.title}>{pod.title}</span>

        {awaitingPermission ? (
          <span
            aria-label={`Waiting for your permission decision: ${String(pendingPermissionCount)} pending`}
            className={styles.permissionBadge}
            data-testid={testId(TEST_IDS.podTabPermissionBadge, pod.id)}
            role="img"
          >
            <span className={a11y.srOnly}>
              {`Waiting for your permission decision: ${String(pendingPermissionCount)} pending`}
            </span>
          </span>
        ) : null}

        {bypass ? (
          <span
            aria-label={BYPASS_PERMISSIONS_WARNING}
            className={styles.bypassBadge}
            data-testid={testId(TEST_IDS.podTabBypassBadge, pod.id)}
            role="img"
            title={BYPASS_PERMISSIONS_WARNING}
          >
            <span className={a11y.srOnly}>{BYPASS_PERMISSIONS_WARNING}</span>
          </span>
        ) : null}

        {unreadEventCount > 0 ? (
          <span className={styles.unread}>
            {unreadEventCount}
            <span className={a11y.srOnly}> unread events</span>
          </span>
        ) : null}
      </button>

      {/*
        THE FORK CONTROL, present for every Pod. When the Pod cannot be forked
        it is `aria-disabled`, NOT `disabled`: a disabled button leaves the tab
        order, and the reason it states would then be unreachable by keyboard.
        It stays focusable and says why, and activating it does nothing.

        Whether the Pod CAN be forked is `forkEligibility`'s verdict, read
        through `forkControlFor` — the same function main answers CONFLICT
        from — and never a status comparison here.
      */}
      <button
        aria-busy={forking ? 'true' : undefined}
        aria-describedby={fork.reason === null ? undefined : forkReasonId}
        aria-disabled={fork.eligibility === 'eligible' ? undefined : 'true'}
        aria-label={fork.accessibleName}
        className={styles.forkControl}
        data-eligibility={fork.eligibility}
        data-testid={testId(POD_TAB_FORK_TEST_ID, pod.id)}
        onClick={() => {
          if (forkAvailable) onFork();
        }}
        title={fork.reason ?? undefined}
        type="button"
      >
        <span aria-hidden="true" data-icon="fork">
          {FORK}
        </span>
      </button>
      {fork.reason === null ? null : (
        <span hidden id={forkReasonId}>
          {fork.reason}
        </span>
      )}
      {ancestry === null ? null : (
        <span hidden id={ancestryId}>
          {ancestry}
        </span>
      )}

      <button
        // Red, AND its own icon shape, AND its own name. Colour is never the
        // only carrier: a user who cannot see that this is red still reads
        // "Delete Alpha" and still sees a glyph that is not the fork control's.
        aria-label={`Delete ${pod.title}`}
        className={styles.deleteControl}
        data-testid={testId(POD_TAB_DELETE_TEST_ID, pod.id)}
        onClick={onDelete}
        type="button"
      >
        <span aria-hidden="true" data-icon="delete">
          {CROSS}
        </span>
      </button>
    </li>
  );
}
