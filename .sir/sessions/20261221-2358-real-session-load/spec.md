# Real-session load: how Orcastrate would handle real Claude Code sessions

Replay the on-disk transcripts of six of the user's projects (labelled A to F) through the app's own shipped pipeline offline, and write up what holds and what breaks before the user switches over to the app.

## Context

- The user asked, before moving their daily work into Orcastrate, whether the app would handle real-world session loads. Their sessions live as on-disk `.jsonl` transcripts in their Claude Code projects folder: at discussion time 483 top-level transcripts and 2321 `.jsonl` files in all across the six projects, about 2.5 GB, the largest top-level transcript about 11 MB with 57 subagent files. The corpus grows while the session runs (487 top-level and 1847 subagent files at decomposition, 1858 subagent files later in this phase).
- The GitHub repository is public, so per E1 (Gate 1) the committed findings carry totals only, projects appear as labels A to F, and no transcript text, session id, project name or path into that projects folder is committed.
- Today the app has no on-disk transcript reader: `LaneRouter.ingest` (`src/main/lane/lane-router.ts:237`) takes live SDK messages, reached through `PodManager`'s `#persist` (`src/main/pod-manager/pod-manager.ts:1883`) and the SQLite event store (`src/main/store/sqlite-event-store.ts`). The transcript renderer (`src/renderer/src/transcript/`) has no virtualization, and a Pod's activation reads one page of at most 500 events (`setActivePod` → `loadMoreEvents`, `src/renderer/src/state/store.ts:854`, `:1090`, `:74`).
- `probe/` is the repository's home for throwaway scripts that are not part of the app (`probe/README.md`).

## Definition of done

- [ ] D1. A replay harness under `probe/session-load/` reads a corpus config whose path is given on its command line (JSON: label `A`–`F` → transcript folder), converts each on-disk line to the SDK message shape `LaneRouter.ingest` takes, and stores the routed events through the shipped `PodManager`, `PodRunner` and SQLite event store in one database per session under an output directory given on its command line. It imports the shipped modules and copies none of them.
- [ ] D2. The harness opens transcripts read-only, starts no child process, imports no SDK or network module, spends no tokens, and writes only under its output directory (shown under Node's permission model).
- [ ] D3. The conversion is shown faithful on a synthetic fixture by a self-check with fixed expected counts, and the self-check is shown able to fail by injected defects.
- [ ] D4. How subagent transcripts are fed (a timestamp merge, linked by the meta file's `toolUseId`) is stated in the harness README and the findings, with its consequences for the Calf-lane figures.
- [ ] D5. The harness is run over every top-level transcript of all six labels and their subagent transcripts, recording per session: events stored, Calf lanes opened, `malformed` events by class, on-disk line types and SDK types or subtypes that reach no route, store write time, first-page and full read time, and database size.
- [ ] D6. A committed evidence file, `docs/real-session-load/evidence.json`, holds per-label and corpus totals, distributions, and the top five sessions per measure, each session identified by label and rank only (`A#1`).
- [ ] D7. The `type` values of the installed SDK's `SDKMessage` union are listed against `LaneRouter.route`'s cases and against what the corpus fed.
- [ ] D8. The transcript renderer is judged by reading its code: a cost model per event type, and from it an estimate of the rows and DOM elements the largest sessions put on screen at activation and after every page is loaded.
- [ ] D9. A findings doc, `docs/real-session-load/findings.md`, states what holds and what breaks with figures cited from the evidence file, and proposes every defect or risk as a backlog row with a runnable check command.
- [ ] D10. No file the branch adds or changes outside `.sir/sessions/` carries transcript text, a session id, a path into the user's Claude Code projects folder, or the name of any of the five projects other than this one; projects appear only as labels, and no committed file says which label is this repository.
- [ ] D11. No file under `src/` or `tests/` changes.
- [ ] D12. `npm --prefix <worktree> run typecheck` and `npm --prefix <worktree> test` pass at the tip.
- [ ] D13. The findings' proposed backlog rows that Gate 3 approves are appended to `.sir/backlog.md` after approval (end state written as applied after approval, not `met` in the approved report).
- [ ] D14. Before the records commit, the harness's `leak-scan` over `.sir/sessions/20261221-2358-real-session-load/` reports no denylist hit, and UUID hits only for `session.json`'s run ids (the SIR ledger's own `cc` values, which every session commits).
- [ ] D15. Before the records commit and after D13's append, the harness's `leak-scan` over every file `git diff --name-only main...HEAD` lists outside `.sir/sessions/`, and over a scratch copy of the rows D13 appended (not the whole of `.sir/backlog.md`, whose row from `20261221-1820-deferred-work-triage` already names that folder's path), prints `hits=0`, and `git diff --stat main...HEAD -- src tests` prints nothing.

## Scope

A throwaway harness under `probe/session-load/`, one corpus run, a labels-only evidence file, a renderer cost model written from code, and a findings doc with proposed backlog rows.

### Not in scope

- Any change to application code or tests; every defect found goes to the backlog (D11 measures this).
- Fixing what the findings report, including virtualization and the three unrouted SDK types; each is a proposed backlog row.
- Measuring the renderer in a browser or Electron window: jsdom has no layout, so D8 is a reading of the code.
- Sessions started inside worktree folders (sibling folders the corpus config does not name).
- Automated downloadable builds, which is `.sir/backlog.md`'s row from `20261221-1908-pod-model-backend` and the next session.
- Adopting terminal-started sessions in the app (`.sir/backlog.md`'s `listSessions` row from `20261221-1820-deferred-work-triage`).

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| How much of the app does the harness drive? | The whole main-process pipeline: `PodManager` over a real `PodRunner` built with `createPodRunnerWith(<harness bridge>)`, writing to the real store, so lane rows come from `PodManager`'s own `#persist`. | 1 | `tests/unit/ipc/helpers.ts:247` uses the same seam; `src/main/pod-manager/pod-manager.ts:1883`; the architect's prototype ran it |
| How is the TypeScript run, given `src/` uses extensionless imports? | A plain `.mjs` entry registers a `node:module` resolve hook, then imports the `.ts` entry under Node's type stripping (Node v24.24.0). No bundler, `tsx` or vitest. | 1 | `src/main/store/sqlite-event-store.ts:34` (`from './errors'`); `probe/README.md` (Node ≥ 23.6 strips types); the architect's scratch proof |
| Are user lines flagged `isMeta` or `isCompactSummary` fed as `isSynthetic`? | Yes, and counted as `syntheticUserLines` so the effect is visible. | 4 | `sdk.d.ts:4939` declares `isSynthetic?: boolean` without defining it; judgment |
| How are subagent transcripts fed? | Merged into the parent stream by timestamp, with `parent_tool_use_id` from the subagent's `.meta.json` `toolUseId`; nothing synthesized, so no Calf lane closes. | 1 | `contracts/replay-semantics.md` §3; the app forces foreground dispatch (`forceForegroundDispatch`, `src/main/pod/options.ts`); meta files sampled |
| What happens to on-disk line types with no SDK counterpart? | They are not fed, and are counted per type. | 1 | The architect's census of 593,822 corpus lines: about 20 non-SDK types, 0 unparseable lines, 0 `result` lines |
| Are on-disk `system` subtypes renamed to their stream names? | No; an on-disk `local_command` stays `local_command`, and the findings state it as a caveat (T4 C7). | 4 | Judgment |
| Where does the committed evidence file live? | `docs/real-session-load/evidence.json`, not under `probe/`. | 4 | `probe/README.md` calls `probe/` throwaway; judgment |
| What does "store read time" measure? | Both the first page a Pod's activation reads (500 events) and the full read to exhaustion. | 1 | `src/renderer/src/state/store.ts:854` (`setActivePod` calls `loadMoreEvents` once), `:1090` (one page per call), `:74` (page size 500), `src/renderer/src/App.tsx:252-254` (`onLoadMore`) |
| How are projects labelled? | A to F in a permutation that follows neither the order the user listed them in nor their size; the mapping lives only in the private corpus config. | 4 | E1's answer at Gate 1; judgment |
| Can tasks build concurrently? | Yes: T1 and T3 overlap, and T3 runs no build. | 1 | `package.json` `typecheck` scripts are `tsc --noEmit`; `vitest.config.ts:19` includes only `tests/**` and `src/**` |
| Do the injected defects need ordering? | No: all three are T1's, in T1's own `probe/session-load/harness/` files. | 1 | `manifest.json` T1 C3, C4, C12 |
| Who appends the backlog rows? | The orchestrator, at Gate 3 after approval; T4 only proposes them. | 1 | `.sir/backlog.md:3-5` |
| What if the harness refuses the Write of a findings file? | The implementer writes a scratch `.txt` copy and the orchestrator copies it in with the user's approval, matching its sha256 (T3 C8, T4 C14). | 1 | `.sir/lessons.md:23` |
| Does the corpus hold still during the run? | No; criteria bound its counts by `find` counts taken just before and just after the run. | 1 | Top-level count 483 at Gate 1 and 487 at decomposition; subagent count 1847, then 1858 |

## Contracts

- [`contracts/corpus-config.md`](contracts/corpus-config.md): the private label-to-folder config and its validation.
- [`contracts/replay-semantics.md`](contracts/replay-semantics.md): the pipeline, the conversion, the subagent feed and every measure.
- [`contracts/harness-cli.md`](contracts/harness-cli.md): `replay`, `selfcheck` and `leak-scan`, exit codes and the output directory.
- [`contracts/session-record.md`](contracts/session-record.md): one line of the private `sessions.jsonl`.
- [`contracts/evidence.md`](contracts/evidence.md): the committed, labels-only evidence file.
- [`contracts/renderer-cost-model.md`](contracts/renderer-cost-model.md): the renderer cost model's required content.

## Open questions

None. Gate 2 settled the two that were open. D1: the private corpus config, the per-session results and the unscrubbed discussion are kept in a private folder in the user's home directory, outside every repository, and its path is handed to each task at dispatch. D2: the session record was scrubbed to labels before the freeze.
