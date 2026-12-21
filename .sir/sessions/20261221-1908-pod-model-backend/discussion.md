# Per-Pod model backend

Build the per-Pod alternate model backend UI from backlog row L33 (filed by
`20261221-1820-deferred-work-triage`). A Pod's environment overrides can be edited after creation.
A backend form writes the CLI's own variables. Each Pod can have its own model. An auth token is
encrypted with Electron `safeStorage` instead of sitting in the plain-JSON `env_overrides` column.

## Context

Measured in this session at `main` `0e27518` unless a line says otherwise.

PR mode · gh ready (`closeout.mjs preflight`: `gh.ok` true, no `CLAUDE.md` or auto-memory override lines).

### Why this item

`grep -c "^2026-" .sir/backlog.md` printed 7, all under `## Ungrouped`. L33 is the only one filed
as ready work ("Re-filed as its own Standard session"). The other six:
- L30 (full config manager) and L31 (terminal-session adoption): kept deferred by the user's ruling.
- L28 (F6): blocked on the SDK surface.
- L32 (macOS/Linux validation): needs machines.
- L29 (`terminal_reason: null`): a watch item.
- L34 (canUseTool attribution race): a known limitation that is not scheduled.

### What exists

- `buildEnv(envOverrides)` (`src/main/pod/options.ts:91`) merges overrides over `process.env`.
  `buildSdkOptions` (`:214`) passes it as `env` (`:234`) and passes no `model`. The only
  `model` hits in that file are comments (`:121`, `:123`, `:137`).
- IPC create and update both accept `envOverrides` (`src/main/ipc/validate.ts:119`, `:148`),
  validated by `optionalEnvOverrides` (`:89-93`). `PodManager.updatePod`
  (`src/main/pod-manager/pod-manager.ts:452`) patches the store.
- The renderer sends `envOverrides` only at creation. `PodsChrome.tsx:185-195`
  `handleCreate` passes it to `createPod`. The New Pod dialog builds it from raw key/value rows
  (`src/renderer/src/pods/NewPodDialog.tsx:161-167`, section heading at `:288`). The renderer's
  `updatePod` action (`src/renderer/src/state/store.ts:729`) exists, and the reorder
  path calls `pods.update` with `tabOrder` (`:748`). No renderer call sends `envOverrides` to it.
- SDK 0.3.235: `Options.model?: string` ("Defaults to the CLI default model", `sdk.d.ts:1755-1760`),
  and `Query.setModel(model?)` (`sdk.d.ts:2428`).
- Bundled CLI (`node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe`). `grep -a -o …
  | sort | uniq -c` found `ANTHROPIC_AUTH_TOKEN` 76, `ANTHROPIC_BASE_URL` 87, `ANTHROPIC_MODEL` 25,
  `ANTHROPIC_VERTEX_PROJECT_ID` 13, `CLAUDE_CODE_USE_BEDROCK` 27, `CLAUDE_CODE_USE_FOUNDRY` 19,
  `CLAUDE_CODE_USE_VERTEX` 26 and `CLOUD_ML_REGION` 9. Each backend's full required set (for
  example the AWS region variables) is not yet confirmed. The spec phase reads it from the binary.
- Helm already manages the project or user `settings.json` `model` key (`MANAGED_KEYS`,
  `src/main/helm/document.ts`). A per-Pod model is narrower and overrides it for that Pod only.
- Renderer hygiene: `IO_TOKENS` (`src/renderer/src/__tests__/hygiene.test.ts:258-271`) bans
  `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `http://`, `https://`, `localhost` and others
  in renderer source. `FORBIDDEN_MODULES` (`:255`) bans importing `electron` in the renderer.
  So `safeStorage` lives in main only, and backend variable names and any URL hint must live
  in a shared module or be assembled.
- No `safeStorage` use exists in `src/` (a Grep for `safeStorage|AUTH_TOKEN|API_KEY` over `src`
  matched only the two `hygiene.test.ts` lines above).
- Human checks that launch the worktree's app open the real profile database, so a migration
  applies to the user's own data at launch (lesson `20261124-0127-elapsed-since-resume`).

## Decisions

- Track: Standard. Gate 1 was approved on 2026-12-21 on the recommended option. Branch
  `feat/pod-model-backend`.
- Scope: all four parts of L33.
  1. Edit a Pod's overrides after creation, through `pods.update`, from the Pod's tab.
  2. A backend form (Anthropic, Amazon Bedrock, Google Vertex AI, custom base URL) in the New Pod
     dialog and in Pod settings. It writes the CLI's variables, and the raw rows stay for
     anything else.
  3. A model per Pod, passed as `Options.model`.
  4. Token protection, per E1.
- Defaults the user let stand at Gate 1:
  - Backend variable names are read from the bundled CLI, never from memory. Foundry is
    left out.
  - Changes to the overrides and the model take effect at the Pod's next session start, and the
    dialog says so. There is no live `Query.setModel` call.
  - A Pod with no model uses the CLI default, which Helm's `model` setting still controls.
  - Renderer `IO_TOKENS` rule: the variable names and any URL hint live in a shared module or
    are assembled.
- **E1** (ambiguous): how far to keep an auth token out of the plain-JSON `env_overrides` column.
  - Options:
    1. Encrypt the token with Electron `safeStorage` in its own column, and never send it back
       to the renderer.
    2. Ship without protection, and file token storage as a backlog row.
    3. Store no token at all.
  - Answer: option 1. Encrypt with `safeStorage` in its own column. The renderer never receives
    the token back. At most it learns whether one is set.
- **E2** (ambiguous): what to do about automated downloadable builds on merge to `main`.
  - Options:
    1. File a backlog row at this session's Gate 3, scoped for its own session.
    2. Drop L33 and build CI instead.
    3. Leave it.
  - Answer: option 1. The deferred row's wording, which is E2's one option to carry at Gate 3:
    "Automated downloadable builds: add a GitHub Actions workflow that runs on each push to `main`
    (a merged PR). It runs the typecheck, the test suite, and `electron-builder` for Windows, using
    the NSIS target already in `electron-builder.yml`, and publishes the installer as a download
    (a workflow artifact or a GitHub Release). At `0e27518` there is no `.github/` directory, and
    `build:unpack` runs only `electron-builder --dir`. This needs its own session to decide:
    artifact or Release, versioning, code signing (an unsigned NSIS installer triggers
    SmartScreen), and whether `better-sqlite3`'s unpacked native module builds on a hosted
    Windows runner."
- No escalation is pending. Both escalations were asked inside Gate 1, which counts as one
  interaction. The spec phase carries E1 and E2 into `state.json`'s `escalations`, with
  `resolved: true`.
