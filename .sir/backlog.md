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
2026-11-13 20261112-2120-composer-slash-autocomplete F6: terminal-only commands are offered before a Pod's first turn, because the SDK carries `terminal_slash_commands` only on `system`/`init` (`SDKControlInitializeResponse` has no terminal field). Blocker: the SDK surface. Each Pod's latest init's terminal set is now stored and seeds its next session (20261209-2053-persist-slash-commands), so this holds only for a Pod's first session, which has nothing stored.
2026-11-13 20261112-2120-composer-slash-autocomplete Deferred, not execution gaps, from the slash-command autocomplete spec: commands for Calf lanes.
2026-11-13 20261112-2120-composer-slash-autocomplete `routeResult` in `src/main/lane/lane-router.ts` treats `terminal_reason: null` as unset, beyond the SDK's declared `terminal_reason?: TerminalReason`. Revisit if the SDK starts sending null for a real reason. Check: `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts`.
2026-12-15 20261215-1929-permission-mode-from-cli Show every Pod's permission mode on its tab at a glance, not only bypass: today `src/renderer/src/pods/PodTab.tsx` renders only the bypass badge (`TEST_IDS.podTabBypassBadge`). Either colour the tab or its border per mode (for example red for bypass, blue for plan) or add a small per-mode icon; choose between the two at that session's Gate 1 (recommended: the icon, since colour alone does not reach a colour-blind user). The mode already follows the CLI through `push:podPermissionMode`, so this is renderer-only.
