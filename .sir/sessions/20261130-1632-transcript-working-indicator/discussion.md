# Transcript working indicator

Show an animated ellipsis under an agent's latest message in the transcript while that agent is working, and remove it once the agent stops. It sits alongside the lane rail's coloured status indicator and does not replace it, so the user can see at a glance that nothing has stalled.

## Context

- Source: `.sir/backlog.md:39`, added by 20261119-2021-permission-modes-from-sdk at the user's request at Gate 3. Its check: a transcript test shows the indicator while the lane is running and none once it finishes, and a reduced-motion test shows a static form.
- The rail's status comes from `deriveLaneRail` in `src/renderer/src/state/workspace-provider.tsx:265`. Each row carries `status: lane.status` (`:287`) and, for a live Matriarch lane only, `podStatus` (`:292`). `LaneRow.tsx:141-159` shows `podStatus` when present and otherwise `status`.
- `LaneStatus` is `'running' | 'done' | 'orphaned' | 'stopped'` (`src/shared/contracts/events.ts:122`). It is a lifetime flag: the Matriarch's lane stays `running` for the whole life of the Pod (comment at `src/renderer/src/lanes/LaneRow.tsx:127-133`). `PodStatus` is `'closed' | 'idle' | 'running' | 'waiting' | 'beached'` (`events.ts:99`), and its `running` clears when a turn ends.
- Rows carry `awaitingPermission` (`workspace-provider.tsx:297`), and the rail renders it as "Awaiting permission" (`LaneRow.tsx:164-169`).
- The rail row used to draw a separate working indicator and now draws one pulsing dot only (`LaneRow.tsx:114-118`). This session leaves the rail as it is.
- Existing reduced-motion precedents: `src/renderer/src/lanes/LaneRail.module.css:400` and `src/renderer/src/pods/PodBar.module.css:407`, both `@media (prefers-reduced-motion: reduce)`. `src/renderer/src/styles/status-motion.styles.test.ts` is an existing styles test for motion.
- The transcript is rendered by `src/renderer/src/transcript/TranscriptPane.tsx`, which receives a `lane` prop (`:48`) and draws the lane's events.
- PR mode, `gh` ready (preflight at base `2f5aa32`). No CLAUDE.md line overrides the PR closeout.

## Decisions

- Track: Standard (Gate 1, confirmed by the user).
- Branch type `feat`; the proposed branch is `feat/transcript-working-indicator`.
- The transcript and the rail must not disagree, so "working" is derived once, from the same inputs the rail reads, and both consume that one value or use one shared function.
- For the Matriarch lane, working means Pod status `running`, never lane status `running`.
- For a Calf lane, working means lane status `running`.
- The indicator is hidden while that lane has a pending permission request (`awaitingPermission`), because the agent is waiting on the user and is not working.
- The indicator goes in the transcript only, after the lane's last rendered event. The lane rail row does not change.
- It is animated, and under `prefers-reduced-motion: reduce` it shows a static form instead, not nothing.
- It carries an accessible text alternative, because the animation alone conveys nothing to a screen reader.
- Tests: for both a Matriarch and a Calf, the indicator is present while working and absent once stopped; the permission-wait case is covered; a styles test pins the reduced-motion static form.
- One human check is expected: run the app, watch the ellipsis appear and clear over a Matriarch turn, then repeat with the OS reduce-motion setting on. Per lesson 2026-11-25, the check's launch step says that `npm --prefix <worktree> run dev` opens the real profile database. This session adds no migration.
