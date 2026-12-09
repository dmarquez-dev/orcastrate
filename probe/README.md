# `probe/` — THROWAWAY

This directory is **not part of the application**. Nothing under `src/` imports
it, nothing under `tests/` imports it, and it is not built by
`electron-vite build`. It exists only to have produced the durable artefacts in
`tests/fixtures/protocol/`, and is left unmaintained afterwards. Deleting it
does not affect the build, the tests, or the app.

What is durable is the output, not this code:

| Durable (keep, tests depend on it) | Throwaway (this directory) |
| --- | --- |
| `tests/fixtures/protocol/*.ndjson` | `probe/run-probe.ts` |
| `tests/fixtures/protocol/findings.json` | `probe/agents/*.md` |
| `docs/protocol-findings.md` | `probe/package.json` |
| | `probe/capture-compact.mjs` |
| | `probe/capture-slash.mjs` |

## What it does

Drives the real `claude` CLI through `@anthropic-ai/claude-agent-sdk` in
**streaming input mode** with `forwardSubagentText: true`, and writes every SDK
message it receives, verbatim, as one JSON value per line. The only mutation is
the redaction required by `src/shared/contracts/fixture-corpus.md` §2.

It then derives `findings.json` from those captures — it does not hand-write
any answer. Every boolean in `findings.json` is computed from the streams in
`tests/fixtures/protocol/` or from a real invocation of the CLI.

The probe prompts are deliberately trivial ("report the current directory name
and stop"). The probe observes **dispatch shape**, not work.

## Re-running it

```sh
# Live. Spends real tokens: ~9 short sessions.
PROBE_SCRATCH=/some/scratch/dir node probe/run-probe.ts

# Replays the cached runs under $PROBE_SCRATCH/raw and only re-derives
# findings.json. Costs nothing.
PROBE_REUSE=1 PROBE_SCRATCH=/some/scratch/dir node probe/run-probe.ts
```

To re-shoot a single capture, delete just its cache file
(`$PROBE_SCRATCH/raw/<name>.json`) and run with `PROBE_REUSE=1`.

| Env var | Default | Meaning |
| --- | --- | --- |
| `PROBE_SCRATCH` | `<tmpdir>/orcastrate-probe` | working dir for the probe sessions, run cache, and evidence dump. Never inside the repo. |
| `PROBE_CLI` | resolved from `PATH` (`where claude` / `which claude`); if that fails, unset, and the SDK uses the CLI binary it bundles | the CLI binary to drive. No absolute path is hardcoded anywhere in this directory. |
| `PROBE_REUSE` | unset | `1` replays cached runs instead of calling the CLI |

Node ≥ 23.6 runs the `.ts` file directly (native type stripping). `probe/package.json`
exists only to mark this directory ESM.

## The runs

| Run | Fixture | What it forces |
| --- | --- | --- |
| `01-parallel-dispatch` | yes | two `Agent` tool_use blocks in **one** assistant message |
| `02-nested-dispatch` | yes | a subagent that itself dispatches a subagent (depth 2) |
| `03-tool-result-close` | yes | one subagent completing normally |
| `04-orphaned-calf` | yes | a **background** dispatch, so the Calf lane is still open at `result` |
| `05-malformed` | yes | derived from 03 by hand-corrupting lines (the one file §2 exempts) |
| `06-permission-prompt` | yes | a subagent that WRITES, under `permissionMode: 'default'`, so `canUseTool` fires |
| `x-no-forward` | no | control: the same run with `forwardSubagentText` unset |
| `x-steering` | no | actually calls `SendMessage` / `TaskStop` / `TaskOutput` |
| `x-env` | no | passes only `{ PROBE_MARKER }` as `env` and prints `$PATH` length |
| `x-resume` | no | resumes run 03's session through `options.resume` |

`--permission-mode` values are enumerated by passing each candidate to the CLI
with `--help`; commander validates the choice before any model call, so that
check costs nothing.

## Two things worth knowing before you re-run it

1. **The dispatch tool is called `Agent` in CLI 2.1.235**, not `Task`. The
   analysis accepts both names.
2. **Agents run in the background by default.** A background dispatch returns
   an "Async agent launched" ack immediately and forwards **no** subagent
   messages into the parent stream. Every prompt here that needs real nesting
   says `run_in_background: false` explicitly. Drop that and the probe silently
   captures nothing.

## `verify-foreground.ts` — the A1 verification run

Added after the fact by verification task A1, and throwaway on the same terms.
It answers one question: does CLI 2.1.235 actually invoke the `PreToolUse` hook
that `src/main/pod/options.ts` installs to force foreground dispatch?

Unlike `run-probe.ts` it **imports the shipped code** (`buildSdkOptions`,
`forceForegroundDispatch`, `FOREGROUND_DISPATCH_DIRECTIVE`) instead of
reconstructing the options, so what it measures is the product's own
configuration. Only additive keys (`model`, `agents`, `maxTurns`,
`settingSources`) are layered on top.

Four runs, one trivial dispatch each, prompt deliberately silent about
`run_in_background`:

| Run | Hook | Directive |
| --- | --- | --- |
| `shipped` | yes | yes |
| `control-none` | no | no |
| `hook-only` | yes | no |
| `directive-only` | no | yes |

```sh
PROBE_SCRATCH=/some/scratch/dir node probe/verify-foreground.ts
PROBE_REUSE=1 PROBE_SCRATCH=/some/scratch/dir node probe/verify-foreground.ts
```

It writes the redacted streams to `probe/evidence/foreground-*.ndjson` (kept
here, **not** in `tests/fixtures/protocol/`, because they are supporting
evidence rather than corpus captures, so no `fixtures[]` entry is owed for
them) and adds the `foregroundDispatch` key to
`tests/fixtures/protocol/findings.json`, which §3 permits as an additive key.
Answer: the hook **is** honoured. See `docs/protocol-findings.md`.

## `capture-compact.mjs` — the `/compact` capture

Added later, and throwaway on the same terms as the rest of this directory. It
produced `tests/fixtures/protocol/07-compact.ndjson`: one session held open
across five prompts (three trivial ones, `/compact`, one trivial one), to
record the `user` messages the CLI adds after compacting.

```sh
# Live. Spends real tokens: one session, five turns.
node probe/capture-compact.mjs <repoRoot> <scratchDir>
```

`<repoRoot>` is where it loads the SDK from (`node_modules/@anthropic-ai/claude-agent-sdk`);
`pathToClaudeCodeExecutable` is left unset, so the SDK runs the CLI it bundles.
It writes `07-compact.ndjson` (redacted, as `run-probe.ts` redacts) and
`raw-unredacted.json` into `<scratchDir>` only (`capture-compact.mjs:131-133`)
— never into the repo. Copying the capture into the corpus is a separate,
deliberate step.

Its header comment says the session runs "for three turns" (`:3`), but
`PROMPTS` holds five (`:22-28`) and it sends all five; the capture has five
`result` lines. The
comment is wrong and is left as it is: the file is kept byte-identical to the
copy that produced the capture.

## `capture-slash.mjs` — the slash-command capture

Added later still, and throwaway on the same terms. It produced
`tests/fixtures/protocol/08-slash-commands.ndjson`: one session held open
across seven prompts (`PROMPTS`, `:46-54`) — a trivial prompt, `/context`,
`/model`, `/effort`, `/theme`, the throwaway project skill `/capture-echo`,
and `Reply with exactly the one word: done` — to record what the CLI emits for
local slash commands and for a skill invocation.

```sh
# Live. Spends real tokens: one session, seven turns.
node probe/capture-slash.mjs <repoRoot> <scratchDir>
```

`<repoRoot>` is where it loads the SDK from, as for `capture-compact.mjs`, and
`pathToClaudeCodeExecutable` is left unset, so the SDK runs the CLI it bundles.
Before the session starts it writes the `capture-echo` skill under
`<scratchDir>/cwd/.claude/skills/` (`:29-44`), which is why its options set
`settingSources: ['project']` where `capture-compact.mjs` sets `[]`. It writes
`08-slash-commands.ndjson` (redacted, as `run-probe.ts` redacts) and
`raw-unredacted.json` into `<scratchDir>` only (`:157-159`) — never into the
repo. Copying the capture into the corpus is a separate, deliberate step.

`/usage` is deliberately not among the prompts, and the script says why
(`:9-11`): its output is the account's own usage profile.

Its header comment (`:3-6`) lists the prompts as a trivial prompt, local slash
commands, a command the CLI does not offer and a skill invocation, without the
closing `Reply with exactly the one word: done` that `PROMPTS` (`:46-54`) sends;
the capture has seven `result` lines. The comment is incomplete and is left as
it is: the file is kept byte-identical to the copy that produced the capture,
as `capture-compact.mjs` is.
