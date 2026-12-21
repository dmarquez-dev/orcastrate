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
| 1. Pod `model`; `Options.model` only when non-null | T2 (field, store), T3 (IPC read-back, option present and absent), T1 (request types) | covered | met: T2 30/30, T3 40/40, T1 24/24 |
| 2. Migration 11: storage for model and secrets, shape only, cascade, existing Pods read null and [] | T2 (shape, cascade, upgrade read-back), T7 (shipped pin) | covered | met: T2 30/30, T7 8/8 |
| 3. Secrets accepted keyed by name; encrypted through an injected cipher; only ciphertext stored | T1 (request types), T2 (set, clear, omit storage), T3 (encrypt, `safeStorage` binding in `src/main/index.ts`, at-rest file scan with control) | covered | met: T1 24/24, T2 30/30, T3 40/40 |
| 4. No secret value crosses to the renderer; `Pod` carries only `secretNames` | T2 (`Pod.secretNames`), T3 (responses, pushes and logs scanned, with control) | covered | met: T2 30/30, T3 40/40 |
| 5. Decrypted secrets enter the SDK `env` after `process.env` and the overrides | T3 | covered | met: T3 40/40 |
| 6. Protected names refused in `envOverrides` with `INVALID_ARGUMENT` | T3 (`validate.ts`, case-insensitive), T1 (`isProtectedName`) | covered | met: T3 40/40, T1 24/24 |
| 7. Encryption unavailable: secret write refused `UNSUPPORTED`, nothing written; undecryptable secret: Pod does not start | T3 | covered | met: T3 40/40 |
| 8. Shared backend module, split and compose, round trip per backend | T1 | covered | met: T1 24/24 |
| 9. New Pod dialog: backend choice, Model field, raw rows; create sends overrides, model, secrets | T4 (dialog, draft), T5 (`handleCreate` forwards model and secrets) | covered | met: T4 23/23, T5 27/27 |
| 10. Settings button `Settings for <title>`; settings dialog prefilled; set, replace, clear; Save sends only changed secrets; failure stays open | T5, T4 (`BackendForm`) | covered | met: T5 27/27, T4 23/23 |
| 11. Settings dialog states changes take effect at next start, in contract copy | T5 (C5 `POD_SETTINGS_NEXT_START_NOTE`) | covered | met: T5 27/27 |
| 12. Startup sweep moves plaintext protected overrides into the encrypted store (per D2) | T3 | covered | met: T3 40/40 |
| 13. Design spec describes what shipped | T6 | covered | met: T6 12/12 |
| 14. `npm run typecheck` exits 0 and `npm test` passes at the tip | T7 | covered | met: T7 8/8 (typecheck exit 0; 226 files, 3747 tests passed at `9083873`) |
| 15. Human check H1: token reaches the CLI and is stored encrypted | none: human check at Gate 3, recipe in spec.md item 15; exercises T3 and T5 | uncovered — routed to a Gate 3 human check (D3) | met: human check H1 passed at Gate 3. The user saw the turn fail to connect, the token shown as set and the Pod reopen unbeached in the worktree app at `9083873`; the at-rest half was re-measured with the Pod recreated and the app closed, by `grep -a -c <string> C:/Users/dmarq/AppData/Roaming/orcastrate/orcastrate.db`: `orcastrate-h1-probe` 0, controls `h1-probe-pod` 1, `127.0.0.1:9` 1, `ANTHROPIC_AUTH_TOKEN` 2. The first attempt's control printed 0 and proved nothing |
| 16. Human check H2: per-Pod model reaches the CLI | none: human check at Gate 3, recipe in spec.md item 16; exercises T3 | uncovered — routed to a Gate 3 human check (D3) | met: human check H2 passed at Gate 3 (the user read a Haiku model on the Pod's assistant lines, in the worktree app at `9083873`) |
| 17. L33 removed and E2's row appended to `.sir/backlog.md` | orchestrator: Gate 3, evidence the `.sir/backlog.md` diff in the records commit, end state worded `applied after approval` | uncovered — orchestrator's (D3) | applied after approval (orchestrator's row: its evidence is the Gate 3 backlog edit) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| C1 `BACKEND_IDS` | T1 | T4 | covered | called (`src/renderer/src/pods/BackendForm.tsx`) |
| C1 `BACKENDS` | T1 | T4 | covered | called (`src/renderer/src/pods/BackendForm.tsx`) |
| C1 `PROTECTED_NAMES` / `ProtectedName` | T1 | T3, T5, T1 (`ipc.ts` type import) | covered | called (`src/main/ipc/validate.ts`) |
| C1 `isProtectedName` | T1 | T3 | covered | called (`src/main/ipc/validate.ts`) |
| C1 `protectedNameOf` | T1 | T3 (sweep) | covered | called (`src/main/pod-manager/pod-manager.ts`) |
| C1 `splitEnvOverrides` | T1 | T4 | covered | called (`src/renderer/src/pods/backend-form-state.ts`) |
| C1 `composeEnvOverrides` | T1 | T4 | covered | called (`src/renderer/src/pods/backend-form-state.ts`) |
| C1 `composeSecretChanges` | T1 | T4 | covered | called (`src/renderer/src/pods/backend-form-state.ts`) |
| C1 `composeNewPodSecrets` | T1 | T4 | covered | called (`src/renderer/src/pods/NewPodDialog.tsx`) |
| C1 `normalizeModel` | T1 | T4 | covered | called (`src/renderer/src/pods/backend-form-state.ts`) |
| C2 `Pod.model`, `Pod.secretNames` | T2 | T3, T5 | covered | called (`src/renderer/src/pods/PodSettingsDialog.tsx`) |
| C2 `CreatePodInput` additions | T2 | T3 | covered | called (pre-existing) (`src/main/store/sqlite-event-store.ts`, `createPod(input: CreatePodInput)`, present at `0e27518`) |
| C2 `UpdatePodPatch` | T2 | T3 | covered | called (`src/main/pod-manager/pod-manager.ts`) |
| C2 `getPodSecrets` | T2 | T3 | covered | called (`src/main/pod-manager/pod-manager.ts`) |
| C3 migration 11 DDL (`MIGRATION_11`) | T2 | T7 (shipped pin), T3 through the store | covered; predicted `applied` | applied (`src/main/store/schema.ts`, the `{ version: 11, sql: MIGRATION_11 }` entry of the migration list); prediction confirmed |
| C4 §1 `CreatePodRequest` / `UpdatePodRequest` additions | T1 | T3 (validation), T5 (sends them) | covered | called (pre-existing) (`src/main/ipc/validate.ts`, `requireCreatePodRequest` and `requireUpdatePodRequest`, present at `0e27518`) |
| C4 §2 validation messages | T3 | T5 (shows them verbatim) | covered | applied (a rule, not an operation: `src/main/ipc/validate.ts`) |
| C4 §3 create, update and start rules | T3 | T5 (through `pods.create` and `pods.update`) | covered | applied (a rule, not an operation: `src/main/pod-manager/pod-manager.ts`) |
| C4 §4 `SecretCipher`, `safeStorageCipher`, `UNAVAILABLE_CIPHER`, `PodManagerDeps.cipher` | T3 | T3 only (defining task; `src/main/index.ts` is T3's) | defining task only — kept frozen (D3) | called (`src/main/index.ts`, `cipher: safeStorageCipher(safeStorage)`; found by the whole-repository search, absent at base) |
| C4 §5 `PodRunnerOptions.model` | T3 | T3 only (defining task) | defining task only — kept frozen (D3) | called (pre-existing) (`src/main/pod/options.ts`, `buildSdkOptions(podOptions: PodRunnerOptions)`, present at `0e27518`) |
| C4 §6 `sweepPlaintextSecrets` | T3 | T3 only (defining task; called from `src/main/index.ts`) | defining task only — kept frozen (D3) | called (`src/main/index.ts`; found by the whole-repository search, absent at base) |
| C5 `emptyBackendFormState` | T4 | T4 only (defining task) | defining task only — kept frozen (D3) | called (`src/renderer/src/pods/NewPodDialog.tsx`; found by the whole-repository search, absent at base) |
| C5 `backendFormStateFrom`, `backendFormRequest`, `missingRequiredFields` | T4 | T5 | covered | called (`src/renderer/src/pods/PodSettingsDialog.tsx`) |
| C5 `BACKEND_FORM_COPY`, `replaceSecretName`, `clearSecretName`, `keepSecretName` | T4 | T5 | covered | called (`src/renderer/src/pods/BackendForm.tsx`, T4's own file; found by the whole-repository search, absent at base) |
| C5 `BackendForm` / `BackendFormProps` | T4 | T5 | covered | called (`src/renderer/src/pods/PodSettingsDialog.tsx`) |
| C5 `NewPodDraft` additions | T4 | T5 (`PodsChrome.handleCreate`) | covered | called (pre-existing) (`src/renderer/src/pods/PodsChrome.tsx`, `handleCreate(draft: NewPodDraft)`, present at `0e27518`) |
| C5 §5 `POD_SETTINGS_NEXT_START_NOTE`, `podSettingsHeading`, `POD_SETTINGS_DIALOG_TEST_ID`, `POD_TAB_SETTINGS_TEST_ID` | T5 | T5 only (defining task) | defining task only — kept frozen (D3) | called (`src/renderer/src/pods/PodSettingsDialog.tsx` and `src/renderer/src/pods/PodTab.tsx`; found by the whole-repository search, absent at base) |
