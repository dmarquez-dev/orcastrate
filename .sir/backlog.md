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
2026-11-13 20261112-2120-composer-slash-autocomplete F3: capture into `tests/fixtures/protocol` a slash-command turn that emits `local_command_output` and one that expands a skill prompt. Blocker: the `local_command_output` and bypassed-`result` mappings in `src/main/lane/lane-router.ts` rest on SDK types and docs, not on a capture, and how the CLI echoes an expanded skill prompt is unmeasured. `/compact` is captured (`07-compact.ndjson`): its echo arrives as an `isReplay: true` user message, not as `local_command_output`.
2026-11-13 20261112-2120-composer-slash-autocomplete F5: reconcile a Pod's displayed `permissionMode` (`src/renderer/src/pods/PodTab.tsx`) with `system`/`init.permissionMode`. Blocker: no command is known to change it, and which side wins is a design decision.
2026-11-13 20261112-2120-composer-slash-autocomplete F6: terminal-only commands are offered before a Pod's first turn, because the SDK carries `terminal_slash_commands` only on `system`/`init` (`SDKControlInitializeResponse` has no terminal field). Blocker: the SDK surface; the list is shown unfiltered until the first `init`, as Gate 2 decided.
2026-11-13 20261112-2120-composer-slash-autocomplete Deferred, not execution gaps, from the slash-command autocomplete spec: inline ghost text, showing `argumentHint`, fuzzy or case-insensitive matching, commands for Calf lanes, stamping `origin` on prompts, persisting command lists, and changing the Composer placeholder.
2026-11-13 20261112-2120-composer-slash-autocomplete `routeResult` in `src/main/lane/lane-router.ts` treats `terminal_reason: null` as unset, beyond the SDK's declared `terminal_reason?: TerminalReason`. Revisit if the SDK starts sending null for a real reason. Check: `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts`.
2026-11-20 20261119-2021-permission-modes-from-sdk Review Pod statuses and actions now that slash commands reach the SDK. The user does not expect to use fork, and thinks start/pause may be redundant once `/clear` and `/exit` work. List every Pod status and every user action on a Pod (fork, start/stop, pause/resume, delete), and for each say what a slash command or the SDK already covers. Remove what is redundant. Fork includes `forkPod` and migration 5's ancestry columns, so removing it needs a schema decision: keep the columns, or rebuild. Recommended: get `/exit` working first (`/clear` and `/compact` show a transcript divider since 20261202-0008-clear-boundary-marker), then remove the redundant controls in one session, and keep fork's schema even if its UI goes. Check: the list is written into the session's spec with a citation for each status and action, and every control that is kept or removed has a test. Source: the user, at Gate 3.
2026-12-02 20261202-0224-compact-cli-user-messages Update the corpus-count prose that the seventh capture `07-compact.ndjson` ages. In `src/main/pod-manager/pending-echo.ts`, the module docblock's claim that every text-carrying `user` message in the corpus is a Calf opening prompt holds only for 01–06: 07's lines 15 and 16 are Matriarch text, flagged `isSynthetic` and `isReplay`. Add 07 to the fixture list in `tests/unit/ipc/user-prompt.test.ts` (it names six, and its docblock says "all six fixtures"), or state why 07 is excluded. In `src/renderer/src/__tests__/hygiene.test.ts`, re-measure the extension census docblock ("6 `.ndjson`", "All ten"). Add a 07 section to `docs/protocol-findings.md`. Check: `grep -c 07-compact` prints 0 today for `docs/protocol-findings.md`, `tests/unit/ipc/user-prompt.test.ts` and `src/main/pod-manager/pending-echo.ts`, and `find tests probe -name '*.ndjson' | wc -l` prints 11.
