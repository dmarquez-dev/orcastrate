# compact-cli-user-messages

Stop the CLI's own post-`/compact` messages — the continuation summary and the `<local-command-stdout>Compacted </local-command-stdout>` echo — from being stored as `user_message` and rendered as "You" turns, routing them by the flags a live capture shows they carry.

## Context

- `routeBlock` emits every `user` text block as `user_message` (`src/main/lane/lane-router.ts:368-371` at `ab5a372`), whatever the message's flags say. Backlog rows 39 (the defect, H1 of `20261202-0008-clear-boundary-marker`) and 33 (F3: capture a real slash-command turn) are the source.
- **Measured at spec.** A live capture through the probe's harness options, against the CLI the SDK bundles (2.1.235; the app never sets `pathToClaudeCodeExecutable`, `src/main/pod/options.ts:263-265`), five turns in one session: three trivial prompts, `/compact`, one trivial prompt. Line 15 is the continuation summary: `type: user`, `parent_tool_use_id: null`, `isSynthetic: true`, `isReplay: false`, string content. Line 16 is the echo: `isReplay: true`, no `isSynthetic` key. No real prompt is echoed anywhere in the capture. A first attempt with one prior turn got "Not enough messages to compact." and no summary; it is not kept.
- Across corpus 01–06: 24 `user` messages, 7 carrying text (all Calf opening prompts, non-null `parent_tool_use_id`), none with either flag.
- The capture (`07-compact.ndjson`, sha256 `1b09ec6b…ddc5c`, 20 lines, LF only) and its script (`probe/capture-compact.mjs`, sha256 `a967c160…dae1e`) sit untracked in the worktree for T1 to adopt byte-identical.
- With 07 present, the suite fails 8 tests in 3 files, all corpus censuses: `Test Files  3 failed | 188 passed (191)`.
- The default transcript filter hides every `system` event (`HIDDEN_IN_CONVERSATION`, `src/renderer/src/transcript/transcript-filter.ts:224`) and the "everything" view shows it.

## Definition of done

- [ ] D1 `tests/fixtures/protocol/07-compact.ndjson` is committed with its bytes unchanged (sha256 `1b09ec6b262327d717197d28b320319176c395f772260dada45defd2fe6ddc5c`) and carries no unredacted user path.
- [ ] D2 `src/shared/contracts/fixture-corpus.md` §1 names `07-compact.ndjson` and `capture-compact.mjs`; the amendment removes no line and names this session.
- [ ] D3 `tests/fixtures/protocol/README.md` gains a Files row and a provenance section for 07, removing no line.
- [ ] D4 `findings.json` gains exactly one `fixtures[]` entry for 07 (`lines` 20, `turns` 5, `calvesOpened` 0, `maxDepth` 0, notes stating the flag facts), everything else unchanged.
- [ ] D5 `probe/capture-compact.mjs` is committed byte-identical and documented in `probe/README.md`, whose "six-file" claim no longer stands.
- [ ] D6 The corpus census tests pass with seven captures and are not weakened for 01–06 (complete-turn predicate faithful to §2, depth 0 for a Calf-less capture, the 07 hash pinned, tool-summary's count at 7), each fix shown to discriminate.
- [ ] D7 Replaying 07 yields 0 `user_message` events; line 15 and line 16 each yield exactly one hidden `system` event with their own subtype.
- [ ] D8 Unflagged `user` text still yields `user_message`: the 7 Calf opening prompts of 01–06 (01:2, 02:2, 03:1, 04:0, 05:1, 06:1), and a hand-built unflagged Matriarch prompt.
- [ ] D9 Only strict boolean `true` reroutes: `false`, `'true'` and `1` on either flag leave a `user_message`.
- [ ] D10 Mixed and edge cases hold: a flagged message's `tool_result` still routes as `tool_result`; two text blocks give one event; both flags give the synthetic subtype; a Calf-owned flagged message stays on its Calf lane; a `subtypeMarker` is stripped from `data`.
- [ ] D11 `npm --prefix <worktree> test` exits 0 and `npm --prefix <worktree> run typecheck` exits 0.
- [ ] H1 (human check) In a dev-build Pod, after a few turns, `/compact` shows the "Conversation compacted" divider and below it no "You" row for either the summary or the "Compacted" echo; with the filter set to everything, the two appear as plain `System: synthetic_user_message` and `System: replayed_user_message` rows. The dev build opens the real profile database (lessons :46); this session adds no migration.

## Scope

T1 adopts the capture into the corpus and repairs the census tests it breaks. T2 changes `routeBlock` and adds `tests/router/cli-user-messages.test.ts`.

### Not in scope

- How the CLI echoes an expanded skill prompt (backlog row 33 stays open on that, narrowed at Gate 3; row 39 closes).
- A visible renderer row for the summary.
- The corpus-count docblocks this capture ages: `src/main/pod-manager/pending-echo.ts:9-14`, `tests/unit/ipc/user-prompt.test.ts:13-16`, `src/renderer/src/__tests__/hygiene.test.ts:1022-1037`, and `docs/protocol-findings.md`, which gets no 07 narrative. They are carried to `.sir/backlog.md` at Gate 3.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Which CLI produces the capture? | The SDK-bundled 2.1.235, by leaving `pathToClaudeCodeExecutable` unset, as the app does | repo | `src/main/pod/options.ts:263-265`; 07's `claude_code_version` fields; PATH `claude` is 2.1.334 |
| Which lane does the new event go to? | The owner lane its `parent_tool_use_id` resolves to, the lane its `user_message` would have used | repo | `lane-router.ts:350-357` |
| What does `maxDepth` 0 mean? | No Calf; the Matriarch is depth 0 | judgment | — |
| What does `turns` count? | `result` lines: 5 for 07 | repo | 01–06 each record `turns: 1` with one `result` line |
| What capture date does the README record? | 2026-12-02 UTC | repo | 07's own `timestamp` fields |
| Is a CLI `system` line using one of the new subtypes refused? | No, routed like any other `system` subtype | judgment | — |
| Can the toolchain build concurrently? | Yes, `vitest run` and `tsc --noEmit` write no shared output; T1 → T2 is ordered by content (T2 replays T1's entry) | repo | `package.json` scripts |
| Is the complete-turn test faithful to the contract? | §2 asks a capture to *contain* init through result; the test asserts the *first* system event is init, which 07 (opening on `rate_limit_event`) fails. The predicate is changed, not the capture | repo | `fixture-corpus.md:52-53`, `corpus.test.ts:85` |

## Contracts

- [`contracts/cli-user-messages.ts`](contracts/cli-user-messages.ts) — §1 the 07 corpus entry, §2 the two persisted subtypes, §3 the routing rule R1–R5 and error cases E1–E6.

## Gate 2 decisions

- D1: each flagged message becomes one hidden `system` event (`synthetic_user_message`, `replayed_user_message`), with no renderer work.
- D2: D8 replaces discussion.md's "a real user prompt in the same capture" with the 7 Calf opening prompts of 01–06 plus a hand-built unflagged prompt.
- D3: the rule keys on the flags alone, not only on messages after a `compact_boundary`.

## Open questions

None.
