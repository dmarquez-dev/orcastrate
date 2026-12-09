# Protocol fixture corpus — provenance

Real output from the real CLI. Nothing here was hand-authored except the
corruptions in `05-malformed.ndjson`, which the contract explicitly permits.

| | |
| --- | --- |
| Captured | 2026-08-19 (UTC), `findings.capturedAt` is authoritative |
| CLI | `claude` 2.1.235, a user-local install resolved from PATH at `<HOME>/.local/bin/claude.exe` (written with the `<HOME>` placeholder per fixture-corpus.md §2) |
| SDK | `@anthropic-ai/claude-agent-sdk` 0.3.235 |
| Node | v25.2.1 |
| OS | Windows 11 Pro 10.0.26200 (`process.platform === 'win32'`) |
| Model | `claude-sonnet-5` for the Matriarch, `haiku` for the trivial Calves |
| Command | `PROBE_SCRATCH=<scratch> node probe/run-probe.ts` |
| Session options | `forwardSubagentText: true`, streaming input mode, `settingSources: []`, `cwd` = an empty scratch directory |

Format and redaction rules: `src/shared/contracts/fixture-corpus.md` §2.
Machine-readable answers: `findings.json` (§3).
Narrative: `docs/protocol-findings.md`.

## Files

| File | Lines | Calves | Max depth | What it is |
| --- | --- | --- | --- | --- |
| `01-parallel-dispatch.ndjson` | 32 | 2 | 1 | two Calves opened by **two `Agent` tool_use blocks of one assistant message** (`message.id msg_011CeBHoaANeHxzXxS7ibjFc`, lines 3 and 6), messages interleaved (7 lane switches across lines 5–27) |
| `02-nested-dispatch.ndjson` | 24 | 2 | 2 | depth 2: the `Agent` tool_use on line 8 is itself inside a message with a non-null `parent_tool_use_id` |
| `03-tool-result-close.ndjson` | 20 | 1 | 1 | one Calf opening and closing normally |
| `04-orphaned-calf.ndjson` | 8 | 1 | 1 | a **background** dispatch — see the caveat below |
| `05-malformed.ndjson` | 23 | 1 | 1 | `03` with line 11 truncated, line 13 non-JSON, line 15 a valid object of unknown `type`; lines 10/12/14/16 are valid |
| `06-permission-prompt.ndjson` | 16 | 1 | 1 | `permissionMode: 'default'` and a Calf that WRITES, so `canUseTool` fires (`Write`, `agentID a3d3c9443c6195211`) |
| `07-compact.ndjson` | 20 | 0 | 0 | one session, five turns, the fourth `/compact`; lines 15 and 16 are the two `user` messages the CLI adds after compacting — see the provenance below |
| `08-slash-commands.ndjson` | 29 | 0 | 0 | one session, seven turns: a trivial prompt, `/context`, `/model`, `/effort`, `/theme`, a project skill, a trivial prompt; the four local-command turns answer with a `<synthetic>` assistant message (lines 6, 9, 12, 15) — see the provenance below |

## Provenance of `07-compact.ndjson`

Captured later than 01–06, by a different script, so the table at the top of
this file does not describe it. This section does.

| | |
| --- | --- |
| Captured | 2026-12-02 (UTC); the capture's own `timestamp` fields read `2026-12-02T02:43:...Z` |
| CLI | `claude` 2.1.235, the binary the SDK bundles: `pathToClaudeCodeExecutable` is left unset (`probe/capture-compact.mjs:4-5`). All five `claude_code_version` fields in the capture read `2.1.235` |
| SDK | `@anthropic-ai/claude-agent-sdk` 0.3.235 |
| Model | `claude-sonnet-5` (the capture's `model` fields) |
| Command | `node probe/capture-compact.mjs <repoRoot> <scratchDir>` |
| Session options | `probe/capture-compact.mjs:100-107`: streaming input, `forwardSubagentText: true`, `permissionMode: 'bypassPermissions'`, `maxTurns: 8`, `model: 'sonnet'`, `settingSources: []`, `cwd` = `<scratchDir>/cwd` (`:19-20`) |
| Prompts | `probe/capture-compact.mjs:22-28`, one session, in order: three trivial prompts, `/compact`, one trivial prompt |

The CLI echoed no typed prompt: the only `user` lines in the capture are the
two it adds after compacting (line 15, `isSynthetic: true`, the continuation
summary; line 16, `isReplay: true`, the `/compact` command's output). So the
capture holds no real user prompt. Redaction is the same as for 01–06
(fixture-corpus.md §2); the script copies it from `probe/run-probe.ts`.

## Provenance of `08-slash-commands.ndjson`

Captured later than 07, by a third script, so neither table above describes
it. This section does.

| | |
| --- | --- |
| Captured | 2026-12-08 (UTC); the capture's own `timestamp` fields read `2026-12-08T20:44:...Z` |
| CLI | `claude` 2.1.235, the binary the SDK bundles: `pathToClaudeCodeExecutable` is left unset (`probe/capture-slash.mjs:6-7`). All seven `claude_code_version` fields in the capture read `2.1.235` |
| SDK | `@anthropic-ai/claude-agent-sdk` 0.3.235 |
| Model | `claude-sonnet-5` (the capture's `model` fields), plus the four `assistant` messages whose `message.model` is `<synthetic>` (lines 6, 9, 12, 15), which answer the local-command turns |
| Command | `node probe/capture-slash.mjs <repoRoot> <scratchDir>` |
| Session options | `probe/capture-slash.mjs:126-133`: streaming input, `forwardSubagentText: true`, `permissionMode: 'bypassPermissions'`, `maxTurns: 8`, `model: 'sonnet'`, `settingSources: ['project']`, `cwd` = `<scratchDir>/cwd` (`:28`), where the throwaway `capture-echo` skill is written under `.claude/skills/` before the session starts (`:29-44`) |
| Prompts | `probe/capture-slash.mjs:46-54`, one session, in order: a trivial prompt, `/context`, `/model`, `/effort`, `/theme`, `/capture-echo` (the project skill), `Reply with exactly the one word: done` |

An earlier run was discarded. It included `/usage`, whose output was the
account's own usage profile (time zone, request counts, most-used skills),
which has no place in a committed fixture. The committed recording is the
second run, made by the script as committed, which omits `/usage` and says why
at `probe/capture-slash.mjs:9-11`.

The capture has no `user` line, so the CLI echoed neither the typed prompts nor
the expanded skill prompt. Redaction is the same as for 01–07
(fixture-corpus.md §2); the script copies it from `probe/run-probe.ts`.

## Caveat on `04-orphaned-calf.ndjson` — read this before writing its test

The contract asks for "a Calf with no `tool_result` at turn end". **CLI 2.1.235
cannot produce that.** Every `tool_use` it emits is answered before the turn's
`result` message, including on interrupt — an interrupted `Agent` call receives
a synthetic `is_error: true` `tool_result` reading *"The user doesn't want to
proceed with this tool use."* That was observed directly; the probe tried the
interrupt path and the `maxTurns: 1` path before settling here.

What this fixture captures instead is the real orphan condition the router must
survive: a **background** dispatch. The lane opens
(`system/task_started`, `task_id a5ae6133e7fdf87aa`, line 5) and the turn's
`result` (line 8) arrives while the Calf is still running — no
`task_updated{status:'completed'}`, no `task_notification`. The `Agent`
`tool_use` on line 3 *is* answered on line 6, but only by the launch
acknowledgement ("Async agent launched successfully"), not by the Calf's work.

So assert **"a lane opened by `task_started` with no terminal `task_updated`
when `result` arrives"**, not "a `tool_use` with no `tool_result`". The latter
is unfalsifiable against this CLI.

## Determinism (contract §4)

Assert on structure and correlation: lane assignment, depth, open/close pairing,
ordering, counts. Never on model prose, timings, token counts, cost, or the
literal id values — those change on every re-run. `session_id` and
`tool_use_id` are deliberately **not** redacted, because correlation tests need
them; they are per-capture, so compare them to each other, never to a constant.

## Additive key: `foregroundDispatch` (verification task A1)

`findings.json` carries one key beyond the shape frozen in `fixture-corpus.md`
§3, which §3 permits: `foregroundDispatch`. It records a later live measurement
answering whether CLI 2.1.235 honours the `PreToolUse` hook the app installs to
force subagent dispatch into the foreground. It does — the CLI invoked the
callback and applied its `updatedInput`, and an otherwise identical run without
the hook dispatched to the background and forwarded no subagent messages.

No capture in this directory changed, and no `fixtures[]` entry was added: the
supporting streams live with the throwaway probe, not in the durable corpus.
Narrative: `docs/protocol-findings.md`, "Fourth question".
