# Deferred work triage

Rule on each of 12 open items of deferred, blocked or unsettled feature work. Make the cheap
outcomes here (design-spec prose by T1, the backlog edit by the orchestrator at Gate 3), and
re-file anything large as its own future session.

## Context

Measured at `main` `6ed9e53` (= `origin/main`), SDK `@anthropic-ai/claude-agent-sdk` 0.3.235.

The six rows under `## Ungrouped` in `.sir/backlog.md` (`grep -c "^2026-" .sir/backlog.md` printed 6)
are the project's only open backlog: three were kept deferred by
`20261105-0107-design-decisions-sweep`, two are blocked on the SDK, and one is a watch item. The
design spec's Backlog list (`docs/superpowers/specs/2026-08-18-orcastrate-design.md`, items 1-8)
also holds items 3, 4 and 7, which never reached `.sir/backlog.md`. Its section 4.2 says env
overrides have no UI, which has been false since `9c454d1` (2026-08-19). Two more candidates were found:
three SDK message types the router does not route, and the documented `canUseTool` attribution
race. The evidence for each item is in the Assumptions table.

Below, "spec Backlog item N" means item N of the design spec's `**Backlog (explicitly deferred):**`
list, and R1-R12 are this session's rulings.

**Gate 2 rulings (2026-12-21), every one as recommended:** R1 and R2 keep deferred, rows
reworded; R3 keep deferred, re-cited; R4 keep row unchanged; R5 close the row and fold into spec
Backlog item 6; R6 keep the watch row unchanged; R7 re-file as its own Standard session and reword
spec item 3; R8 mark item 4 declined in place; R9 keep item 7, no row; R10 correct the `env`
bullet; R11 close as accepted; R12 file a watch row.

## Definition of done

Each backlog row this session appends is dated at Gate 3 and attributed to
`20261221-1820-deferred-work-triage`. It cites the design spec by Backlog item number and never by
line, because T1 moves the spec's lines.

- [ ] D1 — R1, full config manager: base row L28 (`Kept deferred: the full config manager`) is
  removed and replaced by: *Kept deferred: the rest of a full config manager: MCP server
  management, a structured hooks builder, and agent and skill browsing. Helm already edits `model`,
  `permissions`, `env`, `crossSessionInbound` and a raw `hooks` value (`MANAGED_KEYS` in
  `src/main/helm/document.ts`). Design spec
  (`docs/superpowers/specs/2026-08-18-orcastrate-design.md`) Backlog item 2.*
- [ ] D2 — R2, terminal-session adoption: base row L29 is removed and replaced by: *Kept deferred:
  adopting Claude Code sessions started from the terminal. The SDK's `listSessions({ dir })`
  (SDK 0.3.235) lists a project's sessions, so this needs a picker over that list and the existing
  `resume` path, not a hand-written scan of `~/.claude/projects/`. Design spec Backlog item 1.*
- [ ] D3 — R3, macOS and Linux: base row L30 is removed and replaced by: *Kept deferred: macOS
  and Linux validation. Blocker: it needs those machines. Design spec Backlog item 5.*
- [ ] D4 — R4, F6: base row L31 is present and unchanged.
- [ ] D5 — R5, Calf slash commands: base row L32 is removed, and spec Backlog item 6 gains one
  sentence saying that slash commands for a Calf lane depend on that same direct send (T1).
- [ ] D6 — R6, `terminal_reason: null`: base row L33 is present and unchanged, and its check
  `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts` still prints one line.
- [ ] D7 — R7, per-Pod backend UI: spec Backlog item 3 states what exists and what is deferred
  (T1), and this row is appended: *Re-filed as its own Standard session: the per-Pod alternate model
  backend UI. Exists: the New Pod dialog's raw environment-override rows at creation, merged over
  `process.env` by `buildEnv` in `src/main/pod/options.ts`. Missing: editing a Pod's overrides after
  creation (`pods.update` already accepts `envOverrides`), a backend form (Anthropic, Bedrock,
  Vertex, custom base URL), a per-Pod model (the SDK's `Options.model` and `Query.setModel`), and
  keeping an auth token out of the plain-JSON `env_overrides` column. Overrides take effect at the
  Pod's next session start. Design spec Backlog item 3.*
- [ ] D8 — R8, raw terminal pane: spec Backlog item 4 keeps its number and says it was declined on
  2026-11-05 (T1).
- [ ] D9 — R9, Pod-to-Pod messaging: spec Backlog item 7 is unchanged (T1 C16), and no backlog row
  is written for it.
- [ ] D10 — R10, section 4.2 drift: the `env` bullet says the New Pod dialog sets a Pod's overrides
  at creation and nothing edits them afterwards, and no longer says no UI surfaces them (T1).
- [ ] D11 — R11, unrouted SDK types: closed as accepted. `src/main/lane/lane-router.ts` is
  unchanged and no backlog row is written for them.
- [ ] D12 — R12, `canUseTool` race: this row is appended: *Known limitation, not scheduled: a
  Calf's first permission prompt can land on the Matriarch lane when `canUseTool` fires before that
  Calf's `task_started` or dispatch block is ingested
  (`docs/known-issues/canusetool-attribution-race.md`). Revisit if the `#attributePrompt` warning
  in `src/main/pod-manager/pod-manager.ts` names an `agentId` in a real log. Both fixes that
  document names change when and where a prompt appears.*
- [ ] D13 — The backlog edit removes exactly rows L28, L29, L30 and L32 as they stand at
  `6ed9e53`, and appends the five rows that D1, D2, D3, D7 and D12 quote. Every other row is left as
  it is. This item bounds those named changes, not the file's line count.
- [ ] D14 — None of the five appended rows cites the design spec by line:
  `grep -c "orcastrate-design[.]md:[0-9]"` over them prints 0.
- [ ] D15 — T1's diff touches only the spec. It is confined to the `env` bullet, the Backlog
  header and Backlog items 3, 4 and 6. Items 1, 2, 5, 7 and 8, section 11 and every other region are
  byte-unchanged (CR-stripped), and section 10's numbering is unchanged (T1 C1, C15-C25).

## Scope

The 12 rulings above. T1 edits the design spec. The orchestrator edits `.sir/backlog.md` at
Gate 3. No source, test or other doc file changes.

### Not in scope

- Building any deferred feature, including the per-Pod backend UI, which is re-filed and not built
  (T1 C1: only the spec changes).
- Spec Backlog item 8 (`forkSession` branching), which still links the deleted
  `docs/fork-session-verification.md`. Gate 2 D1 of `20261203-1933-remove-fork` kept the design spec
  as a dated record for fork (T1 C17 pins it unchanged).
- `docs/known-issues/canusetool-attribution-race.md` itself (T1 C1).

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Which SDK is installed? | 0.3.235 | repo | `node_modules/@anthropic-ai/claude-agent-sdk/package.json` `version` |
| What does Helm already manage (R1)? | `model`, `permissions`, `env`, `crossSessionInbound`, and `hooks` as a raw value | repo | `src/main/helm/document.ts:33` (`MANAGED_KEYS`), `:203-204` |
| Is there an SDK route to list terminal-started sessions (R2)? | Yes: `listSessions(options?)` | repo | `sdk.d.ts:977`; usage examples at `:970-974` |
| Is F6's blocker still there (R4)? | Yes | repo | `terminal_slash_commands?` on system/init `sdk.d.ts:4770`; `SDKControlInitializeResponse` `:3718-3741` has no terminal field |
| Does L33's check still print? | `src/main/lane/lane-router.ts:882` | repo | `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts` at `6ed9e53` |
| What exists for per-Pod backends (R7)? | Raw env rows at creation only. No renderer caller sends `updatePod` with overrides, and no `model` is passed. Overrides are stored as plain JSON | repo | `NewPodDialog.tsx:286-339` (since `9c454d1`); `PodsChrome.tsx:195` (create only); `ipc/validate.ts:148`; `pod/options.ts:91`, `:234`; `store/schema.ts:505` `env_overrides TEXT`; `sdk.d.ts:2428` `setModel` |
| Was the raw terminal pane ruled on (R8)? | Declined at Gate 2 on 2026-11-05 | repo | `.sir/sessions/20261105-0107-design-decisions-sweep/coverage.md` row D8; its `log.md:8` |
| Does the SDK offer a host send to another session (R9)? | No. It declares inbound peer metadata and `crossSessionInbound` only | repo | `sdk.d.ts` exported functions (`:505`-`:7942`): none sends; `:4330-4350`, `:7594` |
| Are the three unrouted types emitted today (R11)? | No. All three are opt-in, and Orcastrate enables none of them | repo | `includePartialMessages?` `sdk.d.ts:1678`; `promptSuggestions` `:1824-1836`; the bundled CLI gates `tool_use_summary` on `CLAUDE_CODE_EMIT_TOOL_USE_SUMMARIES` (`grep -a -o` over `claude-agent-sdk-win32-x64/claude.exe`); none of the three appears in `src/main/pod/options.ts` |
| Is the `canUseTool` race still possible (R12)? | Yes. Attribution falls back to the Matriarch and warns when an id is unresolved | repo | `src/main/pod-manager/pod-manager.ts:1441-1475` |
| Does any other file cite the spec by line? | Only backlog rows L28, L29, L30 and L32 | repo | the architect's `grep` for `orcastrate-design\.md:[0-9]+` over the worktree, excluding `.sir/sessions` and `.dir-sdlc` |
| Which agent edits the spec? | `sir-backend-engineer` | repo | the precedent docs tasks: `20261217-0057-calf-steering` T6 |
| Can tasks run concurrently? | Moot: there is one task, and it runs no build and injects nothing | judgment | manifest |
| Do the verification commands run in the worktree? | Yes: both typechecks, and the suite with 215 files and 3596 tests | repo | `state.json` `verification` |

## Contracts

None: no task shares an interface with another.

## Open questions

None outside Gate 2's rulings.
