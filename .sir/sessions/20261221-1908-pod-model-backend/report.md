sir-sdlc 1.0.62 — Gate 3 report — 20261221-1908-pod-model-backend

## 1. Decisions needed

**D1:** append E2's deferred row (automated downloadable builds) to `.sir/backlog.md`, as the user worded it at Gate 1? Re-measured at `9083873`: there is still no `.github/` directory, and `electron-builder.yml` still has the `nsis` target under `win`.

- **Append as written** ← *recommended*: the user deferred this work at Gate 1 (E2) to its own session, and this is its one recorded option: "Automated downloadable builds: add a GitHub Actions workflow that runs on each push to `main` (a merged PR). It runs the typecheck, the test suite, and `electron-builder` for Windows, using the NSIS target already in `electron-builder.yml`, and publishes the installer as a download (a workflow artifact or a GitHub Release). At `0e27518` there is no `.github/` directory, and `build:unpack` runs only `electron-builder --dir`. This needs its own session to decide: artifact or Release, versioning, code signing (an unsigned NSIS installer triggers SmartScreen), and whether `better-sqlite3`'s unpacked native module builds on a hosted Windows runner."
- **Drop the row**: nothing in this session depends on it, and the user can file it again later.

## 2. Acceptance criteria

- **T1** · backend · 24 criteria · 24 met
- **T2** · database · 30 criteria · 30 met
- **T3** · backend · 40 criteria · 40 met
- **T4** · frontend · 23 criteria · 23 met
- **T5** · frontend · 27 criteria · 27 met
- **T6** · backend · 12 criteria · 12 met
- **T7** · test · 8 criteria · 8 met

164 of 164 met. No criterion is `not met`.

Demonstrations, in the review files' own words. 97 criteria rest on the 40 demonstrations below, and 3 more are the amended criteria listed after them. One of the three, T3 C40, also carries a demonstration tag, so 98 criteria carry one.

- **T1 C3, C5, C6, C7, C8, C10, C11, C13, C16, C18, C19, C20, C24** · red step: red step in the implementer's red.log (`Tests  26 failed (26)`, 26 `×` lines)
- **T1 C9** · injected defect: injection 1 at pod-backend.ts:285 (Vertex sorted first) failed exactly this test, cmp 0
- **T1 C12, C14** · injected defect: injection 2 (deleting pod-backend.ts:340 `...outrankingSelectorNamesOf(input.backend),`) failed it, cmp 0
- **T1 C15** · reviewer-reproduced: injection 3 at pod-backend.ts:226 (`PROTECTED_NAMES.some((name) => name === key)`): `Tests  1 failed | 25 passed (26)`, `AssertionError: expected false to be true` at test :274; reverted, cmp 0, re-run 26 passed
- **T1 C17** · injected defect: injection 4 (deleting the loop at pod-backend.ts:404-406) failed it; its first revert missed, was fixed, cmp 0 before anything else ran
- **T2 C6, C11** · injected defect: I2 (`schema.ts:1193`) fails at :306 with `FOREIGN KEY constraint failed` on `deletePod`
- **T2 C8** · injected defect: I1 failed at :234, the pods deep-equal
- **T2 C18** · injected defect: I3 failed at :69
- **T2 C19** · reviewer-reproduced: `return write();` at `sqlite-event-store.ts:218` failed only this test, `expected 1 to be +0` at :93 (the pods row count); revert cmp 0
- **T2 C20** · reviewer-reproduced: `return write();` at `sqlite-event-store.ts:282` failed only this test on the `getPod` deep-equal at :112; revert cmp 0
- **T2 C21** · injected defect: I6 at :267 failed at :125
- **T2 C22** · injected defect: I7 at :274 failed on keep-B at :144
- **T2 C24** · injected defect: I8 `changes < 0` failed at :171, `CONFLICT` vs `NOT_FOUND`
- **T2 C25** · reviewer-reproduced: (a) keeping `last_active_at` on a model-only patch at `sqlite-event-store.ts:259` failed at :187; (b) refreshing also when `patch.secrets !== undefined` at :258 failed at :204; each alone, reverted cmp 0
- **T3 C4, C6, C7, C8, C9, C11, C12, C14, C17, C18, C19, C21, C22, C24, C26, C29, C30, C31, C32, C33** · red step: red totals (46 failed + 2 by I3 = 48 new tests) match the implementer's red.txt
- **T3 C3** · injected defect: I1 failed at `:27` `result.ok`
- **T3 C5** · injected defect: I2 failed at `:27` via `:86`
- **T3 C10** · injected defect: I3 (type-valid, `exactOptionalPropertyTypes: false` at `tsconfig.node.json:39`) failed both on their `'model' in` assertions
- **T3 C13** · injected defect; reviewer-reproduced: reviewer reproduced I4 at `pod-manager.ts:658`, failing at `:67` `expected true to be false`; revert cmp 0
- **T3 C15** · injected defect: I5 failed at `:257`
- **T3 C16** · injected defect: I6 failed at `:268` only
- **T3 C20** · injected defect: I7 failed with `expected 'IO' to be 'UNSUPPORTED'`
- **T3 C23** · injected defect; reviewer-reproduced: reviewer reproduced I8 (catch body → `continue;`, `pod-manager.ts:871`), failing at `:290` `expected 1 to be +0`; revert cmp 0
- **T3 C25** · injected defect: I9 at `secret-cipher.ts:45` failed at `:52`
- **T3 C27** · injected defect: I10 failed at `:47`
- **T3 C28** · injected defect: I11 failed at `:66`
- **T4 C4, C6, C7, C9, C10, C11, C12, C13, C17, C23** · red step: red steps 6/6, 16/16, and 6 in the dialog file
- **T4 C5** · reviewer-reproduced: dropping `normalizeModel` at `backend-form-state.ts:116` fails the `toEqual` at `backend-form-state.test.ts:62` with `-"model": null / +"model": ""`; 1 failed, 5 passed; revert cmp 0
- **T4 C8** · injected defect: injection at the only `backendDefinitionOf(` call, `BackendForm.tsx:42`, type-valid
- **T4 C15** · reviewer-reproduced: `secrets: {}` at `NewPodDialog.tsx:170` fails the `toStrictEqual` at `NewPodDialog.test.tsx:381` with `- "ANTHROPIC_AUTH_TOKEN": "tok"`; 1 failed, 23 passed; revert cmp 0
- **T4 C16** · injected defect: injection deletes the conjunct at `NewPodDialog.tsx:139` feeding `disabled={!canSubmit}` (:311)
- **T4 C20** · injected defect: the census reads the file (`font-weight: 600` at `.hint` :56 failed the weight scan)
- **T5 C3, C4, C5, C6, C8, C9, C10, C11, C12, C14, C15, C17, C18, C19, C20, C22** · red step: every new test has a red step
- **T5 C7** · injected defect; red step: injection at `PodSettingsDialog.tsx:79` fails at `PodsChrome.test.tsx:178` `custom.checked`, the criterion's assertion
- **T5 C13** · reviewer-reproduced: the named injection (`storedSecretNames={[]}` at `PodSettingsDialog.tsx:128`) fails on the `getByRole` lookup for Clear at `PodsChrome.test.tsx:236`; a second reviewer injection at the save site (`backendFormRequest(form, [])` at `PodSettingsDialog.tsx:92`) fails on the `secrets` assertion at :240; both reverted, cmp 0
- **T5 C16** · injected defect; red step: injection 3 fails only at the stays-open assertion :291
- **T6 C9** · reviewer-reproduced: the grep prints 0 on D; on the base blob it printed exactly lines 141, 514, 518, 519, 520, and the near-miss base line 142 does not match
- **T6 C10** · reviewer-reproduced: the grep prints 6 lines on D (141, 210, 572, 579, 589, 595), all listed with verdicts the reviewer agrees with; on the base blob it printed the manifest's 8 lines
- **T6 C12** · reviewer-reproduced: the grep prints 0 on D (0 on base); control `grep -c safeStorage` prints 2 on D (0 on base)
- **T7 C2** · reviewer-reproduced: `model  TEXT NOT NULL` → `model  TEXT` at `src/main/store/schema.ts:1188` (the only such line); only the migration-frozen file run: exit 1, `× migration 11`; reverted, `cmp` 0 before anything else

T6's revision round 1, the Gate 3 fix of its sweep sentence (commit `1fb6f83`), was re-reviewed as round 2 in `reviews/T6.md`. C0, C4, C8, C9, C10 and C11 are met again over the new text, and so is the fix criterion: the sweep text matches C4 §6 in both corrected cases.

Amended criteria, all by amendment A1 (escalation E3): "by a red step" became "by a red step or by an injected defect".

- **T2 C30** · met · amended: I1-I9 each with file:line, command, failing test, failing assertion and cmp 0; red steps A and B; the NOT_FOUND test (`pod-model-secrets.test.ts:164`, by I8) and the v10 fixture test (`migration-11.test.ts:142`, by I9) were shown able to fail by injection
- **T3 C40** · met · amended · injected defect: I1-I11 each with site, literal, single-file run, failing test and assertion, cmp 0; the 2 new tests that passed red were shown by I3
- **T5 C27** · met · amended: three injections each with file:line, command, failing title and cmp 0; all new tests have red steps

Every criterion's verdict and evidence is in `reviews/T1.md` to `reviews/T7.md`.

**Coverage**, as mapped at Gate 2, amended where an amendment changed a contract, and checked at Gate 3: 14 of 17 definition-of-done rows are met by their covering tasks, and all 27 contract-operation rows are `called`, `called (pre-existing)` or `applied`; none is `not called`. The C3 row's predicted `applied` was confirmed. A1 changed `manifest.json` and no contract, so no row was re-derived. Exceptions:

- **DoD 15, H1** · uncovered at Gate 2, routed to a Gate 3 human check (D3) · met: H1 passed. The at-rest half was re-measured with a second instrument because the first attempt's control printed 0. With the Pod recreated and the app closed, `grep -a -c <string> C:/Users/dmarq/AppData/Roaming/orcastrate/orcastrate.db` printed 0 for `orcastrate-h1-probe`, against controls of 1 for `h1-probe-pod`, 1 for `127.0.0.1:9` and 2 for `ANTHROPIC_AUTH_TOKEN`
- **DoD 16, H2** · uncovered at Gate 2, routed to a Gate 3 human check (D3) · met: H2 passed
- **DoD 17** · uncovered at Gate 2, the orchestrator's (D3) · applied after approval: its evidence is this gate's `.sir/backlog.md` edit, removing L33 and appending D1's row

**Limits:** none — every verification command ran in the worktree.

**Human checks.** All five passed, observed in the worktree app at `9083873`. The T6 fix that followed changes only the design spec. H3's prompt to the Pod returned "Invalid API key", which shows the moved key was decrypted and reached the CLI. H1's at-rest half was re-measured as the coverage line above says. `h1-probe-pod` was left in place for that scan and can be deleted. Gate 1 listed none. H1 and H2 were added at Gate 2 by D3. H3, H4 and H5 are added here, from the reviewers' human observations in `reviews/T3.md`, `reviews/T4.md` and `reviews/T5.md`: no test runs the real `safeStorage`, the real profile database or the real layout. T3's first observation (a Pod with a stored secret starts after a close and reopen) is folded into H1. No human check is open in `.sir/backlog.md`.

Launch, read from the `dev` script in `package.json` (`electron-vite dev`) and not run here, because it opens a window on your desktop. The verification record holds no launch command.

`npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261221-1908-pod-model-backend run dev`

Before you launch it:

1. It opens your real profile database, `C:/Users/dmarq/AppData/Roaming/orcastrate/orcastrate.db`. Migration 11 applies to it at launch and cannot be undone except by restoring the file. After that, the app from the main checkout (still at `0e27518`) refuses to open the database ("database schema version 11 is newer than this build understands") until this pull request merges.
2. The startup sweep then runs over all your Pods: any `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or `AWS_BEARER_TOKEN_BEDROCK` row in a Pod's overrides is encrypted and moved out of the overrides.
3. Run H3 first, because it needs the main checkout's app before the worktree's app has ever opened the database.
4. Use throwaway Pods whose working folder is a new, empty folder, and delete each Pod when its check is done.
5. Stop the dev server before you answer the approval: the worktree is removed after the pull request merges, and a running server holds its folder open.

After the merge, the same checks run from the main checkout as `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`.

- **H3** · a token kept as a plain override at startup is moved into the encrypted store (T3's second observation)
  1. Before you launch the worktree's app at all, launch the main checkout's app: `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate run dev`.
  2. Create a Pod titled `h3-legacy-pod`, and in its environment override rows add the name `ANTHROPIC_API_KEY` with the value `orcastrate-h3-probe`. Create it, then quit the app.
  3. Launch the worktree's app with the command above, and open the settings of `h3-legacy-pod` from the gear button on its tab.
  4. Pass: the backend reads Anthropic, the API key field shows it is set, with no value shown, and the raw rows no longer hold `ANTHROPIC_API_KEY`. Fail: the raw row is still there, or the API key is not shown as set.
  5. Delete the Pod.
- **H1** · the token reaches the CLI and is stored encrypted (DoD 15)
  1. Create a Pod titled `h1-probe-pod`. Open its settings from the gear button on its tab, choose Custom base URL, set the base URL to `http://127.0.0.1:9` and the auth token to `orcastrate-h1-probe`, and save.
  2. Open the Pod and send one message. Pass: the turn fails with a connection error and no reply arrives. Fail: a reply arrives, or the Pod is marked Beached.
  3. Open its settings again. Pass: the auth token shows it is set, with no value shown.
  4. Close the Pod and open it again. Pass: it opens, and is not marked Beached.
  5. With the app still running, in Git Bash: `grep -a -c orcastrate-h1-probe "$APPDATA/orcastrate/orcastrate.db" "$APPDATA/orcastrate/orcastrate.db-wal"`. Pass: 0 for each file. Then the control `grep -a -c h1-probe-pod "$APPDATA/orcastrate/orcastrate.db" "$APPDATA/orcastrate/orcastrate.db-wal"` prints at least 1 across the two, which shows the command reads the rows.
  6. Delete the Pod.
- **H2** · the per-Pod model reaches the CLI (DoD 16)
  1. Create a Pod titled `h2-model-pod` on a new, empty working folder. In its settings, set Model to `haiku` and save.
  2. Open the Pod and send one message, and let the reply arrive.
  3. In `~/.claude/projects/`, open the folder named after that working folder, and in it the newest `.jsonl` file. Pass: its assistant lines carry a `"model"` naming a Haiku model. Fail: they name another model. A Pod with no model set carries the CLI default there.
  4. Delete the Pod.
- **H4** · the New Pod dialog's backend form (T4's two observations)
  1. Open the New Pod dialog and choose each backend in turn. Pass: the backend radios wrap cleanly, and the taller form fits or scrolls with Create and Cancel reachable.
  2. Tab to the backend radios. Pass: each shows a visible focus ring, and the arrow keys move the choice.
- **H5** · the Pod tab's settings button and the settings dialog (T5's two observations)
  1. Look at any Pod tab. Pass: a gear glyph renders (not an empty box) between the title and the red ×, muted, turning to the primary foreground colour on hover.
  2. Open the settings dialog. Pass: its overlay and frame match the New Pod dialog's, and the note "Changes take effect the next time this Pod starts." reads quieter than the form above it.

## 3. What ran

- **T1** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · d3863e5
- **T2** · sir-database-engineer, then sir-reviewer · database · opus / opus · 1 review · 0 rounds · 0 redispatches · d3aaa98
- **T3** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · 32f1820
- **T4** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · 2cfecdf
- **T5** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 1 review · 0 rounds · 0 redispatches · 6e41eea
- **T6** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 2 reviews · 1 round · 0 redispatches · 1fb6f83 (revision round 1, the Gate 3 fix; first commit 58fb139)
- **T7** · sir-test-engineer, then sir-reviewer · test · opus / opus · 1 review · 0 rounds · 0 redispatches · 9083873

Amendments: 1.

- **A1** · `manifest.json` · authorised by E3 · before: T2, T3 and T5 injection-protocol criterion: 'Every other new test is shown able to fail by a red step.' · after: 'Every other new test is shown able to fail by a red step or by an injected defect.'

Change surface: `0e27518..1fb6f83` on `feat/pod-model-backend`, 8 commits, 63 files changed, 5353 insertions, 273 deletions. The full diff is `git diff 0e27518..1fb6f83`. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare with the branch tip.

## 4. Advisory findings

Contract gaps: 3

- `src/renderer/src/pods/backend-form-state.ts:47`: exports `backendDefinitionOf`, which C5 does not declare; it copies the private `definitionOf` at `src/shared/pod-backend.ts:167` (T4).
- `src/main/pod-manager/pod-manager.ts:491`: `sweepPlaintextSecrets` lets a store error from `getPodSecrets` or `updatePod` propagate out of the sweep and out of `whenReady` in `src/main/index.ts`; C4's "never throws for a single Pod's failure" (`C4-ipc-and-main.ts:266-267`) enumerates only the unavailable and encrypt-throws cases (T3).
- `src/renderer/src/pods/PodSettingsDialog.tsx:98-100`: Escape is ignored while a save is in flight; C5 §5 is silent on the in-flight case; matches the disabled Cancel (T5).

Correctness risks: 6

- `src/main/pod-manager/pod-manager.ts:525-529`: the sweep's error line logs the raw cipher error object as its second argument; it stays within "never log a secret" only while Electron's `encryptString` errors never echo their input (T3).
- `src/main/pod-manager/pod-manager.ts:925`: `{ ...pod.envOverrides, ...decrypted }` can carry a legacy case-variant key beside the stored canonical one; on Windows which wins is undefined; reachable only for an un-swept Pod (T3).
- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:181-185`: the sweep sentence overstates two edge cases against C4 §6: where a secret of that name is already stored, the stored secret is kept and the override's value is dropped rather than encrypted; and where `encrypt` throws while encryption is available, nothing is moved and an `error` is logged, not a warning (T6).
- `docs/superpowers/specs/2026-08-18-orcastrate-design.md`, section 8: the Failure handling table has no row for "stored secret cannot be decrypted → Beached"; nothing there is false (T6).
- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:191`: "else the first stored" is looser than the contract's "else the first in key order" (T6, round 2).
- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:193-194`: says the error line names "never a value", which the contract promises only for the warning; `#log.error` also logs the thrown `err` (T6, round 2).

Session conduct: 3

- T2 criterion 30: its "by a red step" could not hold for a test of behaviour that already existed at base (`tests/unit/store/pod-model-secrets.test.ts:164`), which cost escalation E3 and amendment A1.
- T5 criterion 27: injection 1 took two edits, an import of `emptyBackendFormState` beside the change at `PodSettingsDialog.tsx:79`; the import only makes it type-valid; disclosed.
- T5 criterion 13: its named injection removes the Clear button, so it cannot reach the `secrets` assertion; only a save-site defect (`PodSettingsDialog.tsx:92`) does, which the reviewer demonstrated.

Test and CI concerns: 6, in `reviews/T1.md`, `reviews/T2.md`, `reviews/T3.md`, `reviews/T4.md` and `reviews/T5.md`.

Cosmetics: 4, in `reviews/T3.md`, `reviews/T5.md` and `reviews/T6.md` (one from T6's round 2).

## 5. Metrics

- **userInteractions** · 4: Gate 1, Gate 2, escalation E3 during implement, and this gate, which the closeout question is part of
- **escalationsRaised** · 3: E1 and E2 at Gate 1, E3 during implement
- **reviewRounds** · 1: T6's revision round 1, the Gate 3 fix
