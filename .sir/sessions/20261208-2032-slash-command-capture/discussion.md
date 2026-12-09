# Slash-command capture

Clear backlog row F3 (`.sir/backlog.md:33`, from `20261112-2120-composer-slash-autocomplete`):
capture into `tests/fixtures/protocol` a real slash-command turn that emits
`local_command_output` and a turn that expands a skill prompt, and pin the router's
`local_command_output` and bypassed-`result` mappings against that capture instead of against
SDK types and docs.

## Context

PR mode · gh ready. No CLAUDE.md or auto-memory line overrides the PR closeout (preflight at
`d5b07c7` printed `claudeMd: []`, `memory: []`).

- The two mappings the row names live in `src/main/lane/lane-router.ts` at `d5b07c7`:
  `local_command_output` with a non-empty string `content` becomes one Matriarch
  `assistant_text` in place of the `system` event (`:598`, docblock `:528-537`); a `result`
  whose `terminal_reason` is unset or null, with subtype `success`, not `is_error`, a non-empty
  `result`, and no Matriarch `assistant_text` since the previous `result`, emits that string as
  a Matriarch `assistant_text` before the `system` `result:success` event (`:748`, docblock
  `:705-730`). Both rest on SDK types: `SDKLocalCommandOutputMessage` (`subtype:
  'local_command_output'` at `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:4262`) and
  `terminal_reason?: TerminalReason` (`sdk.d.ts:4599`, `:4645`; the union at `:7911` has no
  null).
- The precedent capture is `probe/capture-compact.mjs`: a "spec-phase capture" (`:1`) that
  holds one streaming-input session open over several prompts, leaves
  `pathToClaudeCodeExecutable` unset so the SDK runs its bundled CLI 2.1.235 (`:4-5`), copies
  the redaction from `probe/run-probe.ts` (`:30-80`), and sets `forwardSubagentText: true`,
  `permissionMode: 'bypassPermissions'`, `maxTurns: 8`, `model: 'sonnet'`,
  `settingSources: []` (`:100-107`). Its output became `07-compact.ndjson`, whose provenance
  section is in `tests/fixtures/protocol/README.md:33-52`.
- Installed SDK: `@anthropic-ai/claude-agent-sdk` 0.3.235.
- `tests/unit/fixtures/recordings-integrity.test.ts` enumerates every `.ndjson` under
  `tests/fixtures/protocol` and `probe/evidence` (`:4`, `:65-71`) and pins a hash per recording
  (`:41-61`, 07 at `:61`), so a new fixture needs its own pin there.
- `tests/router/cli-user-messages.test.ts` replays 07 through the router (`:36`, `:104`) and is
  the model for the new replay test.
- 07's README notes that the CLI echoed no typed prompt and that `/compact`'s output arrived as
  an `isReplay: true` user message, not as `local_command_output` (`README.md:48-51`; also
  backlog row F3).

## Decisions

- Track: Standard, approved at Gate 1. Branch `test/slash-command-capture`.
- The capture is new, in a script beside `probe/capture-compact.mjs` (working name
  `probe/capture-slash.mjs`), reusing its harness and redaction. One session: a trivial prompt,
  local slash commands expected to bypass the model loop (which ones is the spec phase's to
  choose from the bundled CLI), and one invocation of a throwaway project skill.
- The capture runs live once, in the spec phase, by the orchestrator, against the user's Claude
  login, with the SDK-bundled CLI, model `sonnet`, `bypassPermissions`, in an empty scratch cwd.
  Criteria are written against the captured stream, not against declared SDK types.
- The skill is written into a `.claude/skills/` folder inside the scratch cwd, so the capture
  sets `settingSources: ['project']` where 07's capture set `[]`.
- The fixture is `tests/fixtures/protocol/08-slash-commands.ndjson`, with a provenance section
  in `tests/fixtures/protocol/README.md` in the shape 07's has, and its hash pinned in
  `recordings-integrity.test.ts` beside 01–07.
- `findings.json` and `src/shared/contracts/fixture-corpus.md` change only if that contract
  requires a new fixture to be listed; the spec phase reads both before deciding.
- A new replay test under `tests/router/` pins: `local_command_output` → one Matriarch
  `assistant_text`; a bypassed `result` showing its text only when the turn had no Matriarch
  text; and how the expanded skill prompt is routed.
- If the capture contradicts a mapping, the router is fixed in this session (and one transcript
  human check in the running app is then added). If no command tried emits
  `local_command_output`, backlog row F3 is rewritten to name the commands tried, not deleted.
  Otherwise F3 is removed at Gate 3.
