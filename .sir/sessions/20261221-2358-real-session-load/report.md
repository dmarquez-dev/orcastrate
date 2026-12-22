sir-sdlc 1.0.62 — Gate 3 report — 20261221-2358-real-session-load

## 1. Decisions needed

**D1:** T1's review found a written claim false (X1, contradicts). D2 at `spec.md:15` says the harness "imports no SDK or network module", and `probe/session-load/README.md:23-24` repeats it ("no network module is imported"). Driving the shipped `PodRunner` loads the SDK package anyway: `src/main/pod/pod-runner.ts:39` value-imports `defaultSdkBridge`, and `sdk-bridge.ts:13` value-imports `@anthropic-ai/claude-agent-sdk`. A preload reading `process.moduleLoadList` found the selfcheck loading `child_process,net,http,https,tls`. Nothing is called: C8 shows no child process starts and nothing is written outside `--out`. `findings.md`'s `Method and caveats` already states this. How should the README and D2 read?

- **Restate the claim as what is enforced** ← *recommended*: one T1 revision round rewrites `README.md:23-24` to say that no SDK function is called, no child process can start and nothing is written outside `--out` (the permission model, C8). D2's correction goes in `coverage.md`'s D2 row, since `spec.md` is signed. The README is what someone reads before running the harness on private transcripts.
- **Make the claim literally true**: `cli.mjs`'s resolve hook redirects `@anthropic-ai/claude-agent-sdk` to a stub whose `query` throws, and the selfcheck gains a trace check. This satisfies D2's letter but changes the module graph the replay claims to reproduce, and network builtins could still arrive through another importer (not verified).
- **Leave both as written**: costs nothing now, but the committed README keeps a false sentence, and `findings.md`'s caveat is the only correction.

Answered at this gate: restate the claim as what is enforced. T1's revision rounds 1 and 2 did it, committed as `9061a70` (see sections 2 and 3).

**D2:** `findings.md`'s second proposed backlog row reads "Decide whether activating a Pod should open on its newest events". A Decide row defers a question nothing later asks, so it is settled here. Today `setActivePod` reads its one page from `afterSeq` 0 (`src/renderer/src/state/store.ts:1106`), and the store returns rows `ORDER BY seq ASC` (`src/main/store/sqlite-event-store.ts:493`). E#1's newest events are 14 Load-more presses away, and at least one session in ten opens on a page that is not its latest. What should the row ask for?

- **Open on the newest events** ← *recommended*: the row becomes "Make activating a Pod open on its newest events: read the newest page first and have Load more page backwards". The transcript is a conversation, and its latest turn is what a returning user needs to see.
- **Keep oldest-first**: append no row. `findings.md` item 2 stays as recorded behaviour.
- **Leave it undecided**: append the row naming both options, and settle it in the session that takes the row.

Answered at this gate: open on the newest events. The row is appended as worded in the DoD 13 line below.

## 2. Acceptance criteria

- **T1** · backend · 19 criteria · 19 met
- **T2** · backend · 12 criteria · 12 met
- **T3** · frontend · 8 criteria · 8 met
- **T4** · architecture · 14 criteria · 14 met

53 of 53 met (`validate.mjs criteria` gives 19, 12, 8 and 14). No criterion is `not met`. T3 C4 was not met at its first review (B1: two helpers `TranscriptPane` calls were not cited). Revision round 1 added the sentence, and T3's round-2 review found every T3 criterion met.

T1's revision rounds 1 and 2 are this gate's D1 fix. They reword `probe/session-load/README.md` and the `replay.ts` header comment, prose only. The review after revision round 1 (`reviews/T1.md`, its Round 2) found C7 not met (B1): the new prose spelled `defaultSdkBridge`, a token C7's grep forbids. Revision round 2 renamed it "the shipped SDK bridge (`src/main/pod/sdk-bridge.ts`)" and narrowed "the permission form enforces both" to child processes and JavaScript writes (A1). The review after it (Round 3) found C1, C7, C14, C16, C17 and C18 met again, and R1, R2 and R4 met: no sentence in T1's files still rests on the false premise, the command lines are byte-identical, and the prose cites no session record. Its one judgment call: that Node's permission model does not restrict native addon code is the reviewer's reading of nodejs.org/api/permissions.html, which the page does not state outright.

Demonstrations, in the review files' own words. 20 criteria rest on the 20 demonstrations below, one each. No criterion was amended. T1's `replay.ts` line numbers are at `dc49ad7`. The revision's header comment moved every later line down by 3 at `9061a70`: `:396` is now `:399`, and `:502` is now `:505` (`git show <ref>:probe/session-load/harness/replay.ts | grep -n`).

- **T1 C3** · injected defect; reviewer-reproduced: `replay.ts:396` `parentToolUseId: metaToolUseId,` → `parentToolUseId: null,`. Selfcheck exit 1 with `largestCalfLaneEvents expected=3 observed=1 MISMATCH` (3 MISMATCH lines). Reverted, `cmp` identical, line read back, rerun exit 0
- **T1 C4** · injected defect; reviewer-reproduced: `convert.ts:97` `case 'system': {` → `case 'attachment': case 'system': {`. Selfcheck exit 1, 9 MISMATCH lines, eventsByType malformed 1→2. Reverted, `cmp` identical, read back, rerun exit 0
- **T1 C12** · injected defect; reviewer-reproduced: prefixed `replay.ts:484` with `if (plan.key === 'A#1') throw new RangeError('injected');`. Selfcheck exit 1 (18 MISMATCH, incl. `error expected=null observed="RangeError"`); sessions.jsonl 1 record `A#1 error="RangeError"`, `grep -c injected` 0. Reverted, `cmp` identical, read back, rerun exit 0
- **T2 C6** · reviewer-reproduced: reviewer re-ran C6's command into scratch: exit 0, `sessions=491 labels=A,B,C,D,E,F profiles=21`, `cmp` against `evidence.json` exit 0
- **T2 C9** · reviewer-reproduced: the criterion's leak-scan printed `files=2 hits=0`, exit 0. Reviewer's own control (synthetic UUID appended to `machine.arch`) printed `uuid=1 denylist=0`, `files=1 hits=1`, exit 1
- **T2 C10** · reviewer-reproduced: `replay --limit 1` exit 0 (`replayed sessions=6 errors=0 events=22586`). For A#1–F#1, eventsStored, eventsByType, calfLanesOpened, malformedByClass and transcriptBytes all equal `profiles['L#1']`
- **T2 C11** · injected defect: implementer changed `'firstPageEvents',` to `'firstPageEvent',` at `summarize.ts:56`; `typecheck:node` exited 1 with TS2820 (56,3) and TS2551 (384,63); `cmp` exit 0; reviewer re-ran `npm --prefix <W> run typecheck`: exit 0
- **T3 C2** · reviewer-reproduced (round 2): re-counted from `TranscriptEventItem.tsx:38-45`, `:320-338`, `:178-188`, `:190-196`, `:272-284`: lane_closed 5, permission_request 4, malformed 4, each equal to the doc
- **T3 C6** · reviewer-reproduced (round 2): the criterion's exact command printed 0; positive control printed 1
- **T4 C2** · reviewer-reproduced: every What holds / What breaks figure checked with the reviewer's own `node -e` reads of `evidence.json`; derived sums re-added (5949+6835=12784; 151407+109735+5949+1876=268967)
- **T4 C3** · reviewer-reproduced: the union count prints 39; union at `sdk.d.ts:4310`; reviewer's own `members.mjs` derives each member's type and subtype; all 39 rows match in order
- **T4 C4** · reviewer-reproduced: the `case '` count prints 8 against 11 distinct types; cases at `lane-router.ts` 286, 287, 290, 293, 296, 305, 318, 334, `default` at 360/362, `routeSystem` branches all match the doc
- **T4 C5** · reviewer-reproduced: Fed column matches all 8 `fedByTypeSubtype` keys; `notConvertedByType` table matches all 21 types, sum 337379
- **T4 C6** · reviewer-reproduced: every figure for A#1, E#1, E#2 recomputed by hand from `profiles[...]` and the cost model's per-type bounds; all agree
- **T4 C8** · reviewer-reproduced: 8 What breaks items map to 8 rows; every `Check:` run literally at the worktree; outputs match
- **T4 C9** · reviewer-reproduced: the criterion's leak-scan printed `files=3 hits=0`, exit 0
- **T4 C10** · reviewer-reproduced: read in full, no sentence names or describes a label as this repository; the instrument printed nothing (exit 1), control prints 1
- **T4 C11** · reviewer-reproduced: `diff --stat main...HEAD -- src tests` printed nothing (exit 0); `status --porcelain -- src tests` printed nothing (exit 0); control without pathspec `17 files changed, 4835 insertions(+)`
- **T4 C12** · reviewer-reproduced: `npm --prefix <W> run typecheck` exit 0, `grep -c "error TS"` 0
- **T4 C13** · reviewer-reproduced: `npm --prefix <W> test` exit 0; RUN line names the worktree; `Test Files 226 passed (226)`, `Tests 3747 passed (3747)`

Every criterion's verdict and evidence is in `reviews/T1.md` to `reviews/T4.md`.

**Coverage**, as mapped at Gate 2, amended where an amendment changed a contract (none did), and checked at Gate 3. 12 of 15 definition-of-done rows are met by their covering tasks. Of the 8 contract-operation rows, 1 is `called` (`run.json` and `SessionRecord`, read by `summarize.ts`) and 7 are `applied`; none is `not called`. The `called` predictions for `replay`, `selfcheck` and `leak-scan` were refuted: each is a shell subcommand, run by the criteria that name it, and the only code call sites are in T1's own `harness/main.ts`. DoD 2 is met as frozen. Its contradicted clause is restated in its `coverage.md` row as D1 decided, and `spec.md` is left as signed. Exceptions:

- **DoD 13** · uncovered at Gate 2, the orchestrator's (D3) · applied after approval: its evidence is this gate's `.sir/backlog.md` append under `## Ungrouped (Gate 3 appends land here)`. The rows are `findings.md`'s eight proposed rows. Row 1 is reworded from "the largest replayed session" to "the session with the largest lane" (T4 A1), and row 2 is as D2 decides. As appended on D2's recommended answer:
  - `2026-12-21 20261221-2358-real-session-load Window or virtualize the transcript pane's event list, which today renders every loaded event of its lane and, for the session with the largest lane, puts 1986 rows and up to 12938 elements in the two panes once every page is loaded (docs/real-session-load/findings.md, Renderer load). Check: …` (check unchanged from `findings.md`)
  - `2026-12-21 20261221-2358-real-session-load Make activating a Pod open on its newest events: setActivePod reads its one page from afterSeq 0 and the store returns ORDER BY seq ASC, so a 15-page session opens 14 Load-more presses from its newest event; read the newest page first and have Load more page backwards (docs/real-session-load/findings.md, What breaks item 2). Check: …` (check unchanged from `findings.md`)
  - Rows 3 to 8 exactly as `findings.md` words them: `jumpToLane` stable identity; `latestClearSeqOf` per-commit scan; `TranscriptEventItem` payload memoization; a `tool_use_summary` route; a `stream_event` route before `includePartialMessages`; a `prompt_suggestion` route before `promptSuggestions`
- **DoD 14** · uncovered at Gate 2, the orchestrator's (D3) · applied after approval: `leak-scan` over the session directory runs before the records commit. At this gate it printed `files=21 hits=4`, all four UUIDs in `session.json`, the four run entries' `cc` values
- **DoD 15** · uncovered at Gate 2, the orchestrator's (D3) · applied after approval: the rows' half runs after DoD 13's append. At this gate `leak-scan` over `probe/session-load` and `docs/real-session-load` printed `files=18 hits=0` at `4973226` and again at `9061a70`, the 18 files of the change surface, and `git diff --stat main...HEAD -- src tests` printed nothing

**Limits:** none — every verification command ran in the worktree.

**Human checks:** none. Gate 1 listed none, the reviews asked for none, and `.sir/backlog.md` holds no open human check.

## 3. What ran

- **T1** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 3 reviews · 2 rounds · 0 redispatches · 9061a70 (revision rounds 1 and 2, the Gate 3 D1 fix; first commit dc49ad7)
- **T2** · sir-backend-engineer, then sir-reviewer · backend · opus / opus · 1 review · 0 rounds · 0 redispatches · 8e2155c
- **T3** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 2 reviews · 1 round · 0 redispatches · 410d6b9 (revision round 1, B1)
- **T4** · sir-architect, then sir-reviewer · architecture · opus / opus · 1 review · 0 rounds · 0 redispatches · 4973226 (the harness refused the architect's Write of `findings.md`, so the orchestrator copied its scratch text into place under E2, with matching sha256 `82d491c4…f2dc`)

The session also dispatched `sir-git` (haiku) for `init-session`, the four task commits and the T1 revision commit, and `sir-architect` (opus) for the decomposition. T1 and T3 ran concurrently.

Change surface: `92435e9..9061a70` on `docs/real-session-load`, 5 commits, 18 files changed, 5338 insertions, 0 deletions. The full diff is `git diff 92435e9..9061a70`. Under PR mode GitHub performs the merge after this gate, so there is no local merged tree to compare with the branch tip.

## 4. Advisory findings

Contract gaps: 2. Lines are at `dc49ad7`, as T1's review cites them; at `9061a70` each `replay.ts` line is 3 lower in the file.

- `probe/session-load/harness/replay.ts:502`: for an errored session, `replay` appends ` error=<class>` to the stdout line, extending the line format at `contracts/harness-cli.md:41`. The implementer disclosed it as an assumption, and T2 reads `sessions.jsonl`, not stdout (T1).
- `probe/session-load/harness/replay.ts:244-314`: a session that fails partway through `measureStore` or `measureReads` keeps the counts it had reached instead of `0` or `{}`, against `contracts/session-record.md:59`. This matters only for a mid-measure failure, and `totals.sessionErrors` is 0 (T1).

Correctness risks: 3

- `docs/real-session-load/evidence.json`, `totals.eventsByType.system`: 12784 `system` events against 5949 fed `system/*` lines, so `system` events are not one per line. This was addressed at `findings.md:24`, and T4's reviewer re-added 5949+6835=12784 (T2, for T4).
- `docs/real-session-load/findings.md:457`: proposed row 1 calls A#1 "the largest replayed session". A#1 has the largest lane, but E#1 stores more events (7051 against 5884) (T4).
- `docs/real-session-load/findings.md:70-71`: items 7 and 8 say the SDK emits `stream_event` and `prompt_suggestion` "only when" their option is set, but `sdk.d.ts:1676` and `:4533` say "when". Gate 3 re-read both comments and confirmed the wording (T4).

Session conduct: 2

- T2 C8: the criterion names a `node -e` walk, but the implementer's evidence is a script file whose command line its report does not quote. The reviewer's own walk confirms the property (T2).
- T2's reviewer ran one read-only `grep -i` against `contracts/harness-cli.md`, which its dispatch rule forbade. No figure rests on it (T2).

Test and CI concerns: 2, in `reviews/T4.md` and `reviews/T1.md` (one from T1's Round 3 review).

Cosmetics: 1, in `reviews/T4.md`.

## 5. Metrics

- **userInteractions** · 4: Gate 1, Gate 2, escalation E2 during implement, and this gate, which includes the closeout question
- **escalationsRaised** · 2: E1 at Gate 1, and E2 during implement (the refused Write of `findings.md`)
- **reviewRounds** · 3: T3's revision round 1 (B1), and T1's revision rounds 1 and 2, the Gate 3 D1 fix
