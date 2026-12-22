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
2026-12-21 20261221-1820-deferred-work-triage Known limitation, not scheduled: a Calf's first permission prompt can land on the Matriarch lane when `canUseTool` fires before that Calf's `task_started` or dispatch block is ingested (`docs/known-issues/canusetool-attribution-race.md`). Revisit if the `#attributePrompt` warning in `src/main/pod-manager/pod-manager.ts` names an `agentId` in a real log. Both fixes that document names change when and where a prompt appears.
2026-12-21 20261221-1908-pod-model-backend Automated downloadable builds: add a GitHub Actions workflow that runs on each push to `main` (a merged PR). It runs the typecheck, the test suite, and `electron-builder` for Windows, using the NSIS target already in `electron-builder.yml`, and publishes the installer as a download (a workflow artifact or a GitHub Release). At `0e27518` there is no `.github/` directory, and `build:unpack` runs only `electron-builder --dir`. This needs its own session to decide: artifact or Release, versioning, code signing (an unsigned NSIS installer triggers SmartScreen), and whether `better-sqlite3`'s unpacked native module builds on a hosted Windows runner.
2026-12-21 20261221-1908-pod-model-backend Kept deferred: the rest of the per-Pod model backend. What shipped: the backend form, the per-Pod model and encrypted secrets, described in section 4.2 of the design spec (`docs/superpowers/specs/2026-08-18-orcastrate-design.md`). What remains: a live model change (no `Query.setModel` call), Microsoft Foundry and the CLI's other providers, unsetting a backend switch inherited from `process.env`, Bedrock access-key pairs and a Vertex service-account key file in the form, a model picker fed from the CLI's model list, and editing a Pod's title or permission mode in the settings dialog. Design spec Backlog item 3, which lists the same items.
2026-12-21 20261221-2358-real-session-load Window or virtualize the transcript pane's event list, which today renders every loaded event of its lane and, for the session with the largest lane, puts 1986 rows and up to 12938 elements in the two panes once every page is loaded (docs/real-session-load/findings.md, Renderer load). Check: `grep -rnE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso' src/renderer/src/transcript | wc -l` prints `0` at `8e2155c` (control: `echo react-window | grep -cE '[Vv]irtual|[Ww]indowing|react-window|react-virtuoso'` prints `1`).
2026-12-21 20261221-2358-real-session-load Memoize the per-row payload work in `TranscriptEventItem` (`toolResultCharCount`'s `JSON.stringify` of non-string `tool_result` content, `bashExitCode`, and `preview` of inline payloads), which reruns on every row render (docs/real-session-load/findings.md, What breaks item 5). Check: `grep -c useMemo src/renderer/src/transcript/TranscriptEventItem.tsx` prints `0` at `8e2155c` (control: `grep -c useMemo src/renderer/src/transcript/TranscriptPane.tsx` prints `5`).
2026-12-21 20261221-2358-real-session-load Give the SDK's `tool_use_summary` message a route in `LaneRouter.route` (`src/main/lane/lane-router.ts`), where it now falls to `default` and is stored as a Matriarch `malformed` event that the default transcript filter shows, although no option declared in the installed SDK's `sdk.d.ts` gates it (docs/real-session-load/findings.md, What breaks item 6). Check: `grep -c "case 'tool_use_summary'" src/main/lane/lane-router.ts` prints `0` at `8e2155c` (control: `grep -c "case 'tool_progress'" src/main/lane/lane-router.ts` prints `1`).
2026-12-21 20261221-2358-real-session-load Before any Pod sets the SDK's `includePartialMessages` option, give `stream_event` a route in `LaneRouter.route`, which today has no case for it and would store every partial-message event as `malformed` (docs/real-session-load/findings.md, What breaks item 7). Check: `grep -rnE "includePartialMessages|case 'stream_event'" src | wc -l` prints `0` at `8e2155c` (control: `grep -rnE "forwardSubagentText|case 'rate_limit_event'" src | wc -l` prints `5`).
2026-12-21 20261221-2358-real-session-load Before any Pod sets the SDK's `promptSuggestions` option, give `prompt_suggestion` a route in `LaneRouter.route`, which today has no case for it and would store each suggestion as `malformed` (docs/real-session-load/findings.md, What breaks item 8). Check: `grep -rnE "promptSuggestions|case 'prompt_suggestion'" src | wc -l` prints `0` at `8e2155c` (control: `grep -rnE "forwardSubagentText|case 'rate_limit_event'" src | wc -l` prints `5`).
2026-12-22 20261222-1800-newest-events-first Anchor the transcript pane's prepend scroll adjustment on the event that was first before the render, by its offset, instead of the whole `scrollHeight` change since the last layout (`if (isPrepend)` in `src/renderer/src/transcript/TranscriptPane.tsx`). Two cases make the reader drift today: a commit that also grows content below that event (an append, the working indicator or a permission card appearing) or a reflow with no commit; and a filter toggle that reveals lower-seq rows, which `isPrepend` counts as a prepend, where it also reveals rows interleaved below the event. First establish whether the store can land a backfill page and a live push or a `working` flip in one commit, and re-observe the H1 recipe of this session in the dev app, since jsdom has no layout. Check: `grep -n 'el.scrollTop += el.scrollHeight - previous.scrollHeight' src/renderer/src/transcript/TranscriptPane.tsx` prints `202:    if (isPrepend) el.scrollTop += el.scrollHeight - previous.scrollHeight;` at `a7bfbbc`.
