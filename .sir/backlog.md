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
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: direct Calf steering (`src/main/pod/pod-runner.ts:486` still returns `{ supported: false }`); the steering tools exist, and the open question is how a user-authored message sent by the host reaches an agent without becoming that agent's permission consent (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:452-460`).
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: the full config manager (MCP servers, hooks builder, agent/skill browsing), MVP-deferred at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:446`.
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: adopting terminal-started Claude Code sessions by scanning `~/.claude/projects/`, MVP-deferred at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:445`.
2026-11-05 20261105-0107-design-decisions-sweep Kept deferred: macOS and Linux validation, MVP-deferred at `docs/superpowers/specs/2026-08-18-orcastrate-design.md:451`.
2026-11-13 20261112-2120-composer-slash-autocomplete F6: terminal-only commands are offered before a Pod's first turn, because the SDK carries `terminal_slash_commands` only on `system`/`init` (`SDKControlInitializeResponse` has no terminal field). Blocker: the SDK surface. Each Pod's latest init's terminal set is now stored and seeds its next session (20261209-2053-persist-slash-commands), so this holds only for a Pod's first session, which has nothing stored.
2026-11-13 20261112-2120-composer-slash-autocomplete Deferred, not execution gaps, from the slash-command autocomplete spec: commands for Calf lanes.
2026-11-13 20261112-2120-composer-slash-autocomplete `routeResult` in `src/main/lane/lane-router.ts` treats `terminal_reason: null` as unset, beyond the SDK's declared `terminal_reason?: TerminalReason`. Revisit if the SDK starts sending null for a real reason. Check: `git grep -n "loopBypassed =" -- src/main/lane/lane-router.ts`.
2026-12-16 20261216-0027-pod-tab-permission-mode Colour-code the Pod tab's mode chips (asked at H1, Gate 3): research common practice for colouring each mode by its meaning (`acceptEdits`, `plan`, `dontAsk`, `auto`), then give each its own colour token in the `.modeBadge` rule of `src/renderer/src/pods/PodBar.module.css`, through a per-mode class or data attribute set in `PodTab.tsx`, keeping the word as the primary carrier and the bypass chip the only red one. Today every chip is neutral `--oc-fg-primary`. Check: `PodBar.styles.test.ts` asserts one colour per mode, and none of them is `--oc-danger`.
2026-12-16 20261216-1833-design-doc-permission-modes Reword the comments that call the renderer's auto-mode value "main's cached auto-mode flag": the `autoModeSupported` docblock at `src/renderer/src/pods/NewPodDialog.tsx:43` and the docblock above `onAutoModeSupport` at `src/renderer/src/state/store.ts:613`. The value is the renderer's copy, set only by the `autoModeSupport` push, which main sends only when its cached value changes, so it is `null` after a renderer reload while main's cache may be `false` (`src/shared/contracts/ipc.ts:400-402`), as the design spec's `permissionMode` bullet now says. Re-read the same phrase at `src/renderer/src/__tests__/failure-paths.e2e.test.tsx:570`, `src/renderer/src/state/auto-mode-support.test.tsx:4` and `src/renderer/src/test-utils/stub-api.ts:493`, which describe what the push carries, and change only a comment that says the renderer value is main's cache. Check: `git grep -n -i "main's cached auto-mode flag" -- src/renderer/src/pods/NewPodDialog.tsx src/renderer/src/state/store.ts` prints nothing.
