# composer-exit-command

Let Claude Code's own commands drive a Pod's lifecycle instead of Orcastrate's start/stop toggle. A Pod is created, used and deleted. `/exit` typed in the Composer stops it, sending a message brings it back, and `/clear` resets both the CLI's context and Orcastrate's visible chat. This is backlog row `.sir/backlog.md:38` (20261119-2021-permission-modes-from-sdk), narrowed to leave fork alone.

## Context

- PR mode, `gh` ready (preflight at `0ef5631`). No `CLAUDE.md` or auto-memory line overrides the closeout.
- The session opened as Small, scoped to `/exit` alone. The user's answer at the first Gate 1 card widened it to this row, and a re-presented Gate 1 was approved as Standard. The first card was shown on the Small track, which writes no `log.md`, so the log has no `GATE 1 presented` line for it. `userInteractions` counts both cards: 2.
- `/exit` is not an SDK command. The `system`/`init` `slash_commands` in `tests/fixtures/protocol/07-compact.ndjson` has no `exit` entry, and `src/` has no handling for it (grep `/exit` over `src` at `0ef5631`: only an unrelated regex at `src/main/pod/errors.ts:37`).
- Start and stop are one play/pause toggle on the Pod tab: `src/renderer/src/pods/PodTab.tsx:332-336` (`onClick={opened ? onClose : onOpen}`), wired in `src/renderer/src/pods/PodsChrome.tsx:353` (`onClose={handleStop}`) and `:358` (`onOpen={handleRun}`).
- `closePod` (`src/renderer/src/state/store.ts:751`) calls `pods.close`, which "Stops the process; the Pod row and transcript survive" (`src/shared/contracts/ipc.ts:448-449`). Stopping a Pod already ends its Matriarch lane (`src/renderer/src/lanes/stopped-lane.test.tsx`).
- `handleStop` (`PodsChrome.tsx:162-178`) raises the toast `Pod stopped: <title>`, key `pod-close` (`:176`), and the untitled `Pod stopped` when the row is missing.
- `sendComposer` (`store.ts:841-879`) sends any non-blank text through `pods.send`, and keeps the text when the send fails.
- The Composer is disabled for any Pod that is not open: `deriveComposer` in `src/renderer/src/state/workspace-provider.tsx:349-356` gives `'beached'` or `'not-opened'`.
- `/clear` and `/compact` currently draw a transcript divider from a router-stamped marker (20261202-0008-clear-boundary-marker, `src/shared/conversation-boundary.ts`). Every event row stays in the database.
- The slash-command list is built in main by `src/main/pod-manager/slash-commands.ts` from the SDK catalog minus `terminal_slash_commands`. Today it holds no Orcastrate-owned entry.
- Lessons that bind this session: the startup-reconciliation marker guard (`.sir/lessons.md:50`, grep `tests/` for a guard over any shared literal before placing a copy); Composer focus on mount (`:34`); the deleted-Pod tombstone (`:36`, `:37`); the boundary constants reached through lists (`:47`, predict `applied`); and the human-check run opening the real profile database (`:46`).

## Decisions

- **Track: Standard** (Gate 1, second card).
- **E1 `/exit`** (answered at the first card): text that is exactly `/exit` once trimmed (case-sensitive, no `/quit` alias) stops the Pod through the `closePod` path instead of being sent. It raises the same toast the Stop control raises (`Pod stopped: <title>`, key `pod-close`). `/exit` is listed in the Composer's autocomplete as an Orcastrate-owned entry. The user wrote "Stop (maybe don't clear)". This is read as *the transcript is not cleared*: after `/exit` the Composer's text empties, as the CLI's input does, and every transcript row stays visible. The second card stated that reading as a default, and the user approved the card without correcting it.
- **E2 restart**: sending a message starts a stopped Pod. The Composer stays enabled on a `closed` Pod. Send opens the Pod (`pods.open`, resuming its CC session) and then sends the text. A `beached` Pod keeps its reconnect path (`pods.reconnect`), since no slash command recovers from a crash.
- **Toggle**: the Pod tab's play/pause control is removed. Nothing else on the tab replaces it.
- **E3 `/clear`**: Orcastrate's chat is hidden, not deleted. After the latest `/clear` the transcript shows only what came after it, and the earlier events stay in the database. The user approved this **on the condition that a research round shows disk use is not excessive** for 5–6 sessions a day split by `/clear`. Settled from evidence, read-only, on the user's profile database (`%APPDATA%/orcastrate/orcastrate.db`, read 2026-12-02 ~21:05Z):
  - the database file is 33,439,744 bytes: 9,163 events across 2 Pods and 469 lanes, with no free pages;
  - event `payload` totals 10,254,363 bytes and `raw` totals 17,351,826, so `raw` holds about 1.7 times the parsed payload;
  - by day, `payload` plus `raw` came to 266,753 bytes (11-20), 24,835,191 (11-21, 8,054 events), 1,996,203 (11-23), 113,538 (11-30) and 394,504 (12-02).
  - **Hiding stores nothing beyond what the app stores today**, because every row is already kept after a `/clear`. Deleting would only reclaim space. Growth is a retention question that holds with or without `/clear`: about 0.1–2 MB on an ordinary day, and 25 MB on the heaviest day measured. So the condition holds for the choice between hide and delete, and hide stands. Retention (pruning old events, or not storing `raw` beside `payload`) is carried to Gate 3 as a backlog row, not done here.
- **Delete**: deleting a Pod whose process is running asks for confirmation and stops the process as part of the delete. The spec phase measures what `DeletePodDialog` (`src/renderer/src/pods/DeletePodDialog.tsx`) and `pods.delete` already do for an open Pod.
- **E4 fork**: out of scope. Fork's UI, `forkPod` and migration 5's columns are left as they are.
- **Row :38's inventory**: the spec lists every Pod status (`PodStatus` in `src/shared/contracts/events.ts`) and every Pod action (create, delete, open/close, reconnect, fork, reorder) with a citation and a verdict: kept, removed, or replaced by a slash command. Each control kept or removed gets a test.
- Branch `feat/composer-exit-command`, type `feat`.

## Carry to Gate 3

- Backlog row: event retention. The profile database holds `raw` at about 1.7 times `payload`, and its heaviest day added 25 MB. Decide on pruning or on dropping `raw`. Check: the measurement script above, re-run.
- Backlog row :38 is rewritten at Gate 3 to name only what is left (fork removal and its schema decision).
