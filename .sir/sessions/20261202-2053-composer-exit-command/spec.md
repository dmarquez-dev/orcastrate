# composer-exit-command

Let Claude Code's own commands drive a Pod's lifecycle: `/exit` stops it, sending a message starts it, `/clear` hides the chat before it, and the play/pause toggle goes.

## Context

Today a Pod starts and stops through one play/pause toggle on its tab (`PodTab.tsx:327-339`, wired in `PodsChrome.tsx:353` and `:358`). The toggle is also the only Reconnect control for a beached Pod (`run-control.ts:41-50`; `PodsChrome.tsx:200`). The Composer is disabled for a `closed` Pod as `'not-opened'` (`workspace-provider.tsx:349-356`). `/exit` is not an SDK command and Orcastrate does nothing with it. `/clear` draws a divider from a router-stamped marker (`src/shared/conversation-boundary.ts`) but every earlier row stays on screen. Delete is offered only on a Pod that is not open (`PodTab.tsx:163`). This is backlog row `.sir/backlog.md:38`, narrowed to leave fork alone (E4). Base `0ef5631`.

### Pod status and action inventory (base `0ef5631`)

`PodStatus` (`src/shared/contracts/events.ts:99`): `closed`, `idle`, `running`, `waiting`, `beached`. All kept; the union does not change. A `closed` Pod is now started by sending a message; a `beached` Pod keeps Reconnect, which moves to the Composer.

| Action | Base route | Verdict |
|---|---|---|
| create | `PodBar.tsx:147-150` → `PodsChrome.tsx:315` → `store.ts:659` → `pod-manager.ts:436` | kept |
| delete | `PodTab.tsx:380-395` (shown only `!opened`, `:163`) → `PodsChrome.tsx:248`, `:274` → `DeletePodDialog.tsx:78` → `store.ts:719` → `pod-manager.ts:475-478` | kept; now offered for open Pods too |
| open | `PodTab.tsx:327-339` (play) → `PodsChrome.tsx:225-245` → `store.ts:742` | replaced: sending a message opens the Pod |
| close / stop | `PodTab.tsx:327-339` (pause) → `PodsChrome.tsx:162-178` → `store.ts:751` → `pod-manager.ts:641` | replaced by `/exit` |
| reconnect | `PodTab.tsx:327-339` (beached mode, `run-control.ts:41-50`) → `PodsChrome.tsx:231` → `store.ts:762` → `pod-manager.ts:530` | kept; control moves to the Composer's beached note |
| fork | `PodTab.tsx:351-368` → `PodsChrome.tsx:126` → `store.ts:779` → `pod-manager.ts:570` | kept, untouched (E4) |
| reorder | `PodTab.tsx:210-223` (keys), `PodBar.tsx:111` (drag), `:75` → `PodsChrome.tsx:184` → `store.ts:693` | kept |

## Definition of done

1. `/exit` (exact once trimmed, case-sensitive, no alias) stops the Pod through `closePod`; `pods.send` is not called.
2. That `/exit` raises `Pod stopped: <title>` keyed `pod-close`; on failure it raises the error message verbatim under `pod-close`.
3. After a successful `/exit` the Composer's text is empty.
4. After `/exit` the transcript rows stay rendered.
5. Text other than exactly `/exit` once trimmed is sent as before.
6. `/exit` is an Orcastrate-owned autocomplete entry, listed once even if the SDK also lists one.
7. A `closed` Pod's Composer is enabled.
8. Sending on a `closed` Pod calls `pods.open`, then `pods.send`.
9. If that open fails, nothing is sent, the text is kept and the error is shown.
10. Sending on any other status issues no open and no reconnect.
11. A beached Pod's Composer stays disabled with its note and offers Reconnect, which calls `pods.reconnect` and raises `Pod reconnected: <title>`.
12. No play/pause control on the Pod tab, for any status.
13. Delete is offered for every Pod, open ones included, and confirms before deleting.
14. Deleting an open Pod stops its process (preserved, newly tested).
15. Fork is kept, its code untouched.
16. Reorder is kept.
17. The transcript shows only events from the latest `/clear` on: in every lane, in both filter modes, and when the `/clear` arrives live.
18. Events before a `/clear` stay in the database.
19. `/compact` hides nothing.
20. Backfill starts at the latest `/clear` (Gate 2 D1).
21. No schema change or migration.
22. `npm --prefix <worktree> run typecheck` exits 0.
23. `npm --prefix <worktree> test` exits 0.
24. This spec carries the inventory above.
25. Gate 3 appends the event-retention backlog row.
26. Gate 3 rewrites backlog row `.sir/backlog.md:38` (20261119-2021-permission-modes-from-sdk) to name only fork removal and its schema decision.

## Scope

Six tasks: T1 `EventStore.latestClearSeq`; T2 `events.read` `fromLatestClear` and the delete-of-open-Pod pin; T3 the state layer (Composer enabled on closed, send opens, the `/clear` cut); T4 the Pod tab (toggle removed, Delete for every Pod, stop/reconnect hooks); T5 the Composer (`/exit`, autocomplete, Reconnect); T6 the integration suite and the repo-wide gates.

### Not in scope

- Fork: its UI, `forkPod` and migration 5 stay as they are (E4; pinned by T2 C10, T4 C8, T6 C9, C10).
- Event retention (pruning old events, or not storing `raw` beside `payload`): carried to Gate 3 as a backlog row (DoD 25).
- Any schema change or migration (pinned by T1 C2, T6 C10).
- `/compact` behaviour (pinned by T1 C7, T3 C13, T6 C14).
- The Delete dialog's copy: it does not say an open Pod's process will be stopped, and it is left unchanged.
- `docs/human-checks/chrome-alert-width.md` and `message-alerting.md` cite `run-control.ts`, which T4 deletes. They are records of closed sessions' checks and are left as written.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Can two tasks run vitest or tsc at once in one worktree? | Yes: typecheck writes no build info and vitest writes only its cache | repo + judgment | `package.json:17-18` (`--noEmit --composite false`); `.sir/lessons.md:19` |
| Which tasks may run in parallel? | T1 and T2 beside T4; T3 after T4, because `PodsChrome.test.tsx` mounts `WorkspaceProvider` and would read T3's injections | repo | `PodsChrome.test.tsx` imports; manifest `dependsOn` |
| Is Delete already reachable on a running Pod? | No: it is hidden while open. Offer it for every Pod; main already stops the process first | repo | `PodTab.tsx:163`; `pod-manager.ts:475-478` |
| Is a delete of an open Pod already tested? | No: the lifecycle test deletes a beached Pod | repo | `tests/unit/pod-manager/lifecycle.test.ts:227` |
| Where does Reconnect live once the toggle goes? | A Reconnect button in the Composer's beached note; nothing on the tab | judgment | `Composer.tsx:49` copy ("Reconnect it before sending a message"); discussion: nothing on the tab replaces the toggle |
| What does `/exit` do on a `closed` Pod? | The same stop path: main's `closePod` is a no-op for a closed Pod and the toast still shows; it never opens the Pod | repo + judgment | `pod-manager.ts:641` (`closePod`) |
| Does a send that opens a closed Pod raise a toast? | No; the `Pod started:` toast goes with the toggle | judgment | `PodsChrome.tsx:225-245` |
| Where is `/exit` in the autocomplete list? | First, because the list caps at five; deduplicated against an SDK `exit` | judgment | `slash-suggestions.ts:19` |
| What does the `/clear` cut cover? | Every lane of the Pod, both filter modes; the divider stays as the first row; derived, not stored | judgment | discussion.md E3; `events.ts:50` (seq per-Pod monotonic) |
| Which event marks a `/clear` in main? | The same precedence the renderer uses: the `subtype` carrier answers when it holds a marker | repo | `transcript-filter.ts:358` (`conversationBoundaryOf`) |
| Is `'not-opened'` still needed? | No status produces it once closed is enabled; removed from the union and the copy | repo | `renderer-state.ts:509`; `Composer.tsx:48` |
| How are the boundary markers referenced? | Only through imports, never quoted | repo | `tests/unit/shared/conversation-boundary-single-definition.test.ts`; `.sir/lessons.md:50` |
| Does a human check from the worktree touch the real profile? | It opens it, but with no migration nothing is applied | repo | `src/main/index.ts`; `.sir/lessons.md:46` |
| Which test files break and have no owner? | None found: every test file citing the removed control, `'not-opened'` or the open/close copy is owned by T3–T6 | repo | grep over the worktree at `0ef5631`; `wording.test.ts` and `stopped-lane.test.tsx` checked and unaffected |

## Contracts

- [C1 `EventStore.latestClearSeq`](contracts/event-store-latest-clear.ts): T1 → T2
- [C2 `ReadEventsRequest.fromLatestClear`](contracts/read-events-from-latest-clear.ts): T2 → T3
- [C3 `ComposerState.disabledReason` and `sendComposer` on a closed Pod](contracts/composer-state.ts): T3 → T5
- [C4 `usePodStop`, `usePodReconnect`, `ComposerProps.onReconnect`, `COMPOSER_RECONNECT_TEST_ID`](contracts/pod-lifecycle-actions.ts): T4 → T5, T5 → T6

## Open questions

None beyond Gate 2's decisions.
