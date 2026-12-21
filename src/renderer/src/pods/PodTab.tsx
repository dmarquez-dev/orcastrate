import type { CSSProperties, DragEvent, JSX, KeyboardEvent } from 'react';

import type { PermissionMode, PodId } from '@shared/contracts/events';

import type { PodTabVm } from '../contracts/renderer-state';
import {
  BYPASS_PERMISSIONS_WARNING,
  PERMISSION_MODE_OPTIONS,
  POD_TAB_MODE_WORD,
  TEST_IDS,
} from '../contracts/renderer-view';
import { statusToken, testId } from '../shell/contract-runtime';
import a11y from '../shell/a11y.module.css';
import { POD_STATUS_LABEL } from './pod-status';
import styles from './PodBar.module.css';

/*
 * The delete control's icon glyph. This app draws its icons as characters —
 * `+` on New Pod, `−` on a removed env row, `BYPASS` on the bypass chip, the
 * mode's `POD_TAB_MODE_WORD` entry on the mode chip — and has no SVG anywhere,
 * so a glyph is the convention rather than a shortcut. It rides in an
 * `aria-hidden` span with a `data-icon` attribute: the name is what a screen
 * reader gets, `data-icon` is what a test asserts the SHAPE by, and neither is
 * a colour.
 */
const CROSS = '×';

/** The settings control's glyph, drawn the same way as the cross above. */
const GEAR = '⚙';

/**
 * The label of a mode's `PERMISSION_MODE_OPTIONS` entry: the mode chip's
 * accessible name and tooltip. Read from that array, never copied here. Every
 * `PermissionMode` has an entry, so a missing one is a defect and throws.
 */
function permissionModeLabel(mode: PermissionMode): string {
  const option = PERMISSION_MODE_OPTIONS.find((one) => one.mode === mode);
  if (option === undefined) {
    throw new Error(`PERMISSION_MODE_OPTIONS has no entry for the permission mode ${mode}`);
  }
  return option.label;
}

/**
 * The DELETE control: `pod-tab-delete:<podId>`. Present for EVERY Pod, in
 * every status, a running one included: deleting a Pod with a live process
 * stops that process first, and the confirmation dialog stands between this
 * control and the delete.
 *
 * NOT in the frozen `TEST_IDS`, deliberately. That object's own note allows an
 * id a component adds for its internal use as long as it does not collide, and
 * `pod-tab-delete` collides with nothing (`pod-tab:` and `pod-tab-permission:`
 * / `pod-tab-bypass:` / `pod-tab-mode:` are all anchored on their own colon).
 */
export const POD_TAB_DELETE_TEST_ID = 'pod-tab-delete';

/**
 * The SETTINGS control: `pod-tab-settings:<podId>`. Present for every Pod in
 * every status, immediately before Delete. Like the delete id it is local and
 * stays out of `TEST_IDS`; it collides with nothing for the same reason.
 */
export const POD_TAB_SETTINGS_TEST_ID = 'pod-tab-settings';

export interface PodTabProps {
  tab: PodTabVm;
  index: number;
  total: number;
  dragging: boolean;
  dropTarget: boolean;
  onSelect(): void;
  /**
   * Opens the DELETE CONFIRMATION. It does not delete anything — no component
   * below `PodsChrome` reaches `deletePod`, and the confirmation is the only
   * route to it.
   */
  onDelete(): void;
  /**
   * Asks for this Pod's settings dialog, with the Pod's id. It changes nothing
   * by itself and does not select the tab; `PodsChrome` owns the dialog.
   */
  onSettings(podId: PodId): void;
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
 * that carries `pod-tab:<podId>`; the settings and delete controls are
 * siblings rather than buttons nested inside a button.
 *
 * NO CONTROL HERE STARTS, STOPS OR RECONNECTS THE POD, and selecting a tab
 * opens nothing. A closed Pod is started by its composer's Start or Resume
 * control, `/exit` in the composer stops an open one, and a beached Pod's
 * Reconnect sits in the composer's beached note. The tab offers the same
 * controls in every status.
 */
export function PodTab({
  tab,
  index,
  total,
  dragging,
  dropTarget,
  onSelect,
  onDelete,
  onSettings,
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
  // The table is the mode chip's only gate: a null entry shows no chip.
  const modeWord = POD_TAB_MODE_WORD[pod.permissionMode];
  const modeLabel = permissionModeLabel(pod.permissionMode);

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

        {/*
          The mode chip. Its visible word is characters, hidden from assistive
          technology; its name is the mode's label, on `aria-label` and
          `title`. `bypassPermissions` maps to null, so it never shows beside
          the bypass chip above.

          `data-mode` carries the `PermissionMode` string unchanged, and it is
          what the stylesheet colours the chip by, one rule per worded mode,
          as the status dot is keyed by `data-status`. The word and the label,
          not the hue, carry the mode: a user who cannot tell the hues apart
          still reads which mode the Pod is in.
        */}
        {modeWord !== null ? (
          <span
            aria-label={modeLabel}
            className={styles.modeBadge}
            data-mode={pod.permissionMode}
            data-testid={testId(TEST_IDS.podTabModeBadge, pod.id)}
            role="img"
            title={modeLabel}
          >
            <span aria-hidden="true">{modeWord}</span>
          </span>
        ) : null}

        {unreadEventCount > 0 ? (
          <span className={styles.unread}>
            {unreadEventCount}
            <span className={a11y.srOnly}> unread events</span>
          </span>
        ) : null}
      </button>

      <button
        // Opens the Pod's settings dialog and nothing else: it neither selects
        // the tab nor changes the Pod. Its name says whose settings they are,
        // and its glyph is a shape, never a colour.
        aria-label={`Settings for ${pod.title}`}
        className={styles.settingsControl}
        data-testid={testId(POD_TAB_SETTINGS_TEST_ID, pod.id)}
        onClick={() => {
          onSettings(pod.id);
        }}
        type="button"
      >
        <span aria-hidden="true" data-icon="settings">
          {GEAR}
        </span>
      </button>

      <button
        // Red, AND its own icon shape, AND its own name. Colour is never the
        // only carrier: a user who cannot see that this is red still reads
        // "Delete Alpha" and still sees the cross glyph.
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
