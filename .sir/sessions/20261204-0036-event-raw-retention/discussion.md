# event-raw-retention

Stop the profile database's `events` table from growing with a second copy of every stream message. The store stops persisting `events.raw`, and migration 9 clears the `raw` already stored. This is backlog row `.sir/backlog.md:38` (20261202-2053-composer-exit-command).

## Context

- PR mode, `gh` ready (preflight at `5fe4e18`). No `CLAUDE.md` or auto-memory line overrides the closeout.
- Row :38 was the only actionable backlog row at `5fe4e18`. The other ten were skipped: :28-:31 are MVP-deferred design items, :32 (F1) needs a design per level, :33 (F3) needs a live CLI capture, :34 (F5) is an open design decision, :35 (F6) waits on the SDK surface, :36 lists deferred autocomplete features, and :37 applies only if the SDK changes.
- Figures from 20261202-2053-composer-exit-command, not re-measured: `raw` totalled 17,351,826 bytes against `payload` 10,254,363 (about 1.7 times), and the heaviest day added 25 MB.
- Who reads `raw`, measured at `5fe4e18`: `git grep -nE "\.raw\b|\['raw'\]|raw\?:|raw:" -- src ":!*.test.ts" ":!*.test.tsx"` hits only the store's encode/decode (`src/main/store/rows.ts:124-133`; the column is `raw TEXT` at `src/main/store/schema.ts:555`, written by the insert at `src/main/store/sqlite-event-store.ts:355`), the router setting it (`src/main/lane/lane-router.ts:959`), the `unreadable`-block `raw` in `src/main/lane/messages.ts` (a different field), and the contract field `raw?: unknown` (`src/shared/contracts/events.ts:380`, docblock `:375-379`). Nothing in the renderer reads it. The same pattern matched `row.raw` at `rows.ts:124`, so the instrument can see a reader. `git grep` over `probe`, `scripts` and `docs/superpowers/specs` for a `.raw` read or a SQL select of `raw` printed nothing; that search had no positive control.
- Eight migrations exist at `5fe4e18` (`src/main/store/schema.ts:1059-1066`). `tests/unit/store/migration-frozen.test.ts` guards shipped migrations. Migration tests 2 through 8 and `tests/unit/store/events.test.ts` mention `raw` (`git grep -lw raw -- tests`).
- Lessons that bind: `.sir/lessons.md:46` (a worktree `npm run dev` applies the migration to the real profile), `:47` (predict `applied` for a migration constant's contract row), `:20` (a store criterion that claims a rollback names its injected defect), `:31` (run the full suite as `npm --prefix <worktree> test`).

## Decisions

- **Track: Standard** (Gate 1).
- **E1** (`expensive-to-reverse`, answered at Gate 1): stop writing `raw`, and migration 9 sets `raw` to NULL on every existing row. This cannot be undone on the user's profile.
- **Defaults stated on the card and approved with it:**
  - The router still attaches `raw` to events in memory. Its tests and the live push are unchanged. Only the store stops persisting `raw`, so events read back from the store carry no `raw`.
  - The `raw` column stays in the table as NULL. There is no table rebuild and no `VACUUM`, so the file does not shrink; SQLite reuses the freed pages for new rows.
  - Migration 9 follows the frozen-migration rule. Its contract row is predicted `applied`.
  - Implementers and the reviewer run on `opus`, and `sir-git` on `haiku`.
- No human check is planned. Migration 9 runs on the user's real profile the first time the app starts after the merge, or from a worktree `npm run dev`.
- Branch `chore/event-raw-retention`, type `chore`.

## Carry to Gate 3

- Backlog row :38 is removed if the session delivers both halves.
