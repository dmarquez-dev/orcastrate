# Permission mode from the CLI

Keep a Pod's stored and displayed permission mode in step with the mode the CLI says it is running under. This closes backlog row F5 (`.sir/backlog.md:32`, from 20261112-2120-composer-slash-autocomplete).

## Context

PR mode · gh ready. Preflight at `63c504a` found no `CLAUDE.md` or auto-memory line that overrides the PR closeout.

- F5's blocker was "no command is known to change it". The bundled CLI answers that now. In `node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/claude.exe`, `t.sessionState.onPermissionModeChanged` enqueues `{type:"system",subtype:"status",status:null,permissionMode:<mode>,uuid,session_id}`. Found with `grep -a -o -E '.{0,160}subtype:"status".{0,200}'` over that file. The SDK declares the field as `SDKStatusMessage.permissionMode?: PermissionMode` (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:4734`). The init message carries `permissionMode: PermissionMode` at `sdk.d.ts:4765`.
- That grep shows when the CLI sends the message, but not which user action inside a running session sets a new mode. The spec phase must find that action in claude.exe before writing the human check. Do not assume ExitPlanMode is the trigger.
- Orcastrate ignores both today:
  - `routeSystem` stores a `system/status` as a generic Matriarch `system` event and then reaches the subtype switch's `default` (`src/main/lane/lane-router.ts:712-733`).
  - The Pod row's `permissionMode` is written only by `PodManager.setPermissionMode` (`src/main/pod-manager/pod-manager.ts:1142`) and by the update path (`:452`).
  - `system/init` is read only by `#observeAutoMode` (`pod-manager.ts:822`), and only for `model`.
- `ALLOWED_PERMISSION_MODES` (`src/main/pod/options.ts:34`) lists all six SDK modes. Its docblock says `manual` is accepted by CLI 2.1.235 but is not in the SDK union (`options.ts:31`).
- The renderer uses a Pod's mode only for the tab's bypass warning (`src/renderer/src/pods/PodTab.tsx:86`). There is no push of Pod row changes from main today. The precedent for a Pod-scoped push of CLI-derived state is `PodCommandsPush` (`src/shared/contracts/ipc.ts:373`).

## Decisions

- Track: Standard, confirmed at Gate 1. Branch `fix/permission-mode-from-cli`.
- E1 (ambiguous), asked inside Gate 1: when the CLI reports a mode that differs from the Pod's stored one, which side wins? The user answered **the CLI wins**. Write the CLI's mode to the Pod row and push it to the renderer, so a reopen resumes in the mode the agent was actually running under. The two other options were declined:
  - Orcastrate wins: re-apply the stored mode, which undoes any change made inside the CLI.
  - Show only: display the CLI's mode without writing the row.
- Read the mode from both `system/init` and `system/status` in the pod manager.
- Defaults the user let stand at Gate 1:
  - The renderer learns of a change through a new Pod-scoped push, as `PodCommandsPush` does for commands.
  - A reported mode outside `ALLOWED_PERMISSION_MODES`, such as `manual`, changes nothing and is not an error.
  - The `system/status` transcript event keeps being stored as it is today. Only the Pod-row write and the push are new.
  - Spec and implementation dispatches run on opus, and git dispatches on haiku.
- Tests must cover:
  - a mode from `system/init` and a mode from `system/status`;
  - a mode outside the allowed list;
  - a change that arrives after the Pod is closed or deleted. Per `.sir/lessons.md` lines 36-37, `patchRuntime` refuses writes for deleted Pods. Any new main-side write must also respect a disposed session, as `#persist` does.
- Human checks: one predicted. A mode change made inside the CLI shows on the Pod and survives a reopen. The spec phase confirms the in-app route that triggers it.
- On closeout, remove F5 (`.sir/backlog.md:32`). Rows 28-31, 33, 34 and 35 stay open. Row 35 holds because the bundled CLI's result schema still declares `terminal_reason` `.optional()`, not nullable.
