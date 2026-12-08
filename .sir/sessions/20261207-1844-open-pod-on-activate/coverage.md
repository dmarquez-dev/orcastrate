# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. closed derives disabled, `disabledReason: 'closed'` | T1 C4; T6 C2 | covered | met (T1 C4, T6 C2 met in `reviews/T1.md`, `reviews/T6.md`) |
| 2. `startVerb` start / resume / null by `ccSessionId` and status | T1 C5, C6, C7 | covered | met (T1 C5-C7 met) |
| 3. closed note copy | T2 C2, C3; T6 C14 | covered | met (T2 C2, C3; T6 C14 met) |
| 4. Start/Resume control, `composer-start`, after the note, Send disabled | T2 C1, C5, C8; T6 C2 | covered | met (T2 C1, C5, C8; T6 C2 met) |
| 5. Reconnect beached-only; beached shows no Start/Resume | T2 C6, C7; T6 C7 | covered | met (T2 C6, C7; T6 C7 met) |
| 6. open Pod: enabled Send, no control | T2 C6; T6 C9 | covered | met (T2 C6; T6 C9 met) |
| 7. control issues `pods.open` once, never `pods.reconnect`, via `usePodStart` | T3 C1, C2; T4 C1, C2; T6 C4, C8 | covered | met (T3 C1, C2; T4 C1, C2; T6 C4, C8 met) |
| 8. success notice per verb, keyed `pod-open` | T3 C3, C5; T4 C2, C3; T7 C6, C7 | covered | met (T3 C3, C5; T4 C2, C3; T7 C6, C7 met) |
| 9. failure verbatim, keyed `pod-open`, Pod not opened | T1 C18; T3 C4; T6 C6; T7 C4, C8 | covered | met (T1 C18; T3 C4; T6 C6; T7 C4 met after T7 revision round 1, C8 met) |
| 10. `sendComposer` refuses closed with no IPC; empty-text first; open-first branch gone | T1 C10, C11, C12, C13, C16 | covered | met (T1 C10-C13, C16 met) |
| 11. no status makes `sendComposer` open or reconnect | T1 C14 | covered | met (T1 C14 met) |
| 12. deleted Pod stays deleted (send and open) | T1 C15, C17, C20 | covered | met (T1 C15, C17, C20 met) |
| 13. auto-select, post-Create activation and tab click open nothing | T1 C19; T6 C2, C3, C11 | covered | met (T1 C19; T6 C2, C3, C11 met) |
| 14. draft kept and visible | T2 C4; T6 C10 | covered | met (T2 C4; T6 C10 met) |
| 15. contract docblocks | T1 C2, C3, C21 | covered | met (T1 C2, C3, C21 met) |
| 16. census tests rewritten; send-open test replaced with a case map | T1 C9, C20; T4 C8; T5 C3, C4; T6 C11-C16; T7 C1-C15 | covered | met (every cited criterion met) |
| 17. source docblocks | T1 C21; T2 C13; T3 C6; T4 C5, C6, C7; T5 C2 | covered | met (every cited criterion met; T4 C5 re-run after T4 revision round 1) |
| 18. reconciliation sentence | T5 C1, C6; T7 C9 | covered | met (T5 C1; T5 C6 met as amended by A1; T7 C9 met) |
| 19. focus to the textarea on activation | T2 C11; T4 C4 | covered | met (T2 C11; T4 C4 met) |
| 20. census grep empty; full suite and typecheck exit 0 | T7 C17, C19, C20 | covered | met (T7 C17, C19, C20 met: census printed nothing; 197 files, 3157 tests; typecheck exit 0) |
| 21. no session id or `.sir/` path in `src` or `tests` | T7 C21 | covered | met (T7 C21 met) |
| 22. backlog row "Open a closed Pod when its tab is activated" removed | orchestrator | uncovered; orchestrator's (decided in discuss, confirmed at Gate 2 D3c). Evidence: `grep -c 'Open a closed Pod when its tab is activated' .sir/backlog.md` prints 0 at the records commit (1 at base). The Gate 3 report shows it as "applied in the records commit". | met (applied after approval: `grep -c 'Open a closed Pod when its tab is activated' .sir/backlog.md` printed 0 after the Gate 3 edit) |
| 23. human check H1 | orchestrator | uncovered; orchestrator's (decided in discuss, confirmed at Gate 2 D3c). Asked at Gate 3. The result is recorded in `report.md`. | met (human check H1: the user answered Passed at Gate 3, against the launch the report gave, `npm --prefix <worktree> run dev`) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `PodStartVerb` (C1) | T1 (`renderer-state.ts:559`) | T2, T3 | covered; predicted `called` | called: `Composer.tsx:81` (`START_LABEL` keyed by it) and `pod-lifecycle-actions.ts:109` (`usePodStart` signature), both absent at base; the type-only imports at `Composer.tsx:45` and `pod-lifecycle-actions.ts:4` are neither definition nor call site. Prediction confirmed |
| `ComposerState.disabledReason` gains `'closed'` (C1) | T1 (`renderer-state.ts`; derived in `workspace-provider.tsx:395`) | T2 | covered; predicted `called` | called (pre-existing): `Composer.tsx:89` `DISABLED_COPY[state.disabledReason]` (`:67` at a1fdaa2); the `closed` entry it now reaches is new at `Composer.tsx:61`. Prediction confirmed |
| `ComposerState.startVerb` (C1) | T1 (`renderer-state.ts:555`; derived in `workspace-provider.tsx:403`) | T2, T4 | covered; predicted `called` | called: `Composer.tsx:356`, `:363` and `App.tsx:302`, absent at base. Prediction confirmed |
| `ComposerProps.onStart` (C1) | T1 (`renderer-view.ts:381`) | T2 (calls), T4 (supplies) | covered; predicted `called` | called: `Composer.tsx:263` calls it, `App.tsx:299` supplies it, absent at base. Prediction confirmed |
| `COMPOSER_START_TEST_ID` (C1) | T2 (`Composer.tsx:78`) | T4, T6, T7 | covered; predicted `called` | called (test seam): no application hit outside T2's own `Composer.tsx:360` and `index.ts:2`, in the diff or the whole tree at 93c1c59; read by 10 test files, among them T4's `pod-start.app.test.tsx`, T6's `pod-open.e2e.test.tsx` and T7's `failure-paths.e2e.test.tsx`. Prediction confirmed (outcome `called`) |
| `ClosedNoteCopy` (C1) | T2 (`Composer.tsx:61`) | T2 (`DISABLED_COPY` entry), T6 | covered; predicted `applied` (read through the `DISABLED_COPY` map) | applied: the `closed` entry of `DISABLED_COPY` at `Composer.tsx:61`, returned by `disabledMessage` (`:89`). Prediction confirmed |
| `StartControlLabel` (C1) | T2 (`Composer.tsx:81`) | T2, T6 | covered; predicted `applied` (a label map) | applied: the `START_LABEL` map at `Composer.tsx:81`, read at `:363`. Prediction confirmed |
| `WorkspaceActions.sendComposer` (C2) | T1 (`store.ts:826`) | T4 (`App.tsx` `onSend`) | covered; predicted `called` | called (pre-existing): `App.tsx:328` `actions.sendComposer(podId)` (`:319` at a1fdaa2). Prediction confirmed |
| `WorkspaceActions.openPod` (C2) | T1 (`store.ts:751`) | T3 | covered; predicted `called` | called: `pod-lifecycle-actions.ts:116` `actions.openPod(podId)`, absent at base (no production caller there). Prediction confirmed |
| `PodStartNotice` (C2) | T3 (`pod-lifecycle-actions.ts:123-126`) | T3 (raises), T4 and T7 (pins) | covered; predicted `applied` | applied: the `notice` record in `usePodStart` at `pod-lifecycle-actions.ts:123-126`; the type itself is declared in no source file (T3 advisory A1). Prediction confirmed |
| `PodOpenKey` (C2) | T3 (`pod-lifecycle-actions.ts`) | T3 | covered; predicted `applied` | applied: the literal key `'pod-open'` in `usePodStart` at `pod-lifecycle-actions.ts:115`, `:118`, `:127`. Prediction confirmed |
| `usePodStart` (C2) | T3 (`pod-lifecycle-actions.ts:109`) | T4 | covered; predicted `called` | called: `App.tsx:109` `const startPod = usePodStart();`, absent at base. Prediction confirmed |
| `STARTUP_RECONCILIATION_REASON` (C3) | T5 (`startup-reconciliation-notice.ts:61`) | `pod-manager.ts:348` (no task, unchanged); T5 and T7 pins | covered; predicted `called` | called (pre-existing): nothing survives in the diff's files; the whole-tree fallback finds `src/main/pod-manager/pod-manager.ts:348` `reason: STARTUP_RECONCILIATION_REASON`, present at a1fdaa2. Prediction confirmed |
