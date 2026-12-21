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
2026-11-13 20261112-2120-composer-slash-autocomplete F6: terminal-only commands are offered before a Pod's first turn, because the SDK carries `terminal_slash_commands` only on `system`/`init` (`SDKControlInitializeResponse` has no terminal field). Blocker: the SDK surface. Each Pod's latest init's terminal set is now stored and seeds its next session (20261209-2053-persist-slash-commands), so this holds only for a Pod's first session, which has nothing stored.
2026-11-13 20261112-2120-composer-slash-autocomplete `routeResult` in `src/main/lane/lane-router.ts` treats `terminal_reason: null` as unset, beyond the SDK's declared `terminal_reason?: TerminalReason`. Revisit if the SDK starts sending null for a real reason. Check: `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts`.
2026-12-21 20261221-1820-deferred-work-triage Kept deferred: the rest of a full config manager: MCP server management, a structured hooks builder, and agent and skill browsing. Helm already edits `model`, `permissions`, `env`, `crossSessionInbound` and a raw `hooks` value (`MANAGED_KEYS` in `src/main/helm/document.ts`). Design spec (`docs/superpowers/specs/2026-08-18-orcastrate-design.md`) Backlog item 2.
2026-12-21 20261221-1820-deferred-work-triage Kept deferred: adopting Claude Code sessions started from the terminal. The SDK's `listSessions({ dir })` (SDK 0.3.235) lists a project's sessions, so this needs a picker over that list and the existing `resume` path, not a hand-written scan of `~/.claude/projects/`. Design spec Backlog item 1.
2026-12-21 20261221-1820-deferred-work-triage Kept deferred: macOS and Linux validation. Blocker: it needs those machines. Design spec Backlog item 5.
2026-12-21 20261221-1820-deferred-work-triage Re-filed as its own Standard session: the per-Pod alternate model backend UI. Exists: the New Pod dialog's raw environment-override rows at creation, merged over `process.env` by `buildEnv` in `src/main/pod/options.ts`. Missing: editing a Pod's overrides after creation (`pods.update` already accepts `envOverrides`), a backend form (Anthropic, Bedrock, Vertex, custom base URL), a per-Pod model (the SDK's `Options.model` and `Query.setModel`), and keeping an auth token out of the plain-JSON `env_overrides` column. Overrides take effect at the Pod's next session start. Design spec Backlog item 3.
2026-12-21 20261221-1820-deferred-work-triage Known limitation, not scheduled: a Calf's first permission prompt can land on the Matriarch lane when `canUseTool` fires before that Calf's `task_started` or dispatch block is ingested (`docs/known-issues/canusetool-attribution-race.md`). Revisit if the `#attributePrompt` warning in `src/main/pod-manager/pod-manager.ts` names an `agentId` in a real log. Both fixes that document names change when and where a prompt appears.
