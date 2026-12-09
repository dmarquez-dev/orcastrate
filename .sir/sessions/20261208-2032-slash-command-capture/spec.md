# Slash-command capture

Goal: put a real slash-command capture in the fixture corpus and pin the router's bypassed-turn handling against it, so backlog row F3 keeps only what no capture could answer.

## Context

Backlog row F3 (from `20261112-2120-composer-slash-autocomplete`) says the router's `local_command_output` and bypassed-`result` mappings in `src/main/lane/lane-router.ts` rest on SDK types and docs, not on a capture, and that how the CLI echoes an expanded skill prompt is unmeasured.

The spec phase ran the capture live once, as the discussion decided: one session against the SDK-bundled CLI 2.1.235, model `sonnet`, `bypassPermissions`, `settingSources: ['project']`, in an empty scratch folder holding a throwaway project skill `capture-echo`. The prompts were a trivial prompt, `/context`, `/model`, `/effort`, `/theme`, `/capture-echo` and a closing trivial prompt. An earlier run that also sent `/usage` was discarded, because `/usage` printed the account's own usage profile. The script and the redacted recording sit in this session's `capture/` folder: `capture-slash.mjs` (sha256 `3477779d…957b`) and `08-slash-commands.ndjson` (29 lines, LF only, sha256 `7dcee5c9…fcfad`).

What the recording shows:

- Each of the four local commands (`/context`, `/model`, `/effort`, `/theme`) sends a `system/init`, then ONE `assistant` message whose `message.model` is `<synthetic>`, then a `result` with no `terminal_reason` key and `num_turns` 0. No line has `subtype` `local_command_output`.
- The router therefore shows each command's text once, from the synthetic assistant message. The bypassed `result` adds nothing, because the second half of `routeResult`'s discriminator (Matriarch text since the previous `result`) suppresses it. The mapping is not contradicted. Its docblock premise is: `lane-router.ts:711` says such a turn "produces no `assistant` message".
- The skill turn runs the model loop (six `system` `thinking_tokens` lines, an empty `thinking` block, the reply, `terminal_reason` `completed`). The expanded skill prompt is not echoed: the recording has no `user` line at all.
- With 08 placed in the worktree, the full suite failed 7 tests in 3 files (`tests/router/corpus.test.ts`, `tests/unit/fixtures/recordings-integrity.test.ts`, `src/renderer/src/transcript/tool-summary.test.ts`); every other corpus-wide guard passed.

## Definition of done

1. `probe/capture-slash.mjs` is byte-identical to the session copy: sha256 `3477779d9cb9c7679e242260cd216d1401905a396cf957a8ee7cffe203eb957b`.
2. `tests/fixtures/protocol/08-slash-commands.ndjson` is byte-identical to the session copy: sha256 `7dcee5c92b600fc9e400811d3f6b2b4648bc208b1123eac891b70307a62fcfad`. That is the LF blob's hash and the value `recordings-integrity.test.ts` computes.
3. Every corpus guard holds with 08 present. This needs a `findings.json` `fixtures[]` entry for 08, the `fixture-corpus.md` §1 layout lines, an additive amendment that names no session, 08's pin in `recordings-integrity.test.ts`, and `tool-summary.test.ts` counting eight captures.
4. `tests/fixtures/protocol/README.md` has a Files row for 08 and a provenance section in the shape of 07's. The section names the discarded `/usage` run and why it was discarded.
5. `probe/README.md` documents `probe/capture-slash.mjs` beside `capture-compact.mjs`.
6. A new replay test pins two things against 08. Each of the four local-command turns yields exactly one Matriarch `assistant_text`, whose `raw` is the turn's `<synthetic>` assistant line. Each of their `result`s yields only the `system` `result:success` event.
7. The replay test pins that the skill turn routes as an ordinary model turn and that 08 yields no `user_message`, with a counter that reads 2 on 07 as its control.
8. The replay test pins that 08 has no `local_command_output` line, and its header says 08 therefore pins no mapping for it.
9. `routeResult`'s docblock states what 08 shows. `routeSystem`'s `local_command_output` paragraph states that its mapping rests on the SDK declaration alone.
10. No router code changes: every changed line of `lane-router.ts` lies inside a docblock.
11. `tests/router/slash-command-output.test.ts`'s header no longer says no fixture records a slash command.
12. The census prose that 08 makes false is corrected: the `pending-echo.ts` docblock, the `user-prompt.test.ts` header, and the `hygiene.test.ts` "All eleven" paragraph.
13. `docs/protocol-findings.md` has an 08 section, and its `lane-router.ts` line citations name the lines that hold their symbols after T2's edits.
14. `npm --prefix <worktree> run typecheck` exits 0, and `npm --prefix <worktree> test` exits 0 with 198 test files.
15. Backlog row F3 is rewritten at Gate 3 and narrowed to the `local_command_output` half. The new text names the commands tried (`/context`, `/model`, `/effort`, `/theme`, plus `/usage` in the discarded run). The skill half and the bypassed-result half are answered by 08.

## Scope

The three tasks in `manifest.json`: T1 lands the capture and keeps the corpus guards holding; T2 pins the router against 08 and corrects the docblocks 08 falsifies; T3 updates the protocol narrative and census prose and verifies the whole tree. The F3 rewrite is the orchestrator's, at Gate 3.

### Not in scope

- Any change to router behaviour. 08 contradicts no mapping, so, per the discussion, no code changes and no transcript human check is added (DoD 10 carries this).
- A further capture hunting for a `local_command_output` producer. That is what F3's rewritten text keeps open.
- How `system` `thinking_tokens` lines or an empty `thinking` block are routed or rendered. 08 is the first fixture with them, and every corpus-wide router test passed with 08 present.
- Adding 08 to `user-prompt.test.ts`'s `FIXTURES`: 08 has no `user` line, so it carries nothing for that survival proof.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Where do the capture script and recording live until a task commits them? | In this session's `capture/` folder in the main checkout. T1 copies them in with `cp` and checks the sha256. Scratch does not outlive the spec phase's thread. | 1 | sir-core "Scratch space"; `.sir/sessions/20261208-2032-slash-command-capture/capture/` |
| Should the `/usage` turn be committed? | No. Its output was the account's usage profile (time zone, request counts, most-used skills). The capture was re-run once without it, and the script says why at `:9-11`. | 4 | First run's line 9 (discarded); `capture-slash.mjs:9-11` |
| Does `bypassPermissions` in the capture matter? | It is the Gate 1 decision and mirrors `probe/capture-compact.mjs:103`. The run made 0 tool calls (0 `tool_use` in 08, against 3 in `03-tool-result-close.ndjson`). An automated security review flagged the setting; the committed script keeps the options that produced the recording. | 1 | `discussion.md:48-49`; grep counts |
| Does 08 contradict a router mapping? | No. Each bypassed turn yields one Matriarch `assistant_text`, from its synthetic assistant message, and its `result` adds none. Only the docblock premise at `:711` is false, so the fix is docblock-only and needs no human check. | 1 | `lane-router.ts:711`, `:754`; 08 lines 6, 9, 12, 15; architect's out-of-tree replay |
| Is F3 deleted or rewritten? | Rewritten, because no command tried emitted `local_command_output`. | 1 | `discussion.md:62-63`; `grep -c local_command_output` on 08 prints 0 |
| Does the bundled CLI produce `local_command_output` at all? | A literal search of `claude.exe` found the string only in the SDK message schema, in an `sdkMessageAdapter` that consumes it, and in token-accounting keys. No producer was found by that search; one built from a variable would not show. | 1 | `node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe` |
| How does the replay test find the skill turn and the bypassed turns? | By prompt order, which the script fixes, and for the bypassed turns also by the absent `terminal_reason` key: one population read two ways. | 1 | `capture-slash.mjs:46-54` |
| Does `/context`'s `result` equal its assistant text? | No: it is the text plus `"\n\n"` (1642 vs 1640 characters). The other three are equal, so T2 C5 compares to the assistant line, not the result string. | 1 | 08 lines 6-7 (architect) |
| Is 08 the first bypassed `result` in the corpus? | No: 07 line 17 (`/compact`) has no `terminal_reason` and an empty `result`. So no capture records the result-string branch firing, and T2 C14 says so. | 1 | `07-compact.ndjson:17` |
| Why is `pending-echo.ts` in scope? | Its docblock says "26 across the seven fixtures", false once 08 lands. The `user` count stays 26 across eight. | 1 | `grep -c '^{"type":"user"'` per fixture: 7, 5, 4, 1, 4, 3, 2, and 0 for 08 |
| Must the tasks run in sequence? | Yes, for content, not for build concurrency. T2 replays the 08 that T1 lands, and T3 re-measures `lane-router.ts` lines that T2 moves. | 1 | `manifest.json` `dependsOn` |

## Contracts

No new contract. T1 amends the existing repository contract `src/shared/contracts/fixture-corpus.md` additively (§1 layout and an amendment paragraph). That is the file `tests/router/corpus.test.ts` reads as "the contract names", and 07's amendment there is the precedent.

## Open questions

None. Gate 2 decided D1: 08 ships as captured, `/context` turn included. It decided D2: the orchestrator rewrites F3 at Gate 3.
