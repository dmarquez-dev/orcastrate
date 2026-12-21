# Deferred work triage

Rule on every open item of deferred, blocked or unsettled feature work: the 6 rows of
`.sir/backlog.md`, and the design spec's deferred features that never reached that file (above all
the per-Pod alternate model backend UI). Each item gets fresh evidence, ranked options and a user
ruling at Gate 2; cheap outcomes are made in this session, and large features are re-filed as their
own future sessions rather than built here.

## Context

Measured in this session at `main` `6ed9e53` unless a line says otherwise.

PR mode · gh ready (`closeout.mjs preflight`: `gh.ok` true, no `CLAUDE.md` or auto-memory override lines).

### The 6 backlog rows (`grep -c "^2026-" .sir/backlog.md` printed 6; all under `## Ungrouped`)

- **L28 — full config manager** (MCP servers, hooks builder, agent/skill browsing). Kept deferred by
  `20261105-0107-design-decisions-sweep`; MVP-deferred at design spec `:508`. Partial overlap since:
  Helm already manages `model`, `permissions`, `env`, `crossSessionInbound` and a raw `hooks` value
  (`MANAGED_KEYS`, `src/main/helm/document.ts:33`; hooks kept raw, `:203`). Product-scope deferral,
  no technical blocker.
- **L29 — adopting terminal-started sessions** by scanning `~/.claude/projects/`. Kept deferred by
  the same sweep; spec `:507`. Product-scope deferral, no technical blocker recorded.
- **L30 — macOS and Linux validation.** Kept deferred by the same sweep; spec `:513`. Blocker is
  practical: needs those machines.
- **L31 — F6, terminal-only commands offered before a Pod's first turn.** Blocked on the SDK surface:
  `terminal_slash_commands?` is declared on the `system`/`init` message type (`sdk.d.ts:4770`) and
  `SDKControlInitializeResponse` (`sdk.d.ts:3718-3741`) still has no terminal field, on the installed
  SDK 0.3.235. Already narrowed to a Pod's first session by `20261209-2053-persist-slash-commands`.
- **L32 — slash commands for Calf lanes.** Blocked on a direct host-to-Calf send, which the SDK does
  not offer (spec item 6, `:514`). Calf Stop and Steer shipped in `20261217-0057-calf-steering`.
- **L33 — `routeResult` treats `terminal_reason: null` as unset.** A watch item, not work: its check
  `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts` still prints `:882`.

### Spec deferrals that never reached `.sir/backlog.md`

The design spec's backlog list (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:505-541`, items at `:507`-`:527`)
holds 8 items. `20261105-0107-design-decisions-sweep` ruled on its items 1, 2, 4, 5, 6 and 8; items
3 and 7 were never filed in SIR.

- **Spec item 3 (`:510`) — per-Pod alternate model backend UI.** What exists:
  - `pods.env_overrides` (JSON) persisted; `buildEnv` merges overrides over `process.env`
    (`src/main/pod/options.ts:91`, passed at `:234`).
  - IPC create and update both accept `envOverrides` (`src/main/ipc/validate.ts:119`, `:148`;
    `PodManager.updatePod` patches it, `src/main/pod-manager/pod-manager.ts:456`).
  - The New Pod dialog already has a raw key/value "Environment overrides (optional)" editor
    (`src/renderer/src/pods/NewPodDialog.tsx:286-339`), present since `9c454d1` (2026-08-19).
  What is missing: no way to view or edit a Pod's overrides after creation, though the IPC accepts
  it; no backend-shaped form (Anthropic / Bedrock / Vertex / custom base URL); no per-Pod `model`
  choice, though the SDK has `Options.model` and `Query.setModel` (`sdk.d.ts:2428`) and `options.ts`
  passes no `model`; and an `ANTHROPIC_AUTH_TOKEN` typed into the env rows is stored as plain JSON
  in SQLite. A Pod's overrides also take effect only at its next session start.
- **Spec item 4 (`:512`) — raw terminal pane per lane.** Closed *as declined* at Gate 2 of
  `20261105-0107-design-decisions-sweep` (its `coverage.md` row D8), but the spec still lists it as
  explicitly deferred. Prose drift.
- **Spec item 7 (`:522`) — Pod-to-Pod messaging.** Blocked: Claude Code's daemon protocol is
  undocumented and internal; the spec says to revisit only if a supported API appears.
- **Spec `:140`** says of env overrides "no UI surfaces them (see Backlog)", false since `9c454d1`.

### Other unsettled candidates found

- `stream_event`, `prompt_suggestion` and `tool_use_summary` are declared by the SDK and not routed
  (`src/main/lane/lane-router.ts:281-282`); `prompt_suggestion` is a possible feature.
- The `canUseTool` attribution race (`docs/known-issues/canusetool-attribution-race.md`), a known
  limitation whose two real fixes were left out of scope.

## Decisions

- Track: Standard. Gate 1 approved 2026-12-21, on the recommended option, because the result is 12
  independent rulings, each one checkable. Branch `docs/deferred-work-triage`.
- Precedent for the shape: `20261105-0107-design-decisions-sweep` (the spec phase gathers evidence and
  ranked options per item; Gate 2 rules; cheap outcomes are built here; large features are re-filed).
- Scope: the 6 backlog rows, spec items 3, 4 and 7, the spec `:140` drift, and the two other
  candidates above. Nothing else.
- No large feature is built in this session. The per-Pod backend UI, if the user wants it, is
  re-filed as its own Standard session with the scoping the spec phase gathers.
- Expected change surface: `.sir/backlog.md` and the design spec only. No source change, no human
  checks.
