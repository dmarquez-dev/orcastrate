# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. A tab in `acceptEdits`, `plan`, `dontAsk` or `auto` renders one `pod-tab-mode:<podId>` chip with its D1 word and its dialog label as accessible name | T1 (T1-2), T2 (T2-1 to T2-6) | covered | met: T1-2 and T2-1 to T2-6 met (`reviews/T1.md`, `reviews/T2.md`) |
| 2. A `default` tab renders no mode chip and no bypass chip | T2 (T2-7) | covered | met: T2-7 met (`reviews/T2.md`) |
| 3. A `bypassPermissions` tab renders the bypass chip as at base and no mode chip | T2 (T2-8, T2-9, T2-10) | covered | met: T2-8, T2-9, T2-10 met (`reviews/T2.md`) |
| 4. The words are declared once, in a `Record<PermissionMode, …>` in `renderer-view.ts` | T1 (T1-1, T1-3, T1-4) | covered | met: T1-1, T1-3, T1-4 met (`reviews/T1.md`) |
| 5. `TEST_IDS.podTabModeBadge` after `podTabBypassBadge`, and the exact key list in `test-ids.test.tsx` | T1 (T1-5, T1-6, T1-7) | covered | met: T1-5, T1-6, T1-7 met (`reviews/T1.md`) |
| 6. Characters not SVG; `.modeBadge` uses tokens only; header docblock true; `PodBar.styles.test.ts` passes | T2 (T2-12, T2-13, T2-16 to T2-20) | covered | met: T2-12, T2-13, T2-16 to T2-20 met (`reviews/T2.md`) |
| 7. The chip follows `podPermissionMode` pushes: `default`→`plan`, `plan`→`default`, `plan`→`bypassPermissions` | T2 (T2-21 to T2-24) | covered | met: T2-21 to T2-24 met (`reviews/T2.md`) |
| 8. Stale prose reworded: `PodBar.test.tsx:125`, `PodTab.test.tsx:256`, `store.ts:627`, `PodTab.tsx:12` and `:29`, the e2e header and `describe` | T2 (T2-25 to T2-29) | covered | met: T2-25 to T2-29 met (`reviews/T2.md`) |
| 9. Repo-wide typecheck exits 0 and the full suite passes | T2 (T2-32, T2-33) | covered | met: T2-32, T2-33 met (`reviews/T2.md`: typecheck clean, 206 files / 3435 tests passed) |
| 10. Human check H1: tabs in every mode in the real app | none (human check) | uncovered: D3 kept it as Gate 3 human check H1. State needed: a Pod in each mode in the real app; action: the New Pod dialog's mode options (`auto` only where offered, `NewPodDialog.tsx:66-67`) | met, by human check H1: the user ran `npm --prefix C:/Users/dmarq/Development/Repos/orcastrate/.claude-worktrees/20261216-0027-pod-tab-permission-mode run dev` at `482dadb` and answered "Passed", noting that colour-coded chips would be nice (carried to the backlog) |
| 11. Backlog edit: remove the row this session closes, append the design-doc row | orchestrator (no task can own `.sir/backlog.md`) | uncovered: D4 gave it to the orchestrator at Gate 3. Evidence: `grep -c "Show every Pod's permission mode on its tab at a glance" .sir/backlog.md` prints 0 in the records commit, and the report quotes the appended design-doc row. End state written as applied with the records commit, since the edit follows approval | met, applied after approval: `grep -c "Show every Pod's permission mode on its tab at a glance" .sir/backlog.md` prints 0, the design-doc row is appended as the report quotes it, and `grep -c "20261216-0027-pod-tab-permission-mode" .sir/backlog.md` prints 2 (that row plus the H1 colour-chip carry) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. C1 §3 (markup) and §4 (stylesheet
     rule) are requirements on T2 alone, not operations crossing a task
     boundary, so they have no row here. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| C1 §1 `POD_TAB_MODE_WORD` | T1 (defined `renderer-view.ts:233`) | T2 (`PodTab.tsx` gates and renders on it; `PodBar.test.tsx` and the e2e read expected values from it) | covered; predicted `called` | called: `src/renderer/src/pods/PodTab.tsx:109` (absent at base `5d8b08e`); prediction confirmed. Search: `git grep -nw POD_TAB_MODE_WORD 482dadb -- src`; base `git grep -c -w POD_TAB_MODE_WORD 5d8b08e -- src` prints nothing, control `podTabBypassBadge` prints 6 files |
| C1 §2 `TEST_IDS.podTabModeBadge` | T1 (defined `renderer-view.ts:485`) | T2 (`PodTab.tsx` sets it; the tests query it) | covered; predicted `called` | called: `src/renderer/src/pods/PodTab.tsx:231` (absent at base `5d8b08e`); prediction confirmed. Search: `git grep -nw podTabModeBadge 482dadb -- src` |
