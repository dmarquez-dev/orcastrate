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
2026-11-13 20261112-2120-composer-slash-autocomplete Deferred, not execution gaps, from the slash-command autocomplete spec: inline ghost text, fuzzy or case-insensitive matching, commands for Calf lanes, stamping `origin` on prompts, persisting command lists, and changing the Composer placeholder.
2026-11-13 20261112-2120-composer-slash-autocomplete `routeResult` in `src/main/lane/lane-router.ts` treats `terminal_reason: null` as unset, beyond the SDK's declared `terminal_reason?: TerminalReason`. Revisit if the SDK starts sending null for a real reason. Check: `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts`.
2026-12-08 20261207-1844-open-pod-on-activate Hide Send while a Pod is closed and put its Start or Resume button in Send's slot in the composer's bottom row (the user's note on Gate 3 human check H2), reversing that session's Gate 2 D1, which kept Send rendered and disabled below the note and the control; apply the same layout to the beached Pod's Reconnect (recommended: one layout rule for both disabled states) or keep Reconnect where it is. Touches the control placement in `src/renderer/src/composer/Composer.tsx` and the tests that expect a rendered, disabled Send on a closed Pod (`src/renderer/src/composer/Composer.test.tsx`, `src/renderer/src/__tests__/pod-open.e2e.test.tsx`, `src/renderer/src/__tests__/pod-stop.e2e.test.tsx`). Check: a closed Pod's composer renders no `TEST_IDS.composerSend` element and the Start or Resume button sits in the bottom row where Send was; an open Pod still shows an enabled Send.
2026-12-08 20261207-1844-open-pod-on-activate Restate in place the convention the header of `src/shared/startup-reconciliation-notice.ts` attributes to session `2026-10-09-orcastrate-guard-hardening` (the module is the first non-contract member of `src/shared/`) and drop the session name, per the project lesson that docblocks name no session. Check: `git grep -n guard-hardening -- src` prints nothing (1 line at e6ef37c).
2026-12-08 20261207-1844-open-pod-on-activate Make `badges the asking Pod while another Pod is active, then answers with a trimmed reason and clears` in `src/renderer/src/__tests__/permissions.e2e.test.tsx` hold under load: it hit vitest's 5000 ms default once in four full `npm test` runs during that session's T7 review, in the run that took about 1.9x the others; find the slow wait or give the test an explicit timeout. Check: four consecutive `npm --prefix <checkout> test` runs pass it.
