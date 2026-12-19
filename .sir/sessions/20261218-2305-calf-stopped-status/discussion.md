# Calf lane stopped reads Stopped

A Calf lane whose task was stopped, whether by Stop on its rail row or by the Matriarch's own
TaskStop, closes as `'stopped'` and reads Stopped, not Done. This clears backlog line 34
(`.sir/backlog.md`, appended by 20261217-0057-calf-steering).

## Context

PR mode · gh ready (preflight at `f186b5e`; no CLAUDE.md or auto-memory override lines).

Measured at base `f186b5e`:

- `LaneRouter.closeByAgentId` (`src/main/lane/lane-router.ts:783-788`) closes every lane whose
  task reaches a terminal status as `'done'` (`:787`). It is reached from `onTaskUpdated`
  (`:770-774`, `patch.status`) and `onTaskNotification` (`:776-781`, `status`), both gated by
  `isTerminalTaskStatus` over `TERMINAL_TASK_STATUSES` (`src/main/lane/messages.ts:38-47`:
  completed, failed, error, cancelled, canceled, aborted, stopped, killed). `closeLane` is typed
  `status: 'done' | 'orphaned'` (`lane-router.ts:988`).
- The SDK declares `task_notification.status: 'completed' | 'failed' | 'stopped'`
  (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:4809`) and `task_updated`'s
  `patch.status?: 'pending' | 'running' | 'completed' | 'failed' | 'killed' | 'paused'`
  (`sdk.d.ts:4876`); `stopTask` "A task_notification with status 'stopped' will be emitted"
  (`sdk.d.ts:2660`). The bundled CLI (`claude-agent-sdk-win32-x64/claude.exe`, `grep -a -o`)
  sets a killed agent task's status to `"killed"` and records `killedBy`.
- `'stopped'`'s only writer is `PodManager.#stopRunningLanes`
  (`src/main/pod-manager/pod-manager.ts:594`, docblock `:574-593`), the Pod-close sweep, which
  writes lane rows and appends `lane_closed` events itself through `appendMany`. `#persist`
  skips `#closeLaneRow` for a `'stopped'` `lane_closed` (`:1668-1682`, the condition at `:1679`),
  and `#closeLaneRow` is typed `'done' | 'orphaned'` (`:1769`) with no running-status guard.
- `PodManager.stopCalf` (`:1188-1191`) only asks the runner; the lane closes later through
  routing.
- `isDeliberateStopNotice` (`src/renderer/src/transcript/transcript-filter.ts:326-329`) keeps a
  `'stopped'` `lane_closed` visible in conversation mode; its docblock (`:312-313`) says
  `'stopped'` has one writer that runs only because a user pressed Stop.
- Comments that state the one-writer or Pod-close meaning: `src/shared/contracts/events.ts:109`,
  `pod-manager.ts:575` and `:1670-1677`, `transcript-filter.ts:312`,
  `src/renderer/src/transcript/transcript-filter.test.ts:388-389`,
  `tests/unit/pod-manager/close-pod-lane-sweep.test.ts:2`,
  `src/renderer/src/contracts/renderer-theme.ts:90`, `src/renderer/src/styles/tokens.css:86`,
  `src/renderer/src/lanes/LaneRail.module.css:282`, and design spec 5.3
  (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:331-335`, which says a Calf the user
  stopped "is not labelled Stopped"). Found with the Grep tool for `one writer|ONE writer|only
  writer|pressed Stop|Pod that owns this lane was stopped` over `src`, `tests`, `docs`, and for
  `'stopped'|Stopped` over `docs`; the spec phase repeats the census under other phrasings
  before freezing the file list (lessons 68, 77, 92).

## Decisions

- Track: Standard (Gate 1). Branch `fix/calf-stopped-status`.
- Reuse the existing `'stopped'` `LaneStatus` (`events.ts:122`); no new status, no migration.
- Only the SDK-declared stop statuses map to `'stopped'`: `'killed'` (on `task_updated`) and
  `'stopped'` (on `task_notification`). `'completed'`, `'failed'` and the undeclared members of
  `TERMINAL_TASK_STATUSES` keep closing as `'done'`. A failed Calf reading Done is out of scope.
- A user's Stop and the Matriarch's own TaskStop both read Stopped; the stream does not say who
  stopped the task. `isDeliberateStopNotice` therefore shows a stop row in conversation mode for
  both, and its docblock is reworded to say so.
- `#persist` lets a router `'stopped'` `lane_closed` reach `#closeLaneRow`, which widens to
  accept it. `#stopRunningLanes` is unchanged in behaviour; only its docblock's one-writer claim
  is reworded.
- Every comment and the design-spec passage listed under Context is reworded so none claims a
  single writer or a Pod-close-only meaning.
- Tests: router cases for both stop messages and for completed or failed still closing as Done;
  a PodManager case that a stopped Calf's lane row reads `'stopped'` with an `endedAt` and a
  `laneChanged` push.
- Human check H1 at Gate 3: in the real app, a Calf runs
  `node -e "setTimeout(() => console.log('done'), 90000)"` in the foreground (never `sleep N`,
  lesson 91), the user presses Stop on its row, and the row reads Stopped; the transcript shows a
  stop row in conversation mode.
- Dispatch defaults: implementers and reviewer on opus, sir-git on haiku.
