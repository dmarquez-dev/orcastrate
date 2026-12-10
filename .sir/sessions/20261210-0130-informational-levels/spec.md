# Informational levels

Show the CLI's `system`/`informational` banners at levels `notice`, `suggestion` and `warning` in the default transcript as level-styled text rows, through a marker the lane router stamps and the transcript filter exempts (backlog F1).

## Context

The SDK declares `SDKInformationalMessage` (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:4227-4248`): `type: 'system'`, `subtype: 'informational'`, `content: string`, `level: 'info' | 'notice' | 'suggestion' | 'warning'`, optional `tool_use_id` and `prevent_continuation`. It carries hook feedback (a UserPromptSubmit hook's block reason), non-error status lines and slash-command output, and says hosts render `content` as plaintext at the level. Today `routeSystem` (`src/main/lane/lane-router.ts:561-650`) has no `informational` case, so the message becomes an ordinary Matriarch `system` event (`:628-635`). That event is hidden in the default `conversation` filter mode because `system` is in `PLUMBING_EVENT_TYPES` (`src/renderer/src/transcript/transcript-filter.ts:54-61`), and in `everything` mode it shows as `System: informational` over a JSON dump (`TranscriptEventItem.tsx:203-207`). A hook's block reason is therefore invisible by default.

The filter never keys on CLI vocabulary (`transcript-filter.ts:209-223`). Each of its three payload exemptions reads a value this repository owns. The conversation-boundary divider is the precedent here: the router stamps a marker from `src/shared/conversation-boundary.ts` on both carriers, refuses a CLI line posing as it, and the filter and the row decide through one predicate, `conversationBoundaryOf` (`transcript-filter.ts:358-368`).

## Definition of done

1. A new value-only module `src/shared/informational-banner.ts` with no import statement declares the marker, the three visible levels and each level's label, each exactly once. `PERMITTED_SHARED_MODULES` in `src/main/lane/purity.test.ts` names it, with a docblock argument in the shape of the two entries already there.
2. The router turns a `system` message with subtype `informational`, `level` in {`notice`, `suggestion`, `warning`} and a non-empty string `content` into exactly ONE Matriarch `system` event. Its `payload.subtype` and `data.subtypeMarker` both equal the marker, and its `data` is a new object holding every CLI field (`subtype: 'informational'`, `content`, `level`, `tool_use_id` and `prevent_continuation` when sent, `uuid`, `session_id`), except that a `subtypeMarker` the CLI itself sent is replaced by the router's own, as on the boundary routes. The event's `raw` is the message unmutated. Routing it opens, closes, registers or materializes no lane and emits no `malformed`.
3. An `informational` message at level `info`, at any level outside the three (including a missing or non-string one), or with missing, empty or non-string `content` routes exactly as it does at base: one Matriarch `system` event with subtype `informational`, no `subtypeMarker` in `data`, and the marker nowhere in the payload. (`raw` is the message as received, as on every route.)
4. A CLI `system` line whose own `subtype` equals the marker is kept as exactly one Matriarch `malformed` event and never as a `system` event. A subtype that merely starts with the marker is an ordinary subtype.
5. A source-scan guard in the shape of `tests/unit/shared/conversation-boundary-single-definition.test.ts` fails when any file in `src`, `tests` or `probe` other than the shared module declares the marker or carries it as a quoted literal in code, outside a named exemption list. It also proves its matchers against synthetic samples and asserts that the walk finds files.
6. One shared predicate decides whether an event is an informational banner and, if so, its level and content. In `'conversation'` mode the filter shows exactly the `system` events that predicate accepts, as a fourth exemption written as one statement of its own in `isHiddenInConversation`. `system` stays wholly in `PLUMBING_EVENT_TYPES`, both `_AssertNever` guards are unchanged, and an unmarked `informational` event (any `info` banner) stays hidden.
7. The predicate accepts the marker on either carrier, by exact match only. It returns null unless the level is one of the three and the content a non-empty string. When the carriers disagree, `payload.subtype` answers: a subtype holding the banner marker is a banner whatever `data.subtypeMarker` says, and a subtype holding another Orcastrate marker (either conversation-boundary marker or the startup-reconciliation marker) is never a banner. The row asks the banner predicate before `conversationBoundaryOf`, so the two predicates never both claim one event.
8. `TranscriptEventItem` draws an event the predicate accepts as a labelled text row in place of the `System: …` JSON preview, in both filter modes. The content renders as React text: never parsed as HTML or Markdown, newlines kept. The labels are `Notice`, `Suggestion` and `Warning`. Notice text is muted (`--oc-fg-muted`), suggestion text is the primary text colour, and warning text uses the new `--oc-warning` token. No informational row carries `role="alert"`, and every other `system` event renders exactly as at base.
9. `--oc-warning` is added to `TOKENS` in `src/renderer/src/contracts/renderer-theme.ts` and defined once in `src/renderer/src/styles/tokens.css`. Its value is an amber whose WCAG 2.x contrast ratio against `--oc-bg-app` (`#14161a`, the transcript pane's background) is at least 4.5:1, measured and recorded in the token's comment. `tokens.test.ts` passes, and no existing token is renamed, revalued or removed.
10. Every docblock that counts or lists the filter's exemptions, or the router's refused subtypes, names the fourth. That covers `transcript-filter.ts` (the `TranscriptFilterMode` mode list, the `HIDDEN_IN_CONVERSATION` block, `isStartupReconciliationNotice`'s "the others are" and its "None of the / three reads", split across two lines, and the `isHiddenInConversation` block's "hidden is now" sentence, "THE THREE EXEMPTIONS", "a fourth has" and "the three above give"), the "either payload-scoped exemption" comment in `transcript-filter.test.ts`, and, in `lane-router.ts`, the file header's "TWO named exceptions", `routeSystem`'s REFUSED SUBTYPES block and `cliData`'s docblock. The census `grep -rnE "[Tt]hree exemptions|THREE EXEMPTIONS|NONE of the three|Those last three|a fourth has|the three above give|three reads|TWO named exceptions" src tests` prints 8 lines at base and none at the tip.
11. `npm --prefix <worktree> run typecheck` exits 0 and `npm --prefix <worktree> test` exits 0 at the session's last task commit.
12. Human check H1, run from the worktree's dev build. The user makes a scratch working folder whose `.claude/settings.json` has a UserPromptSubmit hook that blocks every prompt with a fixed reason, opens a Pod on that folder and sends a prompt. The expected appearance in the default `conversation` mode is a row labelled by level (`Notice`, `Suggestion` or `Warning`) whose text is the hook's reason, in the level's colour, and no JSON. If the SDK sends the reason at level `info`, nothing appears in the default mode. The `everything` mode then shows `System: informational` with `"level": "info"` in its JSON, and the check reports that level rather than failing. The dev build opens the real profile database. This session adds no migration, so the check writes ordinary events and nothing else.
13. After Gate 3's approval, the orchestrator's records commit removes backlog row F1 (`2026-11-13 20261112-2120-composer-slash-autocomplete F1: render …`) from `.sir/backlog.md`, along with whatever the gate carries. The approved report shows this row as `pending: applied by the records commit`, not `met`.

## Scope

The router's `informational` route, the shared marker module and its purity admission, the marker's single-definition guard, the filter's fourth exemption and the shared predicate, the transcript row for a marked event, the `--oc-warning` token, and the docblocks that count exemptions or refused subtypes.

### Not in scope

- Rendering `info` banners in any mode other than as today's plain `system` event.
- Acting on `prevent_continuation`, or showing it, is deferred. It is kept in `data`, and this session adds nothing that reads it.
- Routing or deduping by `tool_use_id`. It is kept in `data` and nothing more.
- Capturing an `informational` message into `tests/fixtures/protocol`. H1 is the live observation, and a capture is not attempted.
- Calf lanes. Every marked event is on the Matriarch lane.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| What is the marker, and where does it live? | `INFORMATIONAL_BANNER_SUBTYPE = 'informational_banner'` in `src/shared/informational-banner.ts`, beside the level set and labels | 4 | No file in `src`, `tests` or `probe` contains `informational` (`grep -rn informational` printed nothing); the naming follows `src/shared/conversation-boundary.ts` |
| Does a `notice` row carry a label, or is it muted text alone? | It carries `Notice`. Muted against primary is a colour-only difference, so the level must also be in words | 1 | `.sir/sessions/<id>/disciplines/frontend.md:32` "Color is never the only carrier of meaning"; every `EventBody` case renders through `Labelled` (`TranscriptEventItem.tsx:79-208`) |
| Is the warning colour on the label or the text? | The text. The label keeps `.eventLabel`'s styling, as every other row's label does | 4 | `.eventLabel` (`Transcript.module.css:178-184`); `.failed` colours the text of an error row (`:302-305`) |
| Do Pods load a project's `.claude/settings.json`, so that H1's hook runs? | Yes. Orcastrate never sets `settingSources`, and the SDK loads every source when it is omitted | 1 | `grep -rn settingSources src` printed nothing; `sdk.d.ts:2002-2011` "When omitted, all sources are loaded" |
| Does a marked event look different in `everything` mode? | No. The row is drawn by payload, not by mode, as the divider is | 1 | `TranscriptEventItem.tsx:197-207` decides on `conversationBoundaryOf` alone |
| Does the content keep its newlines? | Yes, through `.eventText`'s `white-space: pre-wrap` | 1 | `Transcript.module.css:186-192` |
| Does an `info` banner, or an unknown level, get the marker? | No. Both stay ordinary hidden `system` events | 1 | Gate 1 defaults, `discussion.md` Decisions |
| Is `tool_use_id` used for routing, or `prevent_continuation` acted on? | Neither. Both stay in `data` | 1 | Gate 1 defaults, `discussion.md` Decisions |
| Which amber is `--oc-warning`? | `#f0a63a`, which measures 8.8153:1 (WCAG 2.x) against `--oc-bg-app` `#14161a`. It is a new severity family, not `--oc-status-waiting` (`#e6a33c`) or `--oc-action-stop` (`#e0c341`) | 4 | The architect's contrast script reproduced the `tokens.css` figures 1.796, 3.903 and 1.052 before this one was trusted; `.pane` sets `background: var(--oc-bg-app)` (`Transcript.module.css:14`) |
| When the two carriers hold different Orcastrate markers, which one answers? | The subtype carrier, for the banner predicate and for the row. The case is unreachable, because only the router writes both carriers and it always writes them equal. In it, the store's `latestClearSeq` still reads a cleared marker on the data carrier as a clear, and that read is left alone | 4 | `conversationBoundaryOf`'s "the `subtype` carrier answers" (`transcript-filter.ts:353-356`); `sqlite-event-store.ts:435` |
| Can two tasks run at once? | No. The tasks form a chain, T1 to T5. `typecheck:web` compiles `lane-router.ts`, so a renderer task's typecheck would read T2's half-written or injected router | 1 | `src/renderer/src/__tests__/pod-stop.e2e.test.tsx:64` imports `src/main/pod-manager`; `pod-manager.ts:81` imports `../lane` |
| Where do the router tests go? | In `src/main/lane/lane-router.test.ts`. No new shipped file is added under `src/main/lane` | 1 | `purity.test.ts:93` pins the shipped files to `index.ts`, `lane-router.ts` and `messages.ts` |
| Which file may spell the marker as a literal? | Only `src/renderer/src/transcript/transcript-filter.test.ts`, where its value pin and near misses live. That file is the guard's one exemption | 1 | `tests/unit/shared/conversation-boundary-single-definition.test.ts:67-76` |

## Contracts

- `contracts/informational-banner.ts`: the shared module's five exports, its no-import rule and the guard's exemption list (T1 writes it; T2, T3 and T4 import it).
- `contracts/lane-router-informational.ts`: the router's output for input classes A (displayable), B (not displayable), C (poses as the marker) and D (near miss) (T2).
- `contracts/transcript-banner.ts`: `informationalBannerOf`, its decision order, the fourth exemption, the row's precedence and the test fixture `makeInformationalBannerEvent` (T3 writes it; T4 consumes it).
- No contract for `--oc-warning`. Gate 2's D1 dropped it because T4 both defines and consumes the token. Its value and contrast are in the Assumptions above and in T4 C1.

## Open questions

None.
