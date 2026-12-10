# Persist each Pod's terminal slash-command set

Store each Pod's terminal slash-command set across sessions, so a reopened Pod's first pushed command list already hides its terminal-only commands before the new session's first `system`/`init`.

## Context

At base `7026037` the slash-command state is per session: `PodManager.#start` builds `commands: new SlashCommandState()` (`src/main/pod-manager/pod-manager.ts:672`), and rule 2 of `src/main/pod-manager/slash-commands.ts:14-17` makes the terminal set empty until the session's first `init`. The first list a session pushes, from the `supportedCommands()` read (`#readSlashCommands`, `pod-manager.ts:853`) or a `commands_changed`, therefore includes the terminal-only commands. Backlog row F6 (session `20261112-2120-composer-slash-autocomplete`) records this, and the same session's deferred-features row lists "persisting command lists".

Gate 1 decided (E1) that only the terminal set is persisted, never the catalog: a reopened Pod's list stays empty until `supportedCommands()` answers, as now, and arrives filtered by the stored set.

## Definition of done

Store (T1)
- [ ] D1. Migration 10 creates the table `pod_terminal_slash_commands` (contract C1) and changes no data. It is appended to `MIGRATIONS`, and migrations 1-9 are byte-identical to base.
- [ ] D2. `migration-10.test.ts` covers the table's shape, its one foreign key to `pods(id)` with `ON DELETE CASCADE`, an empty table after the upgrade, every existing row and every existing object's DDL unchanged, exactly one new `schema_version` row, and fresh and upgraded databases ending with identical DDL.
- [ ] D3. `setTerminalSlashCommands` replaces a Pod's stored set. `getTerminalSlashCommands` returns that set in the order written, or `[]` when nothing is stored or the Pod id is unknown.
- [ ] D4. Each Pod has its own stored set. A write for an unknown Pod throws `NOT_FOUND` and writes nothing, and a write leaves the `pods` row unchanged, `lastActiveAt` included.
- [ ] D5. Deleting a Pod deletes its stored set and no other Pod's.
- [ ] D6. A stored value that is not a JSON array of strings throws `IO` on read.
- [ ] D7. Every existing migration test that pinned the schema head at 9 pins 10 instead. No existing test is removed, and every title still claims only what its test checks.

Pod manager (T2)
- [ ] D8. Every `system`/`init` the live session ingests stores the string members of its `terminal_slash_commands`. A missing field, or a field that is not an array, stores `[]`.
- [ ] D9. A reopened Pod whose last session's `init` named `doctor` gets a first push from its initial read that leaves `doctor` out, and that push arrives before the new session's first `init`.
- [ ] D10. The same filtering applies when the reopened session's first list arrives by `commands_changed`.
- [ ] D11. The new session's first `init` replaces the seeded set. It does not add to it.
- [ ] D12. A reconnect after a beach is seeded the same way.
- [ ] D13. A Pod's first session is filtered by nothing, and one Pod's stored set never filters another Pod.
- [ ] D14. A closed Pod reports `[]` from `listSlashCommands`, even with a stored set.
- [ ] D15. A beached Pod reports `[]` from `listSlashCommands`, even with a stored set.
- [ ] D16. On a reopened Pod, before its first `init`, `listSlashCommands` equals the seeded first push.
- [ ] D17. If the store read fails when a session starts, PodManager logs one warn naming the Pod and the open still succeeds, with nothing filtered.
- [ ] D18. If a store write fails, it logs an error naming the Pod and costs neither the push nor the stream.
- [ ] D19. Three docblocks state the new rule in place: rule 2 of `slash-commands.ts`, `PodSession.commands`, and the `pods.commands` docblock in `ipc.ts`.

Whole tree (T3)
- [ ] D20. No renderer change: `git diff --stat 7026037 HEAD -- src/renderer` prints nothing.
- [ ] D21. `SHIPPED_BLOB` in `migration-frozen.test.ts` records migration 10 at T1's commit, and the guard passes for migrations 1 through 10 with none skipped.
- [ ] D22. `npm run typecheck` exits 0, and the whole suite passes in the worktree.
- [ ] D23. No file under `src`, `tests` or `probe` cites this session or a `.sir/sessions` path.

Orchestrator
- [ ] D24. H1, a human check. **Launch:** `npm --prefix <worktree> run dev` opens the real profile database and applies migration 10 to it, which cannot be undone. Until this PR merges, a build from `main` refuses that database with `SCHEMA_MISMATCH`. **Steps:** open a Pod, type `/`, and note the commands the list offers. Send one turn, then type `/` again; the terminal-only commands are now gone from the list. Close the Pod and reopen it, then type `/` before sending anything. **Predicted:** the list appears once the command read answers, and the commands that disappeared after the first turn are still absent.
- [ ] D25. The Gate 3 backlog edit takes "persisting command lists" out of the deferred-features row of session `20261112-2120-composer-slash-autocomplete`. The row's proposed text is quoted in `coverage.md`.
- [ ] D26. The Gate 3 backlog edit narrows F6 of session `20261112-2120-composer-slash-autocomplete` to a Pod's first session, which has nothing stored. The row's proposed text is quoted in `coverage.md`.

## Scope

The store gets migration 10 and the two `EventStore` members of contract C2. `SlashCommandState` can be constructed with a stored terminal set. `PodManager` reads the set when a session starts and writes it on every `init`. The migration tests move to a head of 10, and the frozen-migration guard records migration 10.

### Not in scope

- Persisting the command catalog. Gate 1 declined it (E1). Contract C1 gives the new table only `pod_id` and `names`, and T1 C8 and C9 pin that the migration adds nothing else.
- Commands for Calf lanes. They are blocked by deferred Calf steering (`sendToAgent` returns `{ supported: false }`), and the deferred-features row keeps them.
- Any renderer change. T3 C7 pins it.
- A Pod's first session still shows terminal-only commands until its first `init`. F6 stays open, narrowed (D26).
- `STORE_METHODS` in `tests/unit/store/schema.test.ts` omits `latestClearSeq`, so the test titled "exposes exactly the contract methods" checks less than its title says. The architect found this at decomposition, and it is not fixed here. It is carried to the backlog at Gate 3.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| New table, or a column on `pods`? | A new table, `pod_terminal_slash_commands`, keyed by Pod id | 1 | `pods` has been rebuilt by create-copy-drop-rename 4 times (`grep -c "^CREATE TABLE pods_new" src/main/store/schema.ts` prints 4: migrations 2, 3, 6, 8), and each rebuild lists every column. A child table survives a rebuild because `migrate()` suspends foreign keys (`sqlite-event-store.ts:126-141`) |
| What shape is the stored value? | One row per Pod, `names` a JSON array of strings | 1 | `env_overrides` and `events.payload` are JSON TEXT, and `rows.ts:68-70` throws `IO` on corrupt JSON |
| How does a stored set go when its Pod is deleted? | `ON DELETE CASCADE`, which `PRAGMA foreign_keys = ON` arms | 1 | `sqlite-event-store.ts:81`, `:240-245` (`deletePod` deletes the `pods` row only) |
| What does a read for an unknown Pod return? | `[]` | 1 | `readEvents` returns nothing for an unknown Pod (`sqlite-event-store.ts:397`) |
| What does a write for an unknown Pod do? | It is pre-checked and throws `NOT_FOUND` | 1 | The `createLane` precedent, `sqlite-event-store.ts:253-256` |
| Is every `init` written, or only an `init` that changes the set? | Every `init` | 4 | Judgment: the plainest reading of "the latest init replaces" (discussion.md, Decisions) |
| What happens when the store read fails as a session starts? | One warn naming the Pod, an empty seed, and the open continues | 1, 4 | `#readSlashCommands` warns and continues (`pod-manager.ts:868-890`). Continuing the open is judgment |
| What happens when a store write fails? | Its own `guard`, an error log, and neither the push nor the stream is lost | 1 | The separate-guard pattern at `pod-manager.ts:1420-1430` |
| Does the write move `lastActiveAt`? | No. It never touches the `pods` row | 1 | `updatePod` restamps `lastActiveAt` unless it is supplied (`event-store.ts:130`), and lessons.md:25 records that restamp as a hazard |
| Must the pod-manager store spy list the new mutator? | Yes | 1 | Its docblock reads "Every store method that MUTATES" (`tests/unit/pod-manager/helpers.ts:168`) |
| Can the tasks build concurrently? | The toolchain could: `tsc --noEmit` writes nothing, and vitest writes only its `.vite` cache. The chain is serial anyway | 1 | T2 needs T1's store members, and T3 needs T1's commit hash. Both are in `dependsOn` |
| Where do the injected defects land? | T1 in `schema.ts` and `sqlite-event-store.ts`. T2 in `pod-manager.ts` and `slash-commands.ts`, plus one reviewer-run injection in T1's `sqlite-event-store.ts` (T2 C23). T3 in its own test file | 1 | The manifest's demonstration criteria. Every injector runs before every later task's repo-wide command |
| Can T1's repo-wide criteria hold before T2 and T3 edit their files? | Yes. `migration-frozen.test.ts` iterates a literal `[1..9]` list, and `StoreWrite` is a plain union with no exhaustiveness check | 1 | `migration-frozen.test.ts:157`, `tests/unit/pod-manager/helpers.ts:169-177` |

## Contracts

- [C1 — migration 10](contracts/migration-10.md)
- [C2 — `EventStore.getTerminalSlashCommands` / `setTerminalSlashCommands`](contracts/event-store-terminal-slash-commands.ts)

The `SlashCommandState` seeding API has no contract, because T2 owns both of its sides.

## Open questions

None.
