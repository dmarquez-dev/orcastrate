import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react';

import type { LaneId, PodId } from '@shared/contracts/events';
import type { PanelKey } from './contracts/renderer-panels';
import type { PermissionRespondArgs } from './contracts/renderer-view';
import {
  useComposer,
  useLaneRail,
  usePermissionCards,
  useSlashCommands,
  useTranscript,
  useWorkspace,
} from './state';
import { Composer, isExitCommand, withOrcastrateCommands } from './composer';
import { usePodReconnect, usePodStart, usePodStop } from './pods/pod-lifecycle-actions';
import { LaneRail } from './lanes';
import { useCalfSteer, useCalfStop } from './lanes/calf-actions';
import { PermissionCardList } from './permissions';
import { TranscriptPane } from './transcript';
import { PodsChrome } from './pods/PodsChrome';
import { BeachcomberPanelConnected } from './beachcomber';
import { ConnectedHelmPanel } from './helm';
import { EmptyWorkspace, LoadingWorkspace } from './shell/EmptyWorkspace';
import { PanelBar } from './shell/PanelBar';
import { PanelRegion } from './shell/PanelRegion';
import { PanelCloseGuardProvider, usePanelCloseGuardHost } from './shell/panel-close-guard';
import { WorkspaceAlerts } from './shell/WorkspaceAlerts';
import { WorkspaceLayout } from './shell/WorkspaceLayout';
import { NotificationProvider, useNotify } from './notifications';

/** The key rows S8 and E7 share (`contracts/action-messages.md`). */
const INTERRUPT_KEY = 'pod-interrupt';

/**
 * The workspace, assembled.
 *
 * `App` is an ARRANGER: it reads the state layer's hooks, hands each region's
 * data to the component that owns that region, and renders nothing itself. The
 * regions come from four different tasks and `WorkspaceLayout` knows about
 * none of them — they arrive as slots (frozen `renderer-view.ts`).
 *
 * THE WHOLE TREE SITS INSIDE ONE `NotificationProvider`, which renders the
 * notification viewport once, after everything else
 * (`contracts/notifications.ts`). The arranging itself happens one level down,
 * in `Workspace`, because a component cannot read a context it provides:
 * `useNotify()` has to be called from below the provider, and the interrupt
 * outcome below is reported through it.
 */
export function App(): JSX.Element {
  return (
    <NotificationProvider>
      <Workspace />
    </NotificationProvider>
  );
}

/** `App`'s body: the arranger, rendered inside the notification region. */
function Workspace(): JSX.Element {
  const notifier = useNotify();
  const [newPodOpen, setNewPodOpen] = useState(false);

  // WHICH PANEL IS OPEN LIVES HERE AND NOWHERE ELSE. It is client interaction
  // state, not server data, so per the frontend discipline it does not go in
  // the workspace store — `panel-provider.tsx` says the same thing from the
  // other side, and its suite asserts the store has no such field. Nothing
  // outside this file needs to know: the strip is told, the region is told.
  const [openPanel, setOpenPanel] = useState<PanelKey | null>(null);

  // EVERY MOVE OF `openPanel` GOES THROUGH THE CONTROLLER, and the setter above
  // is handed to it and called nowhere else in this file — see the invariant
  // note below the panel for why the shell asks rather than checks.
  const panelGuard = usePanelCloseGuardHost(openPanel, setOpenPanel);

  const { activePodId, session, routingMode, actions } = useWorkspace();
  const rail = useLaneRail();

  // The Pod's lane registry, flattened once. `TranscriptPane` memoizes on
  // `lanes` identity and there are two call sites, so mapping inline would hand
  // each pane a fresh array on every render. `Loadable.value` is never
  // undefined (renderer-state.ts): while the registry loads it is simply empty,
  // which is what the panes are given — no `[]` default hides a real registry.
  const lanes = useMemo(() => rail.value.map((row) => row.lane), [rail.value]);

  // THE PANE MODEL FEEDS THE SLOTS (`contracts/renderer-panes.ts` section 1).
  // `WorkspaceLayoutProps` is unchanged — `primary` and `split` are the same
  // two slots they always were. What changed is which lane feeds each: the
  // primary is the Matriarch's, always, and `split` takes the first follower.
  const primaryLaneId = session?.primaryLaneId ?? null;
  const followerLaneId = session?.followerLaneIds[0] ?? null;

  // Hooks are unconditional; whether their output is RENDERED is decided below.
  const primaryView = useTranscript(primaryLaneId);
  const splitView = useTranscript(followerLaneId);
  const primaryCards = usePermissionCards(primaryLaneId);
  const splitCards = usePermissionCards(followerLaneId);
  const composer = useComposer();
  // The active Pod's latest command list (from its pushes, or from the store's
  // one startup pull when no push beat it), in the order the Pod reported it,
  // with ONE command of Orcastrate's own in front: `/exit`, which the SDK does
  // not run and this shell does (see `onSend` below). An SDK entry of the same
  // name is dropped, so `/exit` is suggested once.
  const slashCommands = useSlashCommands();
  const commands = useMemo(() => withOrcastrateCommands(slashCommands), [slashCommands]);

  // The same start, stop and reconnect paths, and so the same notifications,
  // whichever control triggers them. Start or Resume is the one path that
  // opens a closed Pod: sending never does, and neither does activating it.
  const stopPod = usePodStop();
  const reconnectPod = usePodReconnect();
  const startPod = usePodStart();
  // A running Calf's Stop and Steer, reported per lane through the same
  // notification region.
  const stopCalf = useCalfStop();
  const steerCalf = useCalfSteer();

  // THE `/exit` STOP PATH'S TWO REFS (see `onSend` below). Neither is rendered,
  // so neither is state. `exitStopsInFlight` holds each Pod whose `/exit` stop
  // has not resolved yet. `latestDrafts` holds each Pod's draft as it stood at
  // its last commit while active: only the active Pod's draft can be edited, so
  // a Pod's entry stays current after another Pod is activated, and a stop that
  // resolves later reads the Pod's draft as it stands then rather than the text
  // `onSend` saw.
  const exitStopsInFlight = useRef(new Set<PodId>());
  const latestDrafts = useRef(new Map<PodId, string>());
  const draftPodId = session?.podId;
  const draftText = composer?.text;
  useEffect(() => {
    if (draftPodId === undefined || draftText === undefined) return;
    latestDrafts.current.set(draftPodId, draftText);
  }, [draftPodId, draftText]);

  // ONE JUMP-TO-LANE CALLBACK, KEPT ACROSS RENDERS, for both panes. Every event
  // row receives it, and the rows are memoized, so a callback rebuilt on each
  // store commit or clock tick would re-render every row on every push. It
  // changes only when the active Pod does (`actions` is the store's own, stable
  // object), so a click always reaches the Pod on screen. With no Pod active no
  // pane is rendered, and the callback does nothing.
  const jumpPodId = session?.podId;
  const jumpToLane = useCallback(
    (laneId: LaneId): void => {
      if (jumpPodId === undefined) return;
      actions.jumpToLane(jumpPodId, laneId);
    },
    [actions, jumpPodId],
  );

  const podBar = (
    <PodsChrome
      dialogOpen={newPodOpen}
      onDismissNewPod={() => {
        setNewPodOpen(false);
      }}
      onRequestNewPod={() => {
        setNewPodOpen(true);
      }}
    />
  );

  // EVERY CLOSE AFFORDANCE AND THE SWITCH ROUTE THROUGH THE CONTROLLER: the
  // strip's close button, Escape, and a re-click of the open panel's own strip
  // button (which PanelBar turns into `onClose`) all reach `requestClose`.
  // The promise is discarded explicitly at each call site: `PanelBarProps`
  // keeps its synchronous `onOpen(key): void` / `onClose(): void` signatures,
  // and handing a promise-returning function to a void-returning prop is the
  // floating promise `no-misused-promises` exists to catch.
  const closePanel = (): void => {
    void panelGuard.controller.requestClose();
  };

  const openPanelRequest = (key: PanelKey): void => {
    void panelGuard.controller.requestOpen(key);
  };

  const panelBar = <PanelBar onClose={closePanel} onOpen={openPanelRequest} open={openPanel} />;

  // PANELS DO NOT REQUIRE A POD, so this is decided before `empty` is and
  // independently of it. Cleanup and settings are precisely what a user with
  // no Pods reaches for. Mounting the connected panel is also what issues its
  // first fetch — the hooks' own mount effects do that — so nothing here
  // fetches, and NEITHER PANEL'S HOOK IS MOUNTED WHILE ITS PANEL IS CLOSED.
  //
  // THE CLOSE GUARD PRESERVES THAT, and is why closing no longer discards a
  // Helm draft. Knowing whether a draft is dirty would mean mounting Helm's own
  // state hook here, and that hook's mount effect issues the scope fetch — the
  // shell would become a data fetcher and would fetch Helm's scopes with the
  // Helm panel shut. So the shell does not check: it ASKS, and this file names
  // no Helm hook at all. `panel-close-guard.tsx` fetches nothing and subscribes
  // to nothing; the mounted panel registers a guard, and THE PANEL OBJECTS —
  // the shell only asks, and never learns what "dirty" means. Beachcomber
  // registers nothing and closes exactly as it always did.
  const panel: ReactNode =
    openPanel === null ? null : (
      <PanelRegion onClose={closePanel} panelKey={openPanel}>
        {openPanel === 'beachcomber' ? <BeachcomberPanelConnected /> : <ConnectedHelmPanel />}
      </PanelRegion>
    );

  // `routingMode` is null until `app.routingMode()` answers. Rendering the
  // rail or the transcript before then would force a `'lanes'` assumption,
  // which the frozen contract forbids — so the shell waits instead.
  const empty: ReactNode | undefined =
    routingMode === null ? (
      <LoadingWorkspace />
    ) : activePodId === null || session === undefined ? (
      <EmptyWorkspace
        onNewPod={() => {
          setNewPodOpen(true);
        }}
      />
    ) : undefined;

  let laneRail: ReactNode = null;
  let primary: ReactNode = null;
  let split: ReactNode = null;
  let composerNode: ReactNode = null;

  if (empty === undefined && routingMode !== null && session !== undefined) {
    const podId = session.podId;
    const laneOf = (laneId: LaneId | null) =>
      laneId === null ? null : (rail.value.find((row) => row.lane.id === laneId)?.lane ?? null);
    // WHETHER A PANE'S LANE IS WORKING is read off the SAME rail row the
    // `<LaneRail>` renders, never derived here, so the pane and the rail
    // cannot disagree. A lane with no rail row is a legitimate absence (the
    // registry has not delivered it yet) and reads as not working.
    const workingOf = (laneId: LaneId | null): boolean =>
      laneId === null
        ? false
        : (rail.value.find((row) => row.lane.id === laneId)?.working ?? false);

    const respond = (req: PermissionRespondArgs): void => {
      void actions.respondToPermission(req);
    };

    // THE RAIL'S CALLBACKS (`contracts/lane-pin-removal.ts` section 1, item 4).
    // `onShowInFollower` and `onHideFollower` are deleted: `onSelect` ->
    // `showLane` IS the show-in-follower gesture, and closing is the follower
    // pane's own `onHide` below. A running Calf's row adds Stop and Steer,
    // which go through `useCalfStop` and `useCalfSteer` for the active Pod, so
    // each outcome is raised as a notification keyed to its lane. Steer sends
    // the row's own draft and never writes the Pod composer.
    // `App.smoke.test.tsx` reads the props rather than inferring them from
    // what the rail happened to draw.
    laneRail = (
      <LaneRail
        onSelect={(laneId) => {
          actions.showLane(podId, laneId);
        }}
        onSteerSend={(laneId, text) => steerCalf(podId, laneId, text)}
        onStop={(laneId) => {
          void stopCalf(podId, laneId);
        }}
        routingMode={routingMode}
        rows={rail.value}
      />
    );

    primary = (
      <TranscriptPane
        hasMore={session.backfill.hasMore}
        isSplit={false}
        lane={laneOf(primaryLaneId)}
        lanes={lanes}
        onJumpToLane={jumpToLane}
        onLoadMore={() => {
          void actions.loadMoreEvents(podId);
        }}
        permissionSlot={<PermissionCardList cards={primaryCards} onRespond={respond} />}
        routingMode={routingMode}
        view={primaryView}
        working={workingOf(primaryLaneId)}
      />
    );

    // The follower pane carries its OWN dismiss control (`onHide`), because the
    // pane is where a user looks to dismiss what is in front of them. The
    // primary never gets one: the Matriarch cannot be closed.
    split =
      followerLaneId === null ? null : (
        <TranscriptPane
          hasMore={session.backfill.hasMore}
          isSplit
          lane={laneOf(followerLaneId)}
          lanes={lanes}
          onHide={() => {
            actions.hideLane(podId, followerLaneId);
          }}
          onJumpToLane={jumpToLane}
          onLoadMore={() => {
            void actions.loadMoreEvents(podId);
          }}
          permissionSlot={<PermissionCardList cards={splitCards} onRespond={respond} />}
          routingMode={routingMode}
          view={splitView}
          working={workingOf(followerLaneId)}
        />
      );

    composerNode =
      composer === undefined ? null : (
        <Composer
          commands={commands}
          onChange={(text) => {
            actions.setComposerText(podId, text);
          }}
          onInterrupt={() => {
            // Rows S8 and E7 of `contracts/action-messages.md`. The standing
            // error is cleared as the next interrupt starts, and either outcome
            // lands on the same key, so a successful retry replaces a failure.
            notifier.dismiss(INTERRUPT_KEY);
            void actions.interruptPod(podId).then((result) => {
              if (result.ok) {
                notifier.notify({ kind: 'info', message: 'Interrupt sent', key: INTERRUPT_KEY });
              } else {
                notifier.notify({ kind: 'error', message: result.error.message, key: INTERRUPT_KEY });
              }
            });
          }}
          onReconnect={() => {
            void reconnectPod(podId);
          }}
          onStart={() => {
            // The control renders only while `startVerb` is non-null, so a null
            // here is a stale activation and there is nothing to start.
            const verb = composer.startVerb;
            if (verb === null) return;
            void startPod(podId, verb);
          }}
          onSend={() => {
            // `/exit`, exact once trimmed, STOPS the Pod instead of being sent.
            // A closed Pod's composer is disabled and cannot send, so this
            // never runs for one: its Start or Resume control opens it.
            // ONE STOP PER POD AT A TIME: an `/exit` for a Pod whose `/exit`
            // stop has not resolved is ignored, and the Pod is released once
            // that stop resolves, whether it succeeded or failed. The draft is
            // cleared only when the stop succeeded AND the Pod's draft, as it
            // stands when the stop resolves, is still an exit command; a draft
            // the user replaced while the stop was pending is kept. A failed
            // stop keeps the draft, and the failure is raised as a notification
            // by `usePodStop`. Every other text goes to `sendComposer` verbatim.
            if (isExitCommand(composer.text)) {
              if (exitStopsInFlight.current.has(podId)) return;
              exitStopsInFlight.current.add(podId);
              void stopPod(podId).then((stopped) => {
                exitStopsInFlight.current.delete(podId);
                const draftNow = latestDrafts.current.get(podId) ?? '';
                if (stopped && isExitCommand(draftNow)) actions.setComposerText(podId, '');
              });
              return;
            }
            void actions.sendComposer(podId);
          }}
          state={composer}
        />
      );
  }

  return (
    <PanelCloseGuardProvider host={panelGuard}>
      <WorkspaceAlerts />
      <WorkspaceLayout
        composer={composerNode}
        empty={empty}
        laneRail={laneRail}
        panel={panel}
        panelBar={panelBar}
        podBar={podBar}
        primary={primary}
        split={split}
      />
    </PanelCloseGuardProvider>
  );
}
