# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3.

     Every `|` inside a cell is written `\|` — an evidence cell naming a
     `grep ... | wc -l` otherwise splits the row. After writing, mask every
     `\|` and then check that each data row's field count equals the
     header's: a count that splits on raw bytes counts the escape too and
     rejects a row that renders correctly. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| D1 Migration 10 adds the table (shape only), appended; migrations 1-9 untouched | T1 (C1-C3, C12) | covered | met (`reviews/T1.md`: C1-C3, C12 met; T1 33/33 met) |
| D2 migration-10 test: shape, FK cascade, empty, rows and DDL unchanged, one version row, fresh = upgraded | T1 (C6-C11, C13) | covered | met (`reviews/T1.md`: C6-C11, C13 met; T1 33/33 met) |
| D3 set replaces; get returns the order written, or `[]` | T1 (C14-C18) | covered | met (`reviews/T1.md`: C14-C18 met; T1 33/33 met) |
| D4 per-Pod; unknown Pod NOT_FOUND writes nothing; Pod row unchanged | T1 (C19-C21) | covered | met (`reviews/T1.md`: C19-C21 met; T1 33/33 met) |
| D5 deleting a Pod deletes its set only | T1 (C22, C24e) | covered | met (`reviews/T1.md`: C22, C24 met; T1 33/33 met) |
| D6 corrupt stored value throws IO | T1 (C23, C24f-g) | covered | met (`reviews/T1.md`: C23, C24 met; T1 33/33 met) |
| D7 head pins at 10, no test removed, titles accurate | T1 (C25-C28) | covered | met (`reviews/T1.md`: C25-C28 met; T1 33/33 met) |
| D8 every init stores its string members; missing or non-array stores `[]` | T2 (C7-C10, C22c-d) | covered | met (`reviews/T2.md`: C7-C10, C22 met; T2 29/29 met) |
| D9 reopened Pod's first push (initial read) filtered by the stored set before its first init | T2 (C11, C22a) | covered | met (`reviews/T2.md`: C11, C22 met; T2 29/29 met) |
| D10 same filtering when the first list arrives by `commands_changed` | T2 (C12) | covered | met (`reviews/T2.md`: C12 met; T2 29/29 met) |
| D11 new session's first init replaces the seeded set | T2 (C3, C13, C22b) | covered | met (`reviews/T2.md`: C3, C13, C22 met; T2 29/29 met) |
| D12 reconnect after a beach is seeded | T2 (C15) | covered | met (`reviews/T2.md`: C15 met; T2 29/29 met) |
| D13 first session filtered by nothing; stored set is per Pod | T2 (C18, C23) | covered | met (`reviews/T2.md`: C18, C23 met; T2 29/29 met) |
| D14 closed Pod reports `[]` with a stored set | T2 (C16, C22g) | covered | met (`reviews/T2.md`: C16, C22 met; T2 29/29 met) |
| D15 beached Pod reports `[]` with a stored set | T2 (C14, C22g) | covered | met (`reviews/T2.md`: C14, C22 met; T2 29/29 met) |
| D16 pull on a reopened Pod equals its seeded push | T2 (C17) | covered | met (`reviews/T2.md`: C17 met; T2 29/29 met) |
| D17 store read failure at open: one warn, open succeeds | T2 (C19, C22e) | covered | met (`reviews/T2.md`: C19, C22 met; T2 29/29 met) |
| D18 store write failure costs neither push nor stream | T2 (C20, C22f) | covered | met (`reviews/T2.md`: C20, C22 met; T2 29/29 met) |
| D19 docblocks state the new rule (slash-commands.ts rule 2, `PodSession.commands`, ipc.ts) | T2 (C4-C6) | covered | met (`reviews/T2.md`: C4-C6 met; T2 29/29 met) |
| D20 no renderer change | T3 (C7) | covered | met (`reviews/T3.md`: C7 met; T3 10/10 met) |
| D21 migration 10 in `SHIPPED_BLOB`, guard passes 1-10 none skipped | T3 (C1-C6) | covered | met (`reviews/T3.md`: C1-C6 met; T3 10/10 met) |
| D22 typecheck and whole suite pass | T3 (C8-C9); also T1 C31, T2 C28 | covered | met (`reviews/T3.md`: C8-C9 met, 201 files / 3308 tests; T1 C31 and T2 C28 met) |
| D23 no `.sir` citation in src, tests, probe | T1 C30, T2 C26, T3 C10 | covered | met (T1 C30, T2 C26, T3 C10 met) |
| D24 H1 human check (reopen, `/` before sending: terminal-only commands absent); launch step warns migration 10 is applied to the real profile DB | orchestrator | covered; asked at Gate 3 as a human check; end state is the user's answer | met: human check H1 passed at Gate 3, run by the user with `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261209-2053-persist-slash-commands run dev` at branch tip `8a9b164` |
| D25 backlog: deferred-features row of `20261112-2120-composer-slash-autocomplete` loses "persisting command lists". Proposed text: `2026-11-13 20261112-2120-composer-slash-autocomplete Deferred, not execution gaps, from the slash-command autocomplete spec: commands for Calf lanes.` | orchestrator | covered; Gate 3 confirms this wording, then the records commit carries it; the approved report shows `pending` and the fill after approval reads `applied in the records commit` (lessons.md:21, :66) | applied in the records commit: confirmed as quoted at Gate 3; `.sir/backlog.md` line 36 reads the proposed text |
| D26 backlog: F6 of `20261112-2120-composer-slash-autocomplete` narrowed. Proposed text: ``2026-11-13 20261112-2120-composer-slash-autocomplete F6: terminal-only commands are offered before a Pod's first turn, because the SDK carries `terminal_slash_commands` only on `system`/`init` (`SDKControlInitializeResponse` has no terminal field). Blocker: the SDK surface. Each Pod's latest init's terminal set is now stored and seeds its next session (20261209-2053-persist-slash-commands), so this holds only for a Pod's first session, which has nothing stored.`` | orchestrator | covered; Gate 3 confirms this wording, then the records commit carries it; the approved report shows `pending` and the fill after approval reads `applied in the records commit` (lessons.md:21, :66) | applied in the records commit: confirmed as quoted at Gate 3; `.sir/backlog.md` line 35 reads the proposed text |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| C1 `MIGRATION_10` | T1 (`src/main/store/schema.ts:1125`) | T3 (`SHIPPED_BLOB[10]`, `shippedMigration(10)`); runtime `migrate()` through `MIGRATIONS` | covered; predicted `applied` (read through the `MIGRATIONS` list, never called by name; lessons.md:47) | applied: its one other whole-word reference is the `MIGRATIONS` entry `{ version: 10, sql: MIGRATION_10 }` at `schema.ts:1148`, read by `migrate()` (`git grep -nw MIGRATION_10 feat/persist-slash-commands -- src tests probe` at `8a9b164`); prediction confirmed |
| C2 `getTerminalSlashCommands` | T1 (`src/main/store/sqlite-event-store.ts:472`) | T2 (`PodManager.#start` seed) | covered; predicted `called` | called: `src/main/pod-manager/pod-manager.ts:853` (T2's file; absent at base `7026037`, where the same `git grep -nw` prints nothing); prediction confirmed |
| C2 `setTerminalSlashCommands` | T1 (`src/main/store/sqlite-event-store.ts:497`) | T2 (`PodManager` `onMessage` persistence guard) | covered; predicted `called` | called: `src/main/pod-manager/pod-manager.ts:1460` (T2's file; absent at base `7026037`); prediction confirmed |
