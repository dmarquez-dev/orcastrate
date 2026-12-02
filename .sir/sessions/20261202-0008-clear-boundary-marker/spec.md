# Clear boundary marker

Show a visible, Orcastrate-owned divider in the default transcript where `/clear` and `/compact` reset the conversation (backlog F2).

## Context

At base `d77d027` the lane router stores the SDK's top-level `conversation_reset` as a Matriarch `system` event with subtype `conversation_reset` (`src/main/lane/lane-router.ts:285-296`). The default `'conversation'` filter hides every `system` event (`src/renderer/src/transcript/transcript-filter.ts:324-328`), so `/clear` leaves no visible trace. `/compact`'s `system`/`compact_boundary` has no route of its own: `routeSystem`'s generic branch stores it (`lane-router.ts:540-549`), and it is hidden the same way. Both subtypes are CLI vocabulary, so a CLI line can produce an identical event. The filter may exempt an event only on a field this repository owns (`transcript-filter.ts:202-211`, `:317-322`).

The precedent is the startup-reconciliation notice. Its marker has one definition, in `src/shared/startup-reconciliation-notice.ts:47`. It is stamped on both `payload.subtype` and `data.subtypeMarker`. `cliData` strips a CLI-sent `subtypeMarker` (`lane-router.ts:918-925`), `routeSystem` refuses a CLI subtype equal to the marker (`:502`), and `isStartupReconciliationNotice` exempts it (`transcript-filter.ts:265-274`). Gate 1's E1 chose to follow it.

## Definition of done

1. `src/shared/conversation-boundary.ts` is the single definition of both markers (`conversation_cleared`, `conversation_compacted`) and both copy strings, and it imports nothing.
2. `/clear` (`conversation_reset`) is stored as one Matriarch `system` event carrying the cleared marker on both `payload.subtype` and `data.subtypeMarker`.
3. `/compact` (`system`/`compact_boundary`) is stored the same way with the compacted marker, and `data.compact_metadata` is kept.
4. A CLI `system` line whose subtype is either marker is stored as one `malformed` event, not as a `system` event.
5. A CLI-sent `subtypeMarker` cannot make an event pose as a boundary. On the two boundary routes, the router's own marker replaces it. On every other route, it is stripped.
6. The router stays pure, and `PERMITTED_SHARED_MODULES` names the new module literally.
7. `'conversation'` mode shows marker-bearing events, through a third exemption written as its own statement in `isHiddenInConversation`.
8. Unmarked `system` events with subtype `conversation_reset` or `compact_boundary` stay hidden in `'conversation'` mode.
9. A boundary row reads exactly "Conversation cleared" (`/clear`) or "Conversation compacted" (`/compact`), is a `role="separator"` row, and does not carry the generic `System: <subtype>` label or JSON.
10. Rows before a boundary stay above it, nothing is truncated, and the boundary is not counted in the toggle's hidden count.
11. Every existing test whose claim the change falsifies is rewritten. Those are `lane-router.test.ts:641-667` and `:842-855`, and `transcript-filter.test.ts:178-195`.
12. A single-definition guard pins both markers to `src/shared/conversation-boundary.ts` repo-wide.
13. No new `EventType` and no migration. `src/shared/contracts` and `src/main/store` are untouched.
14. `npm run typecheck` and the full `npm test` pass in the worktree.
15. No file under `src`, `tests` or `probe` cites a `.sir/sessions` path or this session's id.
16. H1 (human check): in a dev-build Pod, `/clear` and `/compact` each show one divider in the default transcript, reading "Conversation cleared" and "Conversation compacted", with the earlier conversation still above it.
17. Backlog row F2 (`.sir/backlog.md:33` at base, the row from 20261112-2120-composer-slash-autocomplete and 20261119-2021-permission-modes-from-sdk) is removed by the Gate 3 backlog edit.

## Scope

The shared module, the router's two boundary routes and its refusal, the renderer filter's exemption, the divider row, the single-definition guard, and the tests that pin each of them.

### Not in scope

- A new `EventType` and any migration (Gate 1, E1).
- Backfilling events stored before this change. Their subtype is `conversation_reset` or `compact_boundary` with no marker, so they stay hidden.
- Telling `/clear` apart from the other flows that emit `conversation_reset`. The SDK message has no field that distinguishes them.
- Mounting a fresh transcript per `new_conversation_id`.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| One marker or two? | Two, `conversation_cleared` and `conversation_compacted`, so the renderer picks the copy from a field Orcastrate owns. | repo | `transcript-filter.ts:202-211`, `:317-322` forbid keying on a CLI subtype |
| Do the names collide with anything? | No. | repo | `grep -rlE "conversation_(cleared\|compacted)"` over src/tests/probe gives 0 files (control `startup_(reconciliation)` gives 4); `sdk.d.ts` gives 0 (control adding `compact_boundary` gives 1) |
| Which carriers are stamped? | Both, `payload.subtype` and `data.subtypeMarker`, with `data` built as a new object. | repo | Precedent `pod-manager.ts:358`, `:407`. `cliData` returns its input unchanged when it has no marker key (`lane-router.ts:918-921`), and that input is stored as `raw` (`:877`) |
| Are old `/clear` rows backfilled? | No. They carry no marker, so they stay hidden. | judgment | Follows from Gate 1's "no migration" and the filter rule |
| What does a `conversation_reset` from plan-mode exit or a fresh-session flow show? | "Conversation cleared", the same as `/clear`. | repo | `sdk.d.ts:4124`: "Emitted by /clear, plan-mode exit, and fresh-session flows". The message carries no field that distinguishes them. Decided at Gate 2 (D1): "Conversation cleared" for every `conversation_reset` |
| Does auto-compaction show a divider? | Yes, "Conversation compacted". | repo | `compact_metadata.trigger: 'manual' \| 'auto'`, `sdk.d.ts:3146` |
| Which lane does `compact_boundary` go on? | The Matriarch lane, as it already does. | repo | `lane-router.ts:540-549`; the SDK type has no `parent_tool_use_id` (`sdk.d.ts:3142-3175`) |
| What markup is the divider? | A row with a `role="separator"` element and visible text outside it, styled only with tokens. | discipline | Frontend discipline, accessibility floor |
| Where does the guard live? | In a new `tests/unit/shared/conversation-boundary-single-definition.test.ts`, modelled on the precedent. | judgment | `tests/unit/pod-manager/marker-single-definition.test.ts` |
| Where do the copy constants live? | In the shared module, even though only the renderer reads them. | brief | `discussion.md`, Decisions |
| Can tasks build concurrently? | The chain T1 → T2 → T3 is serial anyway, because T2 imports T1's module and T3 exempts T2's file. | repo | `package.json:16-19` |
| Where can new renderer tests go? | In `src/renderer/src/transcript/`, not `__tests__/`, which admits only contract `@shared` imports. | repo | `src/renderer/src/__tests__/hygiene.test.ts:612-629` |

## Contracts

- [`contracts/conversation-boundary.ts`](contracts/conversation-boundary.ts): the markers, the copy, the stored payload shape, and the refusal.

## Open questions

None.
