# Permission mode from the CLI

A Pod's stored and displayed permission mode follows the mode the Claude Code CLI reports for its session.

## Context

Backlog row F5 asked to reconcile a Pod's displayed `permissionMode` with the CLI's. Its blocker was that no command was known to change the mode. The bundled CLI answers that. Every change of the session's mode reaches `onPermissionModeChanged`, which sends `{type:"system", subtype:"status", status:null, permissionMode:<external name>}`. That covers Orcastrate's own `set_permission_mode` control request, the `EnterPlanMode` tool, which sets `plan`, and `ExitPlanMode`, which restores the mode in force before plan mode. Every session also opens with a `system`/`init` carrying `permissionMode` (`sdk.d.ts:4734`, `:4765`).

Orcastrate ignores both today:

- `routeSystem` stores a status as a generic Matriarch `system` event (`lane-router.ts:712-720`).
- The Pod row's mode is written only by `setPermissionMode` (`pod-manager.ts:1142`) and by `updatePod` (`:452`).
- The renderer reads the mode only for the tab's bypass badge (`PodTab.tsx:86`).
- No push carries Pod row changes.

At Gate 1 the user decided that the CLI wins (E1). A mode the CLI reports is written to the Pod row and pushed to the renderer, so the tab follows it and a reopen resumes in the mode the agent was really running under.

## Definition of done

1. A `system`/`init` carrying an allowed mode that differs from the Pod row's writes that mode to the row. It also sends exactly one `push:podPermissionMode {podId, permissionMode}`.
2. A `system`/`status` carrying an allowed mode that differs from the Pod row's writes that mode to the row. It also sends exactly one `push:podPermissionMode`.
3. A `system`/`status` with no `permissionMode` writes nothing and pushes nothing. A compacting status is one example.
4. A reported `manual` writes nothing, pushes nothing and logs nothing.
5. A reported non-string mode writes nothing, pushes nothing and logs nothing.
6. A reported mode equal to the row's writes nothing and pushes nothing.
7. The report that follows `setPermissionMode` adds no write and no push of its own.
8. The report that follows `updatePod`'s live-apply of a mode writes nothing and pushes nothing.
9. The CLI-reported row write keeps the row's `lastActiveAt`.
10. A report that arrives after `closePod` writes nothing and pushes nothing.
11. A report that arrives during or after `deletePod` writes nothing and pushes nothing.
12. A reopen after a CLI-reported change starts the runner with the reported mode.
13. The channel exists end to end: in `EVENT_CHANNELS`, as the preload `on` member, and as the stub's `on` and `emit` members. The channel-count pins read 9.
14. In the renderer, a push writes the mode onto the named Pod's row only. It makes no IPC call and no runtime-record write.
15. The renderer ignores a push for a Pod its list does not hold.
16. The renderer ignores a push for a Pod `deletePod` removed. That includes a push arriving after a stale `pods.list` answer re-listed the Pod.
17. The renderer ignores a push carrying the mode the row already holds.
18. The workspace store subscribes to the channel once on start and unsubscribes it once on stop.
19. A push changing a Pod to `bypassPermissions` shows that Pod's tab bypass badge.
20. A push changing a Pod away from `bypassPermissions` hides the badge, with the tab still on screen.
21. `renderer-state.ts` documents the push's rules in place.
22. The lane router is untouched, and a `system`/`status` is still stored as a Matriarch `system` event.
23. No line the session adds cites the session or a `.sir/` path.
24. `npm --prefix <worktree> test` and `npm --prefix <worktree> run typecheck` both exit 0 at the session's tip.
25. Backlog row F5 is removed from `.sir/backlog.md` in the session's records commit, after Gate 3's approval.
26. Human check H1 is answered at Gate 3. The prediction:
    1. Create a throwaway Pod in **Bypass permissions** mode. Its tab shows the bypass badge.
    2. Ask the agent to call the `EnterPlanMode` tool. When it does, the badge disappears without a reload.
    3. Close the Pod and open it again. The badge stays absent, because the row now says `plan`.
    4. Ask the agent to finish its plan and call `ExitPlanMode`, and allow the card if one appears. The badge reappears, because the CLI restores the pre-plan mode, `bypassPermissions`.

    The dev build opens the real profile database, so the Pod's row is the user's own (lessons.md:46). No migration runs.

    If the agent will not call `EnterPlanMode`, the check is *not observable*, not failed. The route rests on the `claude.exe` reading in Assumptions, not on a run.

## Scope

- **T1** (main, the shared IPC contract, the preload bridge, the renderer test stub):
  - a fifth `onMessage` guard reads `permissionMode` from `system`/`init` and `system`/`status`;
  - it writes the row, keeping `lastActiveAt`, and pushes on the new `push:podPermissionMode`;
  - the new channel goes through `EVENT_CHANNELS`, `Pushes`, preload `on`, and the stub's `on` and `emit`;
  - the channel-count pins are updated.
- **T2** (renderer store): it subscribes to the push and writes the mode onto the Pod row, guarding unknown, deleted and unchanged Pods. Its tests cover the store and the tab's bypass badge.

### Not in scope

- `refreshPods` writes a `pods.list` answer unfiltered (`store.ts:642-647`). A list requested before a delete and answered after it therefore re-lists the deleted Pod's tab. This is a latent defect that T2's tests work around and do not fix. It is deferred, to be carried to the backlog at Gate 3.
- Some test titles and comments already state a stale channel count at base, and they stay stale:
  - `store.test.ts:558`, "all five channels";
  - `panel-store.test.ts:682`, "the other five";
  - `render.test.tsx:31`;
  - `tests/unit/pod-manager/helpers.ts:308`, "a sixth method".

  This is deferred, to be carried to the backlog at Gate 3.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| What changes the CLI's mode inside a running session? | Any change of the session's mode sends a `system`/`status` carrying `permissionMode`. This covers Orcastrate's `set_permission_mode`, `EnterPlanMode` (sets `plan`, enabled whenever `ExitPlanMode` is), and `ExitPlanMode` (restores `prePlanMode ?? "default"`). | 1 | `grep -a -o` over `node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe` for `onPermissionModeChanged`, `notifyPermissionModeChanged(`, `name:ype` and `falling back to default on plan exit` |
| Which values can the CLI report? | The `external` names of its mode table: `default`, `plan`, `acceptEdits`, `bypassPermissions`, `dontAsk` and `auto`. These are exactly `ALLOWED_PERMISSION_MODES`. `manual` is not an external name, but the filter drops it anyway. | 1 | `claude.exe` `lEu={…}`; `src/main/pod/options.ts:34` |
| Does a CLI-reported write keep `lastActiveAt`? | Yes. The report is bookkeeping, not use of the Pod, so the write passes the row's value. | 1 | `sqlite-event-store.ts:226-229` restamps unless supplied; precedent at `pod-manager.ts:363-369`; lessons.md:25 |
| How is "allowed" decided? | By `isAllowedPermissionMode`, already exported. No second list of modes is written. | 1 | `options.ts:56`; `src/main/pod/index.ts:19`; `events.ts:132-145` |
| Is an ignored mode logged? | No, not even as a warning. A report can ride every status message. | 1 | discussion.md (Gate 1 default); backend discipline, Logging |
| How is the delete race tested? | By delivering the report while `deletePod` is called and not yet awaited. `#dispose` marks the session disposed before its first `await`, so the row still exists. | 1 | `pod-manager.ts:471-474`, `:1050-1057` |
| What if two mode changes cross? | The pushes carry each report in order, and the row converges on the CLI's last report, which E1 accepts. | 4 | contracts/pod-permission-mode.ts section 2 |
| How does a test reach the deleted-Pod guard? | Through a `pods.list` answer held across a delete, which re-lists the Pod. A presence check alone would hide whether the `deletedPods` check exists. | 1 | `store.ts:642-647`; lessons.md:37 |
| Why two tasks? | They follow the layering of commit `958dbbb`, the last whole new push, and split at `OrcastrateApi`. `PodTab.tsx` needs no change. | 1 | `git show --stat 958dbbb`; `PodTab.tsx:86` |
| Which existing tests see the new write and push? | Fixture tests whose init reports `bypassPermissions` to a Pod opened in `default`, all under T1's `tests/unit/ipc/**`. Fixtures 01-05, 07 and 08 report it, and 06 reports `default`. The main-reaching e2e tests run an inert runner and a forwarder that drops unknown channels. | 1 | `tests/unit/ipc/helpers.ts:289`; `tests/fixtures/protocol/*.ndjson`; `pod-stop.e2e.test.tsx:213-228`; `relaunch.e2e.test.tsx:221-236` |
| Which test is red between T1 and T2? | Only `workspace-provider.test.tsx:212`, whose channel list comes from `EVENT_CHANNELS`. `panel-store.test.ts:687` expects 0 listeners on every non-Helm key, so it passes. | 1 | `workspace-provider.test.tsx:192`; `panel-store.test.ts:682-692` |
| Can the worktree run the toolchain? | Yes. It holds no `node_modules`, and resolution walks up to the main checkout's. | 1 | state.json verification: 203 files, 3392 tests; typecheck exit 0 |

## Contracts

- [contracts/pod-permission-mode.ts](contracts/pod-permission-mode.ts): the channel, the `PodPermissionModePush` payload and main's send rules, the `on.podPermissionMode` subscription and the stub's `emit.podPermissionMode`.

## Open questions

None.
