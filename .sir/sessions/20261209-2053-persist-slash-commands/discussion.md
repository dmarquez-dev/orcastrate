# Persist each Pod's terminal slash-command set

Store each Pod's terminal slash-command set (the `terminal_slash_commands` of its latest `system`/`init`) across sessions, so that a reopened Pod hides its terminal-only commands from the first list its new session pushes, before that session's first `init` arrives. The command catalog itself is not stored (E1).

## Context

PR mode · gh ready. `closeout.mjs preflight` printed `claudeMd: []` and `memory: []`, so no CLAUDE.md or auto-memory line overrides the PR closeout.

The item comes from the deferred-features row of `.sir/backlog.md` (line 36 at base `7026037`, session `20261112-2120-composer-slash-autocomplete`), which still lists "commands for Calf lanes, and persisting command lists". Calf-lane commands are blocked by deferred Calf steering (row 28; `sendToAgent` in `src/main/pod/pod-runner.ts` returns `{ supported: false }`).

As the code stands at `7026037`:

- The slash-command state is per session. `PodSession.commands: SlashCommandState` (`src/main/pod-manager/pod-manager.ts:190-194`) is built fresh for each session, so a reopened Pod starts with no catalog and an empty terminal set.
- `SlashCommandState` (`src/main/pod-manager/slash-commands.ts`) holds the catalog, the terminal set, and the last list it reported. The terminal set is the string members of `terminal_slash_commands` on the latest `system`/`init`, and it is empty before the first init (rules at `slash-commands.ts:14-17`). The visible list is the catalog minus every name in the terminal set (`:18-19`).
- The catalog arrives from the initial `supportedCommands()` read (`#readSlashCommands`, `pod-manager.ts:853`) or from a `system`/`commands_changed`. Because the terminal set is empty until the first `init`, the first list a session pushes includes the terminal-only commands. That is backlog row F6 (`.sir/backlog.md:35`).
- `listSlashCommands` returns `[]` for a closed or beached Pod (`pod-manager.ts:1126-1133`).
- Migrations 1 to 9 exist (`MIGRATIONS`, `src/main/store/schema.ts:1087-1097`).
- Lesson `.sir/lessons.md:46`: a human check launched from a session worktree applies the session's migration to the user's real profile database. The check's launch step must say so.

## Decisions

- Track: Standard (Gate 1).
- Branch: `feat/persist-slash-commands` (`branchType` `feat`).
- E1 (reason `ambiguous`, asked at Gate 1): what should a reopened Pod show before its new session's own list arrives? Options, ranked as asked: (1) the stored catalog and terminal set, recommended; (2) the stored terminal set only; (3) the stored catalog only. **Answer: the stored terminal set only.** Only the terminal set is persisted. A reopened Pod's list stays empty until `supportedCommands()` answers, as it does now, and no stale command is ever shown. When that list arrives it is already filtered by the stored terminal set.
- The latest `init` of the live session still replaces the terminal set, and the store keeps whatever that init carried, including an init with no `terminal_slash_commands`, which stores an empty set. This follows the rule at `slash-commands.ts:14-17`.
- A Pod's very first session has nothing stored, so it behaves as it does now. F6 narrows to that case and does not close.
- Storage is a schema migration, migration 10, keyed by Pod id. A new table or a new column is the spec's choice. The stored value goes when the Pod is deleted.
- A closed or beached Pod still reports `[]` from `listSlashCommands`. Only a new session is seeded.
- No renderer change. The filtered list reaches the composer through the existing `push:podCommands`.
- Models: implementers and the reviewer on opus, sir-git on haiku.
- At Gate 3: (a) remove "persisting command lists" from the deferred-features row. The terminal set is now persisted, and persisting the catalog was declined at Gate 1 (E1), so the item is not carried. Quote the proposed row text in Gate 3 for confirmation. (b) Narrow F6 (`.sir/backlog.md:35`) to a Pod's first session, which has no stored terminal set.
- One human check is predicted. Reopen a Pod whose earlier session ran a turn whose `init` listed terminal commands. Type `/` before sending anything, and see the list without the terminal-only commands. Its launch step warns that migration 10 is applied to the real profile database.
