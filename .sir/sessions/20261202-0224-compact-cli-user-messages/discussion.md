# compact-cli-user-messages

Stop the CLI's own post-`/compact` messages — the continuation summary ("This session is being continued from a previous conversation…") and the `<local-command-stdout>Compacted </local-command-stdout>` echo — from being stored as `user_message` and rendering as "You" turns, by first capturing a real `/compact` turn to learn which field marks them, then routing them out of `user_message`.

## Context

- Source rows in `.sir/backlog.md` at `ab5a372`: line 39 (the `/compact` defect, reported by the user as H1 at Gate 3 of `20261202-0008-clear-boundary-marker`) and line 33 (F3: capture a real slash-command turn into `tests/fixtures/protocol`), which line 39 names as its precondition.
- The one emit site: `routeBlock`'s user-text branch at `src/main/lane/lane-router.ts:370` emits every `user` text block as `user_message`, whatever the message's flags say.
- The SDK declares `isSynthetic?: boolean` at `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:4939` and `:4989`, and `isReplay: true` at `:5022`. Which of these, if any, the CLI sets on the two messages is unmeasured.
- The corpus contract `src/shared/contracts/fixture-corpus.md` §1 lists exactly six fixtures (01–06); §2 fixes the NDJSON format and redaction, and every capture must hold at least one complete turn (`system` init through `result`).
- The probe (`probe/run-probe.ts`, throwaway per `probe/README.md`) drives the real CLI through the SDK and spends real tokens; `probe/verify-foreground.ts` is the precedent for a later live run that imports shipped code and keeps its streams in `probe/evidence/`.
- Lesson at `.sir/lessons.md:45`: before a router change, list the `SDKMessage` union's `type` values (and here, the `SDKUserMessage` flags) against `route`'s cases.
- Lesson at `.sir/lessons.md:46`: a human check from a worktree dev build opens the real profile database.
- PR mode · gh ready. No `CLAUDE.md` or auto-memory line overrides the PR closeout (preflight `claudeMd: []`, `memory: []`).

## Decisions

- Track: Standard (Gate 1, approved).
- Branch: `fix/compact-cli-user-messages`, `branchType` `fix`.
- E1 (`expensive-to-reverse`; the corpus contract was frozen at an earlier Gate 2). Question: where does the captured `/compact` stream live? Options: (1, recommended) add `07-compact.ndjson` to `tests/fixtures/protocol/` and amend `fixture-corpus.md` §1 and the corpus README additively; (2) keep it under `probe/evidence/`, as the foreground verification did. Answer: option 1 — `07-compact.ndjson` in the corpus, with `fixture-corpus.md` §1 and `tests/fixtures/protocol/README.md` amended additively.
- The capture is live, through the probe's own harness; spending real tokens for it is approved. The probe stays throwaway.
- Scope is the `/compact` turn only. How the CLI echoes an expanded skill prompt stays open on F3, and row 33 is narrowed to that at Gate 3; row 39 is closed.
- Routing is decided from the field the capture shows, not from the SDK type alone. If the capture shows no field that distinguishes the CLI-added messages from a real user prompt, that is an escalation, not a guess. What the messages become instead of `user_message` is decided at spec from the capture.
- Done means: a fixture-driven router test that the captured turn yields no `user_message` for the summary or the echo while a real user prompt in the same capture still does; one human check — `/compact` in a dev-build Pod shows no "You" turn for either below the "Conversation compacted" divider.
- Dispatch models: implementers and reviewers on opus, `sir-git` on haiku.
