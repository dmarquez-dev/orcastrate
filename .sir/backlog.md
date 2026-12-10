# Backlog

<!-- Project-level, not session-level. Append one line per item at Gate 3,
     after approval: the date, the session id, and the action in a
     sentence. Never create this file when there is nothing to append. -->

<!-- Example: 2026-10-26 oauth-login Defer rate-limiting the refresh endpoint to a later session. -->

<!-- Seeded 2026-10-29 from the open items of the previous framework's backlog
     (.dir-sdlc/backlog.md and .dir-sdlc/handoff-after-keyword-sweep.md), every
     file:line citation re-measured against the tree that day. Session ids
     dir-audit-2026-10-09, dir-handrun-2026-10-07 and dir-handoff-2026-10-26
     name DIR blocks that had no session of their own. -->

## Correctness

## Tests and guards

## Prose drift

## Cosmetic and structural

## Design decisions

## Tooling

## Ungrouped (Gate 3 appends land here)
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: direct Calf steering (`src/main/pod/pod-runner.ts:486` still returns `{ supported: false }`); the steering tools exist, and the open question is how a user-authored message sent by the host reaches an agent without becoming that agent's permission consent (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:444-452`).
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: the full config manager (MCP servers, hooks builder, agent/skill browsing), MVP-deferred at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:438`.
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: adopting terminal-started Claude Code sessions by scanning `~/.claude/projects/`, MVP-deferred at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:437`.
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: macOS and Linux validation, MVP-deferred at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:443`.
2026-11-13 20261112-2120-composer-slash-autocomplete F1: render `system`/`informational` messages at levels other than `info`. Blocker: a design for each level. An Orcastrate-owned visible marker is buildable: the LaneRouter purity rule (`src/main/lane/purity.test.ts`) admits named value-only shared modules through `PERMITTED_SHARED_MODULES`, and `src/shared/conversation-boundary.ts` is the precedent for a router-stamped marker the transcript filter exempts. Mapping these to `assistant_text` would attribute hook feedback to Claude.
2026-11-13 20261112-2120-composer-slash-autocomplete F3: capture into `tests/fixtures/protocol` a slash-command turn that emits `local_command_output`. Blocker: the `local_command_output` mapping in `routeSystem` (`src/main/lane/lane-router.ts`) rests on the SDK's `SDKLocalCommandOutputMessage` declaration and the hand-built messages in `tests/router/slash-command-output.test.ts` alone. Commands tried against the SDK-bundled CLI 2.1.235: `/context`, `/model`, `/effort` and `/theme`, which in `08-slash-commands.ndjson` each sent a `<synthetic>` `assistant` message instead, and `/usage`, in an earlier run discarded because its output was the account's usage profile. Check: `grep -c '"subtype":"local_command_output"' tests/fixtures/protocol/*.ndjson` prints 0 for every file. The skill-echo and bypassed-`result` halves are answered by 08.
2026-11-13 20261112-2120-composer-slash-autocomplete F5: reconcile a Pod's displayed `permissionMode` (`src/renderer/src/pods/PodTab.tsx`) with `system`/`init.permissionMode`. Blocker: no command is known to change it, and which side wins is a design decision.
2026-11-13 20261112-2120-composer-slash-autocomplete F6: terminal-only commands are offered before a Pod's first turn, because the SDK carries `terminal_slash_commands` only on `system`/`init` (`SDKControlInitializeResponse` has no terminal field). Blocker: the SDK surface. Each Pod's latest init's terminal set is now stored and seeds its next session (20261209-2053-persist-slash-commands), so this holds only for a Pod's first session, which has nothing stored.
2026-11-13 20261112-2120-composer-slash-autocomplete Deferred, not execution gaps, from the slash-command autocomplete spec: commands for Calf lanes.
2026-11-13 20261112-2120-composer-slash-autocomplete `routeResult` in `src/main/lane/lane-router.ts` treats `terminal_reason: null` as unset, beyond the SDK's declared `terminal_reason?: TerminalReason`. Revisit if the SDK starts sending null for a real reason. Check: `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts`.
2026-12-10 20261209-2053-persist-slash-commands `STORE_METHODS` in `tests/unit/store/schema.test.ts` omits `latestClearSeq`, an `EventStore` member (`src/shared/contracts/event-store.ts`), and the test "exposes exactly the contract methods, all synchronous" only checks that the store's own methods contain the list (`expect.arrayContaining`): add `'latestClearSeq'` to `STORE_METHODS` and retitle the test to say every contract method is present. Check: `git grep -nw latestClearSeq -- tests/unit/store/schema.test.ts` prints a line.
