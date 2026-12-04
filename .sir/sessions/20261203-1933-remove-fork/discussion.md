# Remove the Pod fork feature

Remove Pod forking end to end: the user does not expect to use it (backlog row
`2026-11-20 20261119-2021-permission-modes-from-sdk Remove fork …`, line 38 of
`.sir/backlog.md` at `b76ddf4`). The two ancestry columns migration 5 added are
dropped by a new migration 8 that rebuilds `pods`.

## Context

- Base `main` at `b76ddf4`. PR mode; preflight reported `gh` ready and no CLAUDE.md or auto-memory override lines.
- Measured this session with the Grep tool over `src`, `tests` and `probe`: 23 files match `forkPod|fork-control|fork-eligibility|ForkEligib`; 51 files match `\b[Ff]ork` (a broader census that also hits migration tests and prose; the spec phase sorts which of them change).
- Fork's reach at base: the Pod-tab control (`src/renderer/src/pods/PodTab.tsx`, `PodBar.tsx`, `PodsChrome.tsx`, `fork-control.ts`), `src/shared/fork-eligibility.ts`, `forkPod` in `src/main/pod-manager/pod-manager.ts` and `src/main/store/sqlite-event-store.ts` with its contract in `src/shared/contracts/event-store.ts`, the IPC channel (`src/shared/contracts/ipc.ts`, `src/preload/api.ts`, `src/main/ipc/handlers.ts`, `src/renderer/src/test-utils/stub-api.ts`), the store action (`src/renderer/src/state/store.ts`, `src/renderer/src/contracts/renderer-state.ts`), `src/main/pod/fork-session.ts` (re-exported by `src/main/pod/index.ts:10-11`), and the throwaway probe `probe/verify-fork-session.ts` with `probe/evidence/fork-session.json`.
- `forkedFromPodId` / `forkedFromCcSessionId` are fields of `Pod` in `src/shared/contracts/events.ts:230-237`, mapped in `src/main/store/rows.ts`.
- Schema at base: migrations 1–7 in `src/main/store/schema.ts:941-947`. Migration 5 (`schema.ts:816-823`) added `forked_from_pod_id` (self-referencing FK, `ON DELETE SET NULL`), `forked_from_cc_session_id`, and partial index `idx_pods_forked_from`; migration 6 (`MIGRATION_6` at `schema.ts:877`, docblock from `:827`) rebuilt `pods` and carried both columns, the FK and the index forward. Migration 8 rebuilds `pods` the same way, so `MIGRATION_6` is the in-repo precedent for its shape.
- The previous session, 20261202-2053-composer-exit-command, left fork in place on purpose (its E4 at Gate 1).
- Lessons that bind here: a migration applies to the user's real profile db as soon as a human check launches the dev app from the worktree (lessons.md, 20261124-0127-elapsed-since-resume), and a migration constant's consumers reach it through a table, so predict `applied`, not `called`, for its contract row (lessons.md, 20261124-0127 / 20261202-0008). The store rollback lesson (20261106-0120-fork-hardening) concerns `forkPod` and stops applying once it is removed.

## Decisions

- Track: Standard (Gate 1, confirmed).
- Branch: `chore/remove-fork`, branchType `chore` (shown on the card, not corrected).
- E1 (escalation, reason `expensive-to-reverse`, raised at Gate 1). Question: migration 5 added `pods.forked_from_pod_id` and `pods.forked_from_cc_session_id` (`schema.ts:816-823`); with fork removed, what happens to them? Options as presented, ranked: (1) keep the columns, stop reading and writing them, and drop the `forkedFrom` fields from the Pod contract — recommended; (2) keep the columns and keep the `forkedFrom` fields on Pod read-only; (3) add migration 8 that rebuilds `pods` without them. **Answer: option 3 — add migration 8 that rebuilds `pods` without the two ancestry columns** (and so without `idx_pods_forked_from` and the self-referencing FK). The spec must carry E1 into `state.json`'s `escalations` with these options and this answer.
- Consequence of E1: the `forkedFrom*` fields leave the `Pod` contract and `rows.ts`; migrations 1–7 are not edited (the frozen-migration guard, `tests/unit/store/migration-frozen.test.ts`, pins them); migration 8 needs its own test in the shape of the existing `tests/unit/store/migration-*.test.ts` suites, preserving every other column and row of `pods`, and its FK/index state.
- The Gate 3 human check's launch step must say that starting the dev app from the worktree applies migration 8 to the real profile db, and that only discarding the file undoes it.
- Defaults the user let stand at Gate 1: remove `src/main/pod/fork-session.ts` and its re-exports, and the probe `probe/verify-fork-session.ts` with `probe/evidence/fork-session.json`; migration 5's prose in `schema.ts` stays as written; done check is `git grep -nw forkPod -- src` printing nothing, plus a test for each removed control's absence; implementers and reviewers on opus, sir-git on haiku.
- Human check predicted: in the dev app, an open Pod's tab and the Pod bar show no fork control, and opening, sending to and stopping a Pod still work.
- On wrap, backlog line 38 is closed by this session; line 39 (events retention) stays open for the next one.
