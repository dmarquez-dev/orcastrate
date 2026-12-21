# Per-Pod model backend

Let each Pod choose its model backend and model through a form, edit both after creation, and keep its auth token encrypted and out of the renderer.

## Context

Backlog row L33 (filed by `20261221-1820-deferred-work-triage`) and design spec Backlog item 3. Measured at `main` `0e27518`:

- The New Pod dialog builds `envOverrides` from raw name/value rows (`src/renderer/src/pods/NewPodDialog.tsx:167`, section heading at `:288`). `buildEnv` merges them over `process.env` (`src/main/pod/options.ts:91`), and `buildSdkOptions` passes that as `env` and passes no `model` (`:214-243`).
- `pods.update` already accepts `envOverrides` (`src/shared/contracts/ipc.ts:160-166`), and the renderer's `updatePod` action forwards the whole request (`src/renderer/src/state/store.ts:729-736`). No renderer surface sends `envOverrides` after creation.
- The shared `Pod` crosses IPC with its `envOverrides` (`src/shared/contracts/events.ts:209-228`), so a token typed into a raw row is stored as plain JSON in `pods.env_overrides` and sent back to the renderer.
- Migration 10 put new per-Pod data in a child table rather than a `pods` column, because `pods` has been rebuilt four times and every rebuild must list every column (`src/main/store/schema.ts:1089-1097`).
- Electron 43.4.0's `safeStorage` encrypts a string to a `Buffer`; on Windows `isEncryptionAvailable()` is true once the app has emitted `ready` (`node_modules/electron/electron.d.ts:11915-11982`).
- The bundled CLI's own `/setup-bedrock` and `/setup-vertex` commands write the variable sets in the Assumptions below (read from `claude.exe` in `@anthropic-ai/claude-agent-sdk-win32-x64`, SDK 0.3.235).

## Definition of done

1. A Pod has a `model`, a string or null. `pods.create` and `pods.update` accept it, and a Pod reads it back. When the Pod's session starts, a non-null model is passed to the SDK as `Options.model`, and a null model passes no `model` key, so the CLI default applies.
2. A new migration, 11, adds storage for each Pod's model and for its protected secrets. It is shape only, it cascades on Pod delete, and an existing Pod reads back with a null model and no secrets.
3. `pods.create` and `pods.update` accept protected secrets keyed by variable name. On update, a string sets a secret and null clears it, and an omitted name is left unchanged. Main encrypts each value through an injected cipher, which `src/main/index.ts` backs with `safeStorage`, and stores only the ciphertext. A test reading the stored rows directly finds no plaintext.
4. No secret value crosses to the renderer. The `Pod` that IPC returns carries only which protected names are set, and no IPC response or push contains a stored secret's plaintext.
5. At session start, main decrypts each stored secret and puts it into the SDK `env` under its own name, after `process.env` and the Pod's `envOverrides`.
6. `pods.create` and `pods.update` refuse an `envOverrides` key that is a protected name, with `INVALID_ARGUMENT`, so a token cannot be stored as plain JSON through the raw rows.
7. If encryption is unavailable, a request that sets a secret is refused with `UNSUPPORTED`, and nothing is written. A Pod whose stored secret cannot be decrypted fails to start with a named error, and it never launches the CLI without that secret.
8. A shared module defines the four backends (Anthropic, Amazon Bedrock, Google Vertex AI, custom base URL), each backend's variables, and the protected names. It also defines pure functions that split a Pod's `envOverrides` into a backend, its fields and the remaining raw rows, and compose them back. A round-trip test covers each backend.
9. The New Pod dialog has a Backend choice showing that backend's fields, a Model field (empty means the CLI default), and the raw rows for anything else. Create sends the composed `envOverrides`, the model and any protected secret.
10. Each Pod tab has a settings button beside Delete, named `Settings for <title>`. It opens a Pod settings dialog prefilled from the Pod: the backend detected from its overrides, the model and the raw rows. A protected field that is set shows that it is set without showing its value, and can be replaced or cleared. Save calls `pods.update` with the overrides, the model and only the secrets that changed. A failure shows inside the dialog and keeps it open.
11. The Pod settings dialog states that changes take effect the next time the Pod starts, in copy the contract fixes.
12. Stored plaintext is swept per D2: at startup, any protected-named key still in a Pod's stored `envOverrides` is moved into the encrypted store when encryption is available. Otherwise it is left as is and a warning is logged.
13. The design spec describes what shipped. Section 4.2's `env` paragraph, section 4.4's `pods` line, section 5.1's New Pod dialog line and Backlog item 3 are rewritten. No sentence in the document still says the overrides cannot be edited after creation or that token storage is deferred.
14. At the tip, `npm run typecheck` exits 0 and `npm test` passes.
15. Human check H1 (token reaches the CLI and is stored encrypted). Launching the worktree's app opens the real profile database, so migration 11 applies to the user's own data at launch, and the startup sweep runs over the user's Pods. Create a throwaway Pod titled `h1-probe-pod`, open its settings, choose Custom base URL `http://127.0.0.1:9` with token `orcastrate-h1-probe`, save, open the Pod and send one message. Predicted: the turn fails with a connection error, and no reply arrives. Then the settings dialog shows the token as set, with no value. `grep -a -c orcastrate-h1-probe` over `orcastrate.db` and its `-wal` file in the app's userData folder prints 0 for each, while the same grep for `h1-probe-pod` prints at least 1 across the two, which shows the instrument reads the rows. Delete the Pod afterwards.
16. Human check H2 (the per-Pod model reaches the CLI). Create a throwaway Pod, set its model to `haiku` in its settings, open the Pod and send one message. Predicted: the assistant lines in that Pod's Claude Code session file (`~/.claude/projects/…/<ccSessionId>.jsonl`) carry a `"model"` naming a Haiku model, while a Pod with no model carries the CLI default.
17. At Gate 3, backlog row L33 is removed and E2's deferred row is appended (orchestrator).

## Scope

The four parts of L33: editing a Pod's overrides after creation, a backend form in the New Pod dialog and in a new Pod settings dialog, a model per Pod passed as `Options.model`, and encrypted storage for a backend's auth token.

### Not in scope

- A live model change. There is no `Query.setModel` call: changes take effect at the Pod's next session start.
- Microsoft Foundry and the other CLI providers (Claude Platform on AWS or Google Cloud, Mantle, gateway).
- Unsetting a backend switch inherited from the app's own environment. Overrides are merged over `process.env`, and the form cannot remove an inherited variable.
- Bedrock access-key pairs and a Vertex service-account key file in the form. They can still be set as raw rows, unprotected.
- A model picker fed from the CLI's model list. The Model field is free text.
- Editing a Pod's title or permission mode in the settings dialog.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Which variables select and configure Bedrock? | `CLAUDE_CODE_USE_BEDROCK=1` and `AWS_REGION`. Auth is an AWS profile (`AWS_PROFILE`), a Bedrock API key (`AWS_BEARER_TOKEN_BEDROCK`), or neither, which uses the default AWS credential chain. | 1 | `claude.exe`: the `/setup-bedrock` writer `_3m` sets `CLAUDE_CODE_USE_BEDROCK:"1"`, `AWS_REGION:e.region`, and on `authMethod` `profile` sets `AWS_PROFILE` and on `bearer` sets `AWS_BEARER_TOKEN_BEDROCK` |
| Which variables select and configure Vertex? | `CLAUDE_CODE_USE_VERTEX=1`, `ANTHROPIC_VERTEX_PROJECT_ID` and `CLOUD_ML_REGION`. Auth is Google application-default credentials. An empty region falls back to the CLI default `us-east5`. | 1 | `claude.exe`: the `/setup-vertex` writer `yGm` sets those three; `hCo()` returns `CLOUD_ML_REGION` or `"us-east5"` |
| Which variables configure a custom base URL? | `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN`. | 1 | `claude.exe` census: `ANTHROPIC_BASE_URL` 87, `ANTHROPIC_AUTH_TOKEN` 76; design spec section 4.2 names the pair |
| What does the Anthropic backend set? | No variables by default, so the CLI's own login applies. An optional API key is stored as `ANTHROPIC_API_KEY`. | 4 | Judgement: a per-Pod key is the one thing an Anthropic choice can vary. Per D1. |
| Which backend does a set of overrides read as? | Bedrock if `CLAUDE_CODE_USE_BEDROCK` is set, else Vertex if `CLAUDE_CODE_USE_VERTEX` is set, else custom if `ANTHROPIC_BASE_URL` is set, else Anthropic. Switching backend in the form removes the previous backend's variables. | 1 | `claude.exe` `Gn()` checks `CLAUDE_CODE_USE_BEDROCK` before Vertex |
| Which names are protected? | `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `AWS_BEARER_TOKEN_BEDROCK`, the three secrets the form sets. Per D1. | 4 | E1's answer (discussion.md, Decisions) |
| Where are the model and the secrets stored? | In child tables keyed by `pod_id`, with `ON DELETE CASCADE`, not in new `pods` columns. Secrets are stored as encrypted blobs. | 1 | `src/main/store/schema.ts:1089-1097` (migration 10's reasoning) |
| How do tests encrypt without Electron? | Main takes a cipher interface (`isAvailable`, `encrypt`, `decrypt`) by injection, and only `src/main/index.ts` binds it to `safeStorage`. No test mocks `electron`. | 1 | `src/main/index.ts:124-129` builds `PodManager` from a dependency object; no `vi.mock('electron')` exists in the repository |
| What error does a refused secret write use? | `UNSUPPORTED` when encryption is unavailable, and `INVALID_ARGUMENT` for a protected name in `envOverrides`. Both codes exist. | 1 | `src/shared/contracts/ipc.ts:80`, `:85` |
| Does an IPC channel change? | No. `pods.create`, `pods.update` and the `Pod` type grow fields. | 4 | Judgement: the existing channels carry the whole request |
| Does saving settings restamp `lastActiveAt`? | Yes, as every `pods.update` does. | 1 | `src/shared/contracts/event-store.ts:128-131` |
| Can renderer source name the variables and a URL? | Yes. The `IO_TOKENS` scan reads only `src/renderer/src/__tests__/` (`hygiene.test.ts:590`, `TESTS_ROOT` at `:120`), and `tests/router/hygiene.test.ts` reads only the router suite. Tests under `__tests__` still may not spell `ANTHROPIC_API_KEY` or `https://`. This corrects discussion.md, which said the ban covers renderer source. | 1 | `src/renderer/src/__tests__/hygiene.test.ts:120`, `:258-271`, `:588-597` |
| Where does a Pod's settings dialog open from? | A button on the Pod tab beside Delete, with the dialog owned by `PodsChrome` as the delete dialog is. | 1 | `src/renderer/src/pods/PodTab.tsx:258-261`; `PodsChrome.tsx:223` |
| What does `PodManager` do with no cipher supplied? | `cipher` is optional and defaults to a cipher that is never available, so a manager built without one refuses every secret write and stores no plaintext. | 1 | `src/main/pod-manager/pod-manager.ts:122-135` already makes `now`, `isDirectory` and `logger` optional; there are 5 `new PodManager(` sites |
| What happens to a Pod whose secret cannot be decrypted? | It is marked `beached` with the failure's message, and the open rejects; the CLI is not launched. | 1 | `#markBeached` at `src/main/pod-manager/pod-manager.ts:1827-1831` |
| Does the sweep touch `lastActiveAt`? | No: it supplies the Pod's own `lastActiveAt` to its one `updatePod` per Pod. | 1 | `src/shared/contracts/event-store.ts:128-131`; `reconcileStartup` precedent in `pod-manager.ts` |
| What heading do the raw rows get? | `Other environment variables (optional)`, replacing `Environment overrides (optional)`; the row labels are unchanged. | 4 | Judgement: the backend fields now cover the named variables. The old heading is at `NewPodDialog.tsx:288`. |
| Where does the settings dialog's overlay come from? | `NewPodDialog.module.css`'s `.scrim`, because the hygiene census requires exactly four full-window scrims. | 1 | `src/renderer/src/__tests__/hygiene.test.ts:1505-1510`, `:1645-1667` |
| Can two tasks build at once in one worktree? | Yes. Both typecheck scripts run `tsc --noEmit` and write nothing, and vitest writes only its `.vite` cache. Each task's typecheck is filtered to its own files; only T7 runs the whole typecheck and suite. | 1 | `package.json` `typecheck:node` and `typecheck:web` scripts |

## Contracts

- [C1-pod-backend.ts](contracts/C1-pod-backend.ts): the backends, the protected names, and splitting and composing a Pod's overrides.
- [C2-pod-shape-and-store.ts](contracts/C2-pod-shape-and-store.ts): `Pod.model`, `Pod.secretNames`, and the store surface for models and ciphertext.
- [C3-migration-11.sql](contracts/C3-migration-11.sql): the `pod_models` and `pod_secrets` tables.
- [C4-ipc-and-main.ts](contracts/C4-ipc-and-main.ts): the request additions, validation messages, create, update and start rules, the cipher, the runner's model and the plaintext sweep.
- [C5-renderer-forms.ts](contracts/C5-renderer-forms.ts): the form state, `BackendForm`, the New Pod draft and the settings dialog's fixed copy.

## Open questions

None. Gate 2 decided D1 (the three form secrets are protected), D2 (a startup sweep moves stored plaintext into the encrypted store) and D3 (H1 and H2 are Gate 3 human checks, DoD 17 is the orchestrator's, and the defining-task-only contract sections stay frozen), each on its recommended option.
