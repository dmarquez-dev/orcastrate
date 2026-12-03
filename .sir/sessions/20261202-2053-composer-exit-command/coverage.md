# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1 `/exit` stops through `closePod`, no `pods.send` | T5 C1, C2, C8; T6 C8 | covered | met (T5 15/15, C8 as amended by A1; T6 17/17) |
| 2 `/exit` toast `Pod stopped: <title>` keyed `pod-close`, failure verbatim | T4 C10-C12, C15; T5 C9, C12; T6 C8 | covered | met (T4 17/17; T5 15/15; T6 17/17) |
| 3 Composer text empty after `/exit` | T5 C10 | covered | met (T5 15/15) |
| 4 Transcript rows stay after `/exit` | T5 C11 | covered | met (T5 15/15) |
| 5 Other text sent as before | T5 C2, C13 | covered | met (T5 15/15) |
| 6 `/exit` autocomplete entry, listed once | T5 C3, C7 | covered | met (T5 15/15) |
| 7 Closed Pod's Composer enabled | T3 C1, C2; T5 C6; T6 C3 | covered | met (T3 16/16; T5 15/15; T6 17/17) |
| 8 Send on closed calls open then send | T3 C3, C5; T6 C4 | covered | met (T3 16/16; T6 17/17) |
| 9 Open failure: nothing sent, text kept, error shown | T3 C4; T6 C5 | covered | met (T3 16/16; T6 17/17) |
| 10 Other statuses: no open, no reconnect | T3 C6 | covered | met (T3 16/16) |
| 11 Beached: disabled note plus Reconnect | T4 C13, C14, C16; T5 C4, C5, C14; T6 C6 | covered | met (T4 17/17; T5 15/15; T6 17/17) |
| 12 No play/pause control | T4 C1-C4; T6 C2 | covered | met (T4 17/17; T6 17/17) |
| 13 Delete for every Pod, confirms | T4 C5-C7; T6 C7 | covered | met (T4 17/17; T6 17/17) |
| 14 Delete of an open Pod stops its process | T2 C8 | covered | met (T2 11/11) |
| 15 Fork kept, untouched | T2 C10; T4 C8; T6 C9, C10 | covered | met (T2 11/11; T4 17/17; T6 17/17) |
| 16 Reorder kept | T4 C9 | covered | met (T4 17/17) |
| 17 Transcript from the latest `/clear` on | T3 C9-C12, C14; T6 C11-C13 | covered | met (T3 16/16; T6 17/17) |
| 18 Pre-clear events stay in the database | T2 C5 | covered | met (T2 11/11) |
| 19 `/compact` hides nothing | T1 C7; T3 C13; T6 C14 | covered | met (T1 10/10; T3 16/16; T6 17/17) |
| 20 Backfill starts at the latest `/clear` | T1 C3-C8; T2 C2-C7; T3 C8; T6 C15 | covered | met (T1 10/10; T2 11/11; T3 16/16; T6 17/17) |
| 21 No schema change or migration | T1 C2; T6 C10 | covered | met (T1 10/10; T6 17/17) |
| 22 typecheck exits 0 | T6 C16 | covered | met (T6 17/17) |
| 23 full suite exits 0 | T6 C17 | covered | met (T6 17/17) |
| 24 spec.md carries the inventory | orchestrator | uncovered: orchestrator's (no task writes spec.md); evidence: the `### Pod status and action inventory` table in spec.md, read at Gate 3 | met (orchestrator's row): spec.md:9-21 holds the heading, the five `PodStatus` values and seven action rows (create, delete, open, close / stop, reconnect, fork, reorder), each with a base route and a verdict |
| 25 Gate 3 appends the retention row | orchestrator | uncovered: orchestrator's (the edit follows approval); end state `appended at Gate 3`, evidence: the row in `.sir/backlog.md` in the records commit | applied after approval; met: the `2026-12-03 20261202-2053-composer-exit-command Add retention to the profile database's events table` row, appended after D1's answer |
| 26 Gate 3 rewrites row :38 | orchestrator | uncovered: orchestrator's (the edit follows approval); end state `rewritten at Gate 3`, evidence: the rewritten row in `.sir/backlog.md` in the records commit | applied after approval; met: the `2026-11-20 20261119-2021-permission-modes-from-sdk` row now opens "Remove fork" and names only fork removal and its schema decision |

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| C1 `latestClearSeq` | T1 (`sqlite-event-store.ts:555`) | T2 (`PodManager.readEvents`) | covered; predicted `called` | called: `src/main/pod-manager/pod-manager.ts:1255`; prediction confirmed |
| C2 `fromLatestClear` | T2 (`ipc.ts:280`) | T3 (`loadMoreEvents`) | covered; predicted `called` | called: `src/renderer/src/state/store.ts:1086`; prediction confirmed |
| C3 `disabledReason` | T3 (`renderer-state.ts:530`) | T5 (`DISABLED_COPY` map, Reconnect control) | covered; predicted `called` | called: `src/renderer/src/composer/Composer.tsx:307` (the new beached-only Reconnect gate; the copy lookup at `:67` was already there at base, as `:58`); prediction confirmed |
| C3 `sendComposer` (closed-Pod open) | T3 (`store.ts:852`) | T5 (App `onSend`) | covered; predicted `called` | called (pre-existing): `src/renderer/src/App.tsx:294`, at base as `App.tsx:271`; the closed-Pod open is new inside `sendComposer` itself; prediction confirmed |
| C4 `usePodStop` | T4 (`pod-lifecycle-actions.ts:29`) | T5 (App) | covered; predicted `called` | called: `src/renderer/src/App.tsx:106`; prediction confirmed |
| C4 `usePodReconnect` | T4 (`pod-lifecycle-actions.ts:67`) | T5 (App) | covered; predicted `called` | called: `src/renderer/src/App.tsx:107`; prediction confirmed |
| C4 `onReconnect` | T4 (`renderer-view.ts:370`) | T5 (Composer, App) | covered; predicted `called` | called: `src/renderer/src/composer/Composer.tsx:312`, `src/renderer/src/App.tsx:278`; prediction confirmed |
| C4 `COMPOSER_RECONNECT_TEST_ID` | T5 (`Composer.tsx:62`) | T6 (integration tests), T5 (Composer.test) | covered; predicted `called` | called (test seam): `src/renderer/src/__tests__/pod-open.e2e.test.tsx:192` (and six other test files); the only non-test hits are its own `data-testid` at `Composer.tsx:311` and the T5-owned re-export at `composer/index.ts:2`, and the whole-repository search at `d2ac931` found no application consumer; prediction confirmed |

Search: `git grep -nw -e latestClearSeq -e fromLatestClear -e disabledReason -e sendComposer -e usePodStop -e usePodReconnect -e onReconnect -e COMPOSER_RECONNECT_TEST_ID d2ac931 -- src ':!*.test.ts' ':!*.test.tsx'`, then `git grep -nw -e COMPOSER_RECONNECT_TEST_ID d2ac931` for the fallback. Base check: the same `git grep -nw` at `0ef5631` over `App.tsx`, `Composer.tsx`, `pod-manager.ts` and `store.ts` printed only `App.tsx:271` (`sendComposer`) and the `disabledReason` copy lookup in `Composer.tsx:43-58`; every other caller named above is new in this session.
