# Retired lessons

<!-- Lessons that stopped being true, kept for a while in case a session meets the trap
     again. One line per retired lesson: the original `lessons.md` line verbatim, then
     ` — retired <YYYY-MM-DD> after <session id>: <reason>; evidence: <command or file:line>`.
     `<session id>` is the last wrapped session at the time of retirement, or `none`
     when `.sir/log.md` has no session line; a line retired `after none` never purges.

     Purge rule: a line is deleted once `upkeep.retiredRetentionSessions` wrapped
     sessions have run after `<session id>`; tend lines do not count.

     Restore rule: if a session meets a trap a retired lesson describes, wrap moves
     the line back to `lessons.md` with ` [restored <YYYY-MM-DD> <session id>]`
     instead of writing a new lesson. Check by grepping this file for the lesson's
     anchor before appending.

     Never create this file empty: it is made on the first retirement, and only then. -->

<!-- Example: 2026-10-26 20261026-1238-oauth-login [project] The token cache lives in `src/auth/cache.ts`. — retired 2026-11-18 after 20261117-0900-cache-move: the cache moved to `src/session/cache.ts`; evidence: git log --diff-filter=D -- src/auth/cache.ts -->

2026-11-20 20261119-2021-permission-modes-from-sdk [framework] The contract-operation search's definition-site pattern (`type <Name>`) also matched the inline type import `import { type PermissionModeOption, … }` in `src/renderer/src/pods/NewPodDialog.tsx`, so the consumer was dropped as a second definition site and the row nearly went to the fallback search. A `git grep -nw` before writing the row found the real call at `NewPodDialog.tsx:66` (absent at base, so plain `called`). Exclude type-only import specifiers from a definition-site match, and positive-control the search on an operation with a known external consumer. (anchor: src/renderer/src/pods/NewPodDialog.tsx) — retired 2026-12-21 after 20261219-0055-calf-close-signal-spec: redundant-plugin, the contract-operation search now states that `import { type X }`, `import type { X }` and `export type { X } from` are neither a definition site nor a call site, citing this lesson's own incident; evidence: plugin:skills/sir-phase-review/SKILL.md:45
2026-11-25 20261124-0127-elapsed-since-resume,20261202-0008-clear-boundary-marker [framework] Gate 2 predicted `called` for the `MIGRATION_7` contract row, but a migration constant has no call site: its only whole-word reference is the `MIGRATIONS` entry in its own file, and T4's consumer reads it through `shippedMigration(7)`, which builds the name, so the end-state search filed the row `applied` and the prediction refuted. The same happened to four string constants in `src/shared/conversation-boundary.ts`, read by the renderer only through the `CONVERSATION_BOUNDARY_MARKERS` list in `transcript-filter.ts` and the `DIVIDER_COPY` map in `TranscriptEventItem.tsx`. Predict `applied` at Gate 2 for any constant (a migration, a marker, a copy string) whose consumers hold it in a list, map or table, and name in the row how its consumer reaches it. (anchor: src/main/store/schema.ts, tests/unit/store/migration-frozen.test.ts, src/shared/conversation-boundary.ts) — retired 2026-12-21 after 20261219-0055-calf-close-signal-spec: redundant-plugin, Gate 2 coverage now says to predict `applied` for an operation referenced only as data in a list, table or map literal, naming a migration constant `migrate()` applies; evidence: plugin:skills/sir-phase-spec/SKILL.md:114
2026-12-03 20261202-2053-composer-exit-command [framework] Gate 3 first wrote every contract-operation caller as new on the reasoning that every operation was new, but C3 `sendComposer` and `disabledReason` extend members that already existed at base, and `App.tsx`'s `sendComposer` caller was there before the session, so that row is `called (pre-existing)`. Run the base-ref `git grep -nw` for every operation, including ones a contract presents as new behaviour, before writing a caller as new. (anchor: src/renderer/src/App.tsx) — retired 2026-12-21 after 20261219-0055-calf-close-signal-spec: redundant-plugin, the contract-operation search labels every surviving caller from history, `called (pre-existing)` where it is already at the session's base ref, never from which search found it; evidence: plugin:skills/sir-phase-review/SKILL.md:45
