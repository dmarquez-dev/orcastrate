# Transcript working indicator

Show an animated ellipsis under a lane's latest message in the transcript while that lane's agent is working, and remove it once the agent stops — derived from the same row the lane rail renders, so the two never disagree.

## Context

The lane rail already shows each lane's status (`LaneRow.tsx:141-159`): the Matriarch's row shows its Pod's status (`podStatus`, set only for an open Matriarch lane at `workspace-provider.tsx:292`), and a Calf's row shows its lane status. The transcript (`TranscriptPane.tsx`) shows nothing about whether the agent is still working, so a quiet transcript cannot be told apart from a stalled one. The work was requested at the permission-modes Gate 3 (`.sir/backlog.md:39`, added by 20261119-2021-permission-modes-from-sdk).

`LaneStatus.running` is a lifetime flag: the Matriarch's lane stays `running` for the Pod's whole life. `PodStatus.running` clears when a turn ends. So "working" is Pod-status for the Matriarch and lane-status for a Calf, and it is false while the lane has a pending permission request (the agent is waiting on the user).

## Definition of done

1. Matriarch: its transcript pane shows the indicator while the Pod status is `running`.
2. Matriarch: the indicator is gone once the Pod status leaves `running` (e.g. `idle`), although the lane's own status stays `running`.
3. Calf: its transcript pane shows the indicator while its lane status is `running`, with the Pod not running.
4. Calf: the indicator is gone once its lane stops (`done`).
5. The indicator is hidden while that lane has a pending permission request, for a Calf and for the Matriarch.
6. The hiding follows the pending request: when the request resolves, the indicator returns.
7. "Working" is derived at one site, from the rail row's own inputs (`isMatriarch`, `status`, `podStatus`, `awaitingPermission`), and the transcript reads the value carried on the same `LaneRowVm` the rail renders.
8. The indicator sits after the lane's last rendered event (next sibling of the events list), in the transcript only, before Load-more and the permission slot.
9. The ellipsis is animated, by a `@keyframes` block declared in `Transcript.module.css` itself.
10. Under `@media (prefers-reduced-motion: reduce)` its animation is `none`.
11. Under reduced motion the ellipsis still shows, at rest: no `display: none`, `visibility: hidden` or `opacity: 0` hides it.
12. It carries a visually hidden text alternative, `<pane title> is working`, and its visible marks are `aria-hidden`; it takes no focus.
13. The lane rail is unchanged: `git diff 2f5aa32..<tip>` touches none of `src/renderer/src/lanes/LaneRow.tsx`, `LaneRail.tsx`, `LaneRail.module.css`.
14. No migration: `git diff --name-only 2f5aa32..<tip> -- src/main/store` prints nothing.
15. `npm --prefix <worktree> run typecheck` and `npm --prefix <worktree> test` exit 0.
16. Human check H1a: run the app and watch the ellipsis appear under the Matriarch's latest message while a turn runs and clear when the turn ends. Launch step: `npm --prefix <worktree> run dev` opens the real profile database (`join(app.getPath('userData'), 'orcastrate.db')`, `src/main/index.ts:121`); this session adds no migration.
17. Human check H1b: repeat H1a with the OS reduce-motion setting on (Windows: Settings › Accessibility › Visual effects › Animation effects off); the ellipsis shows and does not move.

## Scope

- A pure function `isLaneWorking` in `src/renderer/src/state/lane-working.ts`, called once per row by `deriveLaneRail` to set a new required field `LaneRowVm.working`.
- `TranscriptPane` gains an optional `working` prop; `App.tsx` passes each pane the `working` of its lane's rail row.
- The indicator markup and its styles in `Transcript.module.css`, with styles tests.
- A new test-id constant `TRANSCRIPT_WORKING_TEST_IDS` in `renderer-view.ts`.
- Unit, component and end-to-end tests (T2's e2e suite reads the rail row and the transcript from one rendered tree).

### Not in scope

- Any change to the lane rail's rendering (`LaneRow.tsx`, `LaneRail.tsx`, `LaneRail.module.css`) — measured by DoD 13.
- Any change to the main process, the store, or a migration — measured by DoD 14.
- The status-dot pulse shared by the rail and the Pod bar, and its guard `status-motion.styles.test.ts`.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Where does the single derivation live? | In `deriveLaneRail`, which sets a new required `LaneRowVm.working` through `isLaneWorking`; the transcript reads the same `rail.value` row the rail renders. | repo | `workspace-provider.tsx:252-253` ("this is the one place that decides it") |
| Is `TranscriptPaneProps.working` required? | Optional; omitted reads as `false`. App passes it for both panes; T2's e2e makes an omission there fail. | repo | 72 existing test renders of `<TranscriptPane>` across 5 test files; precedent of the optional `onHide` (`renderer-view.ts:302`, docblock above it) |
| How is the Matriarch rule spelled? | `isMatriarch ? podStatus === 'running' : status === 'running'`, and false while `awaitingPermission`. | discussion | `discussion.md` Decisions; `contracts/transcript-working.ts` §2 W1–W3 |
| What is the text alternative? | `${title} is working`, using the pane's existing title (`'Matriarch'`, else `subagentType ?? 'Calf'`), in sr-only text inside the existing log region. | judgment | `TranscriptPane.tsx:173-178`; `.srOnly` at `Transcript.module.css:393` |
| Where exactly does it sit? | Next sibling of the events `<ol>` (or the empty-state `<p>`), before Load-more and the permission slot. | repo | `TranscriptPane.tsx:268-306` |
| Where do the styles tests go? | Extend `Transcript.styles.test.ts`; `status-motion.styles.test.ts` guards only the shared status-dot pulse and is not touched. | repo | `status-motion.styles.test.ts:1-33` docblock |
| Can tasks build concurrently, and which defects are injected? | Yes, but irrelevant: T2 depends on T1, so nothing runs in parallel. T1 injects into its own files (C3, C4, C15, C20, C21); T2's reviewer reproduces D9–D11 in T1's committed files. | repo + judgment | `package.json` typecheck is `tsc --noEmit`; vitest writes only `node_modules/.vite` |
| Does adding a required `LaneRowVm.working` break files no task owns? | No: `makeRow` (`lanes/test-fixtures.ts`, owned by T1) is the only full `LaneRowVm` literal in tests; `finished-lanes.test.ts` builds the `LaneRowLike` slice. Typecheck (C23, D14) confirms. | repo | `git grep LaneRowVm` at `2f5aa32` |

## Contracts

- [`contracts/transcript-working.ts`](contracts/transcript-working.ts) — the test id (§1), when the element exists (§2, W1–W3), what it says (§4), and an omitted `working` reads false (§5 E3). Placement and the no-lane / no-row cases were moved out of the contract at Gate 2 (D2) and are T1's own criteria C13, C12 and C22.

## Open questions

None beyond the Gate 2 decisions.
