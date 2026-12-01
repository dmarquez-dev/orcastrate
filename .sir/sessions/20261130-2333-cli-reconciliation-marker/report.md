sir-sdlc 1.0.58 — Gate 3 report — Small

**Decisions needed:** none — the one escalation this session raised (E1) was answered, with no deferred action.

## 2. Acceptance criteria

- **C1** · met · red step, reviewer-reproduced: `general system branch: a top-level subtypeMarker never reaches the stored data` (src/main/lane/lane-router.test.ts:658) routes `hook_started` with a top-level marker and asserts no `subtypeMarker` key; it passes, and against base lane-router.ts it fails at :663 with "Received: startup_reconciliation".
- **C2** · met · reviewer-reproduced: four tests, at lane-router.test.ts:678 (task_progress, also asserting the Calf's `laneId`, so the lane-resolved branch), :712 (tool_progress), :727 (rate_limit_event, marker inside `rate_limit_info`) and :752 (result); all pass, and all four fail against base.
- **C3** · met · red step, reviewer-reproduced: lane-router.test.ts:766 asserts exactly one `malformed` event and no `system` event; it passes, and against base it fails at :770 ("Expected malformed, Received system").
- **C4** · met · amended (A1): lane-router.ts:90 imports `STARTUP_RECONCILIATION_SUBTYPE` from `../../shared/startup-reconciliation-notice`; a grep for `startup_reconciliation` over src/main/lane finds no match; purity.test.ts:49 holds `PERMITTED_SHARED_MODULES`, one exact string matched with `includes`, with its reason at :37-48; `git status --porcelain -- tests src/shared` is empty, so marker-single-definition.test.ts is unchanged; purity (7 tests) and marker-single-definition (5 tests) pass. The implementer also injected `import type {} from '../../shared/fork-eligibility'` into messages.ts and purity.test.ts failed 1 of 7, then reverted.
- **C5** · met · reviewer-reproduced: `cliData` (lane-router.ts:875) spreads into a new object before the `delete`, and the test at lane-router.test.ts:777 asserts the input message, its `rate_limit_info` and the stored `raw` keep the marker; changing `{ ...value }` to `value` in a scratch copy failed that test alone at :785 (1 failed, 8 passed).
- **C6** · met: transcript-filter.test.ts:256 builds a `hook_started` system event whose `data` lacks `subtypeMarker` and asserts it is not the notice, hidden in `conversation` mode and shown in `everything` mode; it passes (22 tests). It describes behaviour the filter already had, and no criterion requires it to be red.
- **C7** · met · red step, reviewer-reproduced: the reviewer exported the base tree (`git archive 3710cc5`) into scratch with the new lane-router.test.ts and ran `-t "cannot pose"`: `Tests 7 failed | 2 passed | 51 skipped (60)`, matching the implementer's red step; the two that pass are the absent-`rate_limit_info` and no-mutation tests, which base does not violate.
- **C8** · met: the diffs of lane-router.test.ts and transcript-filter.test.ts hold only added lines; the scoped run gives 60 = 51 + 9 and 22 = 21 + 1, all passing.
- **C9** · met: the `cliData` doc comment (lane-router.ts:857-873) opens "CLI-SOURCED `data` NEVER CARRIES `subtypeMarker`" and explains the renderer exemption and that the one legitimate writer bypasses the router; it cites no session id and no `.sir` path.
- **C10** · met: `npm --prefix <repo> run typecheck` exited 0 (node and web); `npm --prefix <repo> test` gave `Test Files 189 passed (189)`, `Tests 3033 passed (3033)`.

**Human checks:** none — the change is to how the main-process router stores CLI lines, covered by unit tests, and no real CLI message is known to carry the marker.

## 3. What ran

- **T1** · sir-backend-engineer (two dispatches: the first built the change and raised E1, the second applied E1's answer), then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · uncommitted until approval
- Escalation E1 (ambiguous): `src/main/lane/purity.test.ts` limited lane imports to siblings and `shared/contracts/`, and `tests/unit/pod-manager/marker-single-definition.test.ts` allows one declaration of the literal; the first dispatch's local copy failed the second guard (2 failed of 3034 in the full suite). Answered: widen the purity rule to permit `../../shared/startup-reconciliation-notice` by name.
- Amendments: 1. A1 changed C4 from "the router's marker literal lives in src/main/lane/ and a test asserts it equals the shared constant; purity.test.ts is unchanged" to "the router imports the shared constant and declares no copy; purity.test.ts permits that one module by name with its reason; marker-single-definition.test.ts is unchanged", authorised by E1.
- Change surface: the working tree against `HEAD` on branch `fix/cli-reconciliation-marker`, `git diff --stat HEAD -- src/main/lane/lane-router.ts src/main/lane/messages.ts src/main/lane/lane-router.test.ts src/main/lane/purity.test.ts src/renderer/src/transcript/transcript-filter.test.ts`: 5 files changed, 255 insertions, 9 deletions. `git status --short` over the same paths shows all five modified and no new file. The full diff is `git diff HEAD --` over those paths.
- GitHub performs the merge after this gate, through the pull request, so there is no local merged-tree comparison.
- Backlog: the row from 20261123-0710-bash-lanes-and-frame-sends that opens "Stop a CLI message from posing as the startup-reconciliation notice" is closed by this diff · applied after approval.

## 4. Advisory findings

- test and CI concerns: 1
  - src/main/lane/purity.test.ts:65: `importSpecifiers` does not match a bare side-effect import (`import 'node:fs';`), so such an import escapes both the forbidden-module and the permitted-import checks; the reviewer confirmed it with a node check of the three regexes. It predates this change, and the diff does not touch the function.
