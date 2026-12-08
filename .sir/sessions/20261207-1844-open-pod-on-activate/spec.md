# open-pod-on-activate

Goal: a closed Pod starts only through a deliberate Start or Resume. Its composer is read-only with a note and a Start or Resume button, and sending a message never opens a Pod.

## Context

At `a1fdaa2` a closed Pod's composer is enabled, and `sendComposer` opens a closed Pod before it sends (`opensFirst`, `src/renderer/src/state/store.ts:838-864`; the contract says so at `src/renderer/src/contracts/renderer-state.ts:521-530`). So a Claude Code process is spawned by whatever message the user happens to type first, and a stopped Pod offers no slash commands until then. Gate 1 and E2 (discussion.md) replaced that with the beached Pod's pattern. The composer becomes read-only with a note (`deriveComposer`, `src/renderer/src/state/workspace-provider.tsx:382-402`). A button in Reconnect's position (`src/renderer/src/composer/Composer.tsx:301-316`) calls `openPod`, never `reconnectPod`, through a hook beside `usePodReconnect` (`src/renderer/src/pods/pod-lifecycle-actions.ts:57-88`). The button reads "Start" when the Pod's `ccSessionId` is null and "Resume" otherwise. `openPod` (`store.ts:741-748`) has no production caller at base, so this button becomes its first. Main's `pods.open` resumes the stored session when there is one, pushes status `'idle'` and the slash commands on success, and beaches the Pod on a start failure (`src/main/pod-manager/pod-manager.ts:495`, `:732-749`). This session changes no main-process code. The architect's census found 24 lines in 13 files that say a message starts a closed Pod, and a prototype of the change turns 37 tests in 11 files red. Every one of those files belongs to a task.

## Definition of done

1. A Pod listed as `'closed'` derives a disabled composer whose `disabledReason` is `'closed'`.
2. `ComposerState.startVerb` is `'start'` for a closed Pod whose `ccSessionId` is null (and for a Pod the list does not hold), `'resume'` for one whose `ccSessionId` is a string, and `null` for every other status.
3. A closed Pod's composer shows the note `This Pod is stopped. Start or resume it before sending a message.`
4. A closed Pod's composer renders one button, `data-testid` `composer-start`, reading `Start` or `Resume` per `startVerb`. It sits after the note, where Reconnect sits for a beached Pod. Send stays rendered and disabled.
5. Reconnect still renders only for a beached Pod, and a beached Pod's composer shows no Start or Resume.
6. An open Pod's composer shows an enabled Send and neither Start, Resume nor Reconnect.
7. Activating Start or Resume issues `pods.open` once for the Pod and never `pods.reconnect`, through `usePodStart` in `src/renderer/src/pods/pod-lifecycle-actions.ts`.
8. A successful Start raises the info notification `Pod started: <title>`, and a successful Resume raises `Pod resumed: <title>`, both keyed `pod-open`.
9. A failed Start or Resume raises main's error message verbatim, keyed `pod-open`, and leaves the Pod unopened.
10. `sendComposer` on a closed Pod issues no IPC. It resolves, and records in the composer, `{ code: 'NOT_RUNNING', message: 'Start or resume this Pod before sending a message.' }` and keeps the draft. The empty-text check still comes first, and the open-first branch is gone from `store.ts`.
11. For no Pod status does `sendComposer` issue `pods.open` or `pods.reconnect`.
12. A deleted Pod stays deleted. `sendComposer` issues nothing for it, and an `openPod` that resolves after the delete does not bring its row back.
13. The startup auto-select, the post-Create activation and a tab click issue no `pods.open`.
14. A closed Pod's draft is kept and stays visible in the read-only textarea.
15. The docblocks of `ComposerState`, `ComposerProps`, `openPod` and `sendComposer` in the renderer contracts state these rules.
16. Every test the census found is rewritten to the new behaviour, and no test is deleted silently. `src/renderer/src/state/composer-send-open.test.ts` is replaced by `src/renderer/src/state/closed-pod-start.test.ts`, whose header maps every old case to what became of it.
17. No source docblock or comment still says that a message starts a closed Pod.
18. `STARTUP_RECONCILIATION_REASON`'s last sentence becomes `Start or resume this Pod to run it again.`, and its first two sentences are unchanged.
19. Activating Start or Resume moves focus to the textarea, so typing after a start needs no click.
20. The repo-wide census grep (T7 C17) prints nothing, and `npm --prefix <worktree> test` and `npm --prefix <worktree> run typecheck` both exit 0.
21. No file under `src` or `tests` names this session or a `.sir/` path.
22. The `.sir/backlog.md` row beginning "Open a closed Pod when its tab is activated" (20261207-1804-slash-argument-hint) is removed at Gate 3 as superseded.
23. Human check H1 passes in the real app (worded in the Gate 2 coverage section and in `coverage.md`).

## Scope

The renderer only: the state layer and its contracts (T1), the composer (T2), the start hook (T3), the App wiring and the tab and chrome docblocks (T4), the startup-reconciliation sentence and its pins (T5), and the rewrite of the eight integration test files the census found (T6, T7). T7 also runs the repo-wide gates.

### Not in scope

- Any change to main-process code. `pods.open`, its resume attempt, its coalescing and its beaching on failure are used as they are. This is measured by ownership: no task owns a file under `src/main`, and T5 C8 checks that main still reads the reconciliation constant.
- Rewording reconciliation notices already stored. Each notice stores the sentence it was written with (`pod-manager.ts:348`), and no task owns a store or migration file.
- The historical human-check records under `docs/`. A grep of `docs/` and `README.md` found no sentence saying a message opens a closed Pod.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Does a closed Pod's draft stay visible? | Yes. A disabled composer is a read-only textarea that still shows `state.text`, as the beached one does. | repo | `src/renderer/src/composer/Composer.tsx:266-283` |
| Which error does `sendComposer` return for a closed Pod? | `NOT_RUNNING`, with the renderer's message `Start or resume this Pod before sending a message.` It issues no IPC. | repo | `src/shared/contracts/ipc.ts:77-86`; main uses the same code for a Pod that is not open at `pod-manager.ts:1693` |
| Does `openPod` have a production caller today? | No. Start or Resume becomes its first. | repo | `openPod` is named outside tests only at `store.ts:741` and `renderer-state.ts:610` |
| Can an open that resolves after a delete bring the row back? | Yes: `applyPod` appends a Pod that is not in the list. So `openPod` reads the tombstone after the open resolves and does not apply a deleted Pod. | repo | `store.ts:1172-1179`; base's send-branch guard at `store.ts:859-863` |
| How does the verb reach the composer? | As `ComposerState.startVerb`, computed in `deriveComposer` on every derivation and never stored. | discipline | `disciplines/frontend.md` (derived values are computed); `workspace-provider.tsx:382-402` |
| What verb does a Pod the list does not hold get? | `'start'`. Such a Pod already derives as status `'closed'`. | repo | `workspace-provider.tsx:238-240` |
| Where does the closed refusal sit in `sendComposer`? | After the no-bridge and empty-text checks, and before the in-flight check. | 4 (judgment) | none; recorded in contract `start-actions.ts` |
| Does the control show a pending "Starting…" state? | No. It mirrors Reconnect, which has none. A second click issues another `pods.open`, and main coalesces concurrent opens. | repo | `Composer.tsx:307-316`; `pod-manager.ts:490-499` |
| Where does focus go when Start or Resume is activated? | To the textarea, before `onStart` is called, so H1's `/` needs no click. | discipline + repo | `disciplines/frontend.md` (focus moves predictably); precedent `handleSend` at `Composer.tsx:225-231` |
| Does Esc on a closed composer still interrupt? | Yes. That is unchanged, and the beached composer behaves the same at base. | repo | `Composer.tsx:236-242` |
| Can tests and the typecheck run concurrently in one worktree? | Yes. The typecheck uses `--noEmit` and vitest writes only its cache. T1 and T5, and T2 and T3, read nothing from each other's injected files. | repo | `package.json` `typecheck:*`; the import greps over `transcript/` (none) and `pods/` (2 hits), run at Gate 2 |
| Which tests pin the old behaviour? | 24 lines in 13 files match the census grep, and a prototype of the change turns 37 tests in 11 files red. Every hit is in some task's `owns`. | repo | the architect's census; the grep reproduced at `a1fdaa2` as 24 lines in 13 files |
| What happens to `/exit` on a closed Pod? | The UI can no longer reach it, because the composer is read-only. `exit-command.app.test.tsx`'s concurrent-stop test lists Alpha as open instead. | repo | `App.tsx:297-300`; `exit-command.app.test.tsx:319` |
| Does any guard scan for the new copy? | No. `wording.test.ts` guards a single false sentence about the beached Pod. | repo | `src/renderer/src/pods/wording.test.ts` `NEEDLE` |

## Contracts

- [C1 — the closed Pod's composer](contracts/composer-closed.ts)
- [C2 — sending never opens a Pod; Start or Resume does](contracts/start-actions.ts)
- [C3 — the reconciliation sentence](contracts/reconciliation-reason.ts)

## Open questions

None. Gate 2 settled all three decisions, each on the drafted option:

- D1 (E4): the Start or Resume button mirrors Reconnect. It sits below the note, and Send stays rendered and disabled. The answer matched the draft.
- D2 (E3): the reconciliation sentence's last sentence is `Start or resume this Pod to run it again.` The answer matched the draft.
- D3 changed three things:
  - `ClosedPodSendError` is restated in `contracts/start-actions.ts` as not an operation, and its `coverage.md` row is dropped.
  - `closed-pod-start.test.ts` joins T1 C21's phrasing ban.
  - DoD 22 and 23 are confirmed as the orchestrator's.
