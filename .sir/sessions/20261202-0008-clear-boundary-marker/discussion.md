# Clear boundary marker

Clear backlog row F2 (`.sir/backlog.md:33`, from 20261112-2120-composer-slash-autocomplete and 20261119-2021-permission-modes-from-sdk). Show a visible boundary in the default transcript where `/clear` and `/compact` reset the conversation. Use a marker Orcastrate owns, so that no CLI message can fake it.

## Context

PR mode · gh ready. No CLAUDE.md or auto-memory line overrides the closeout (preflight at d77d027).

- `conversation_reset` is routed today as a hidden Matriarch `system` event with subtype `conversation_reset`, at `src/main/lane/lane-router.ts:285-294` at d77d027. Its subtype is CLI vocabulary. `routeSystem` (`lane-router.ts:499`) refuses only the startup-reconciliation marker (`:502`), so a CLI `system` line with subtype `conversation_reset` is currently stored identically to the router's own event.
- The precedent is the startup-reconciliation notice. It has one shared definition, `src/shared/startup-reconciliation-notice.ts:47`. It is stamped on both carriers, `payload.subtype` and `data.subtypeMarker` (`src/main/pod-manager/pod-manager.ts:358`, `:407`). `cliData` strips `subtypeMarker` from CLI data (`lane-router.ts:918-925`). A CLI `system` bearing the marker becomes `malformed` (`lane-router.ts:502-512`). The filter exempts it (`isStartupReconciliationNotice`, `src/renderer/src/transcript/transcript-filter.ts:265-274`). The filter's rule (`transcript-filter.ts:202-211`, `:317-322`) permits an exemption only when the field it reads belongs to this repository. A third exemption goes in `isHiddenInConversation` (`:324-328`) as its own statement.
- `src/main/lane` may import from `src/shared` only the modules listed in `PERMITTED_SHARED_MODULES` (`src/main/lane/purity.test.ts:49`). Lesson 50 (`.sir/lessons.md:50`): grep `tests/` for any guard that scans for a shared literal before placing it. `tests/unit/pod-manager/marker-single-definition.test.ts` is the reconciliation marker's own such guard.
- The SDK declares `/compact`'s boundary as a `system` message with subtype `compact_boundary` (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:3144`), and `SDKConversationResetMessage` at `sdk.d.ts:4126`.
- `system` events render in `src/renderer/src/transcript/TranscriptEventItem.tsx:166`.
- The reset is already durable: the event is stored and only the render filter hides it (`transcript-filter.ts:4-7`). F2's open question, "whether the durable record shows a boundary", is therefore settled: the record keeps it, and this session changes only the default view.

## Decisions

- Track: Standard (Gate 1).
- E1 (`ambiguous`), asked at Gate 1: how the boundary is made Orcastrate-owned. Answer: "Defer to best/common practice". That resolves to the recommended option, the repository's own precedent. A router-stamped marker gets a single definition in a new `src/shared/` module, following `startup-reconciliation-notice.ts`. The router stamps it on the events it produces for `conversation_reset` and for `system`/`compact_boundary`. A CLI `system` line that carries the marker is refused as `malformed`. The filter shows marker-bearing events in `'conversation'` mode through a third, independent exemption. Not chosen: a 13th `EventType`, which needs a migration and a filter repartition, and closing F2 as won't-do.
- `/compact` is in scope. The `compact_boundary` event gets the same marker, and its divider has different wording.
- Divider copy (default, not corrected at Gate 1): "Conversation cleared" for `/clear` and "Conversation compacted" for `/compact`. Earlier rows stay above the divider, and the view is not truncated.
- No new `EventType` and no migration. `purity.test.ts`'s `PERMITTED_SHARED_MODULES` gains the new module.
- Dispatch models: implementers and reviewer on opus, sir-git on haiku.
- Human check: one. Run `/clear` and `/compact` in a dev-build Pod and see one divider for each in the default transcript. There is no migration, so a launch on the real profile changes no schema.
- On approval, backlog row F2 (`.sir/backlog.md:33`) is removed. Row 39 named `/clear` working as its prerequisite; it stays open.
