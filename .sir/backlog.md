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
2026-11-20 20261119-2021-permission-modes-from-sdk Remove fork, which the user does not expect to use: its Pod-tab control (`src/renderer/src/pods/PodTab.tsx`, `src/renderer/src/pods/fork-control.ts`, `src/shared/fork-eligibility.ts`), `forkPod` in `src/main/pod-manager/pod-manager.ts` and the store, and its IPC. Migration 5's ancestry columns need a schema decision: keep them (recommended, so no rebuild migration is needed) or rebuild the table. Start/stop, `/exit`, send-to-open and the Pod status and action inventory were done by 20261202-2053-composer-exit-command (its spec.md lists every status and action with a citation). Check: every fork control removed has a test, and `git grep -nw forkPod -- src` prints nothing. Source: the user, at Gate 3.
2026-12-03 20261202-2053-composer-exit-command Add retention to the profile database's events table. /clear now hides earlier rows without deleting them, and the profile measured at Gate 1 held raw at about 1.7 times payload (17,351,826 against 10,254,363 bytes) with one day adding 25 MB. Two routes: stop storing raw beside payload, or prune events older than a cutoff. Recommended: first list what reads OrcaEvent.raw (git grep -nw raw -- src), and drop raw if nothing outside debugging needs it. Check, read-only on the profile db: SELECT sum(length(payload)), sum(length(raw)), count(*) FROM events.
2026-12-03 20261202-2053-composer-exit-command `sendComposer` in `src/renderer/src/state/store.ts` still issues `pods.send` to a Pod deleted while its `pods.open` was in flight (the `applyPod` guard skips the re-add, then the send runs anyway). Return before the send when `store.deletedPods` holds the Pod. Check: a test that deletes the Pod while a deferred `pods.open` is pending asserts `podSend` stays `[]`, and fails with the guard removed.
2026-12-03 20261202-2053-composer-exit-command The `/exit` branch of `onSend` in `src/renderer/src/App.tsx` has no in-flight guard, so a second Enter during a stop calls `pods.close` again, and its `setComposerText(podId, '')` after a successful stop wipes text typed while the stop ran. Ignore `/exit` while that Pod's stop is in flight, and clear only if the draft is still an exit command. Check: an app test that presses Enter twice on `/exit` sees `podClose` once, and one that types during a deferred stop keeps the new text.
2026-12-03 20261202-2053-composer-exit-command The S6 comment in `src/renderer/src/__tests__/message-alerting.e2e.test.tsx` ("an info raised under any other key, or none, would stand beside the second") is false for a different stable key, because `addOrReplace` in `NotificationProvider.tsx` replaces by any matching key. Reword it to say the test pins a stable key, and name `pod-lifecycle-actions.test.tsx` as where the literal `pod-close` is pinned. Check: `git grep -n "under any other key" -- src` prints nothing.
2026-12-03 20261202-2053-composer-exit-command The orphaned-Pod notice in `src/shared/startup-reconciliation-notice.ts` still reads "Orphaned. Press Open to start this Pod again.", and the Open control was removed by 20261202-2053-composer-exit-command (a closed Pod now opens when a message is sent). Reword it to "Send a message to start this Pod again." and update the tests that pin it verbatim: `src/renderer/src/__tests__/relaunch.e2e.test.tsx`, `message-alerting.e2e.test.tsx`, `tests/unit/pod-manager/startup-reconciliation.test.ts` and `src/renderer/src/transcript/startup-reconciliation.test.tsx`. Check: `git grep -n "Press Open" -- src tests` prints nothing.
