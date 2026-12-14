# restate-citation-comments

Restate in place, without citing a session, sub-session, task id, escalation or session
`contracts/` path, the comment and test-title lines that backlog row 37 (`.sir/backlog.md:37`,
from 20261210-0130-informational-levels) names in five renderer files, and delete that row.

## Context

PR mode · gh ready. preflight at `90f2e0b` printed no CLAUDE.md or auto-memory override lines.

Backlog row 37 asks for this, and lesson 75 (20261210-0130-informational-levels) is where it came from: that
session's whole-file no-citation criteria could not be met because these files already held
such lines.

The row's own predicate, run at `90f2e0b` (current `main`):

```
git grep -cE '[.]sir/|sub-session|in session|this session|previous session|escalation E[0-9]|\(AC[0-9]+\)|\bT[0-9]+\b|[(`]contracts/[a-z-]+[.]ts' 90f2e0b -- <the five files>
```

prints 14 `src/renderer/src/contracts/renderer-theme.ts`, 7 `src/renderer/src/styles/tokens.css`,
5 `src/renderer/src/transcript/transcript-filter.ts`, 5
`src/renderer/src/transcript/transcript-filter.test.ts`, 1
`src/renderer/src/transcript/Transcript.module.css`: 32 lines, the same as the row's figures at
`5095f0d`. The hits at `90f2e0b` (`git grep -nE`, same predicate):

- `renderer-theme.ts`: 4, 5, 17, 23, 33 (T3/T4/T6/T7/T8 task ids), 73 ("AMENDMENT (this
  session)"), 82, 84 (sub-session id, `contracts/renderer-theme-amendment.ts`), 140, 141, 148,
  163 (sub-session 2/3, T4), 169 (sub-session id, T3), 190 (escalation E1).
- `tokens.css`: 104, 105, 110, 111 (session ids and task ids), 118, 190 (escalation E1), 202
  (sub-session 3).
- `transcript-filter.ts`: 2, 75, 304 (`contracts/…` session paths), 141 ("until T0 of the
  previous session"), 268 (escalation E5).
- `transcript-filter.test.ts`: 61, 125 (describe titles carrying `(AC1)`, `(AC6)`), 65, 376
  (`contracts/…` session paths), 262 (escalation E5).
- `Transcript.module.css`: 146 (`contracts/transcript-turns.ts`).

None of the cited `contracts/<name>.ts` files (`transcript-filter.ts`,
`transcript-filter-amendment.ts`, `stop-notice-visibility.ts`, `transcript-turns.ts`,
`renderer-theme-amendment.ts`) exists in `src/renderer/src/contracts/` or
`src/shared/contracts/` at `90f2e0b` (`git ls-tree`), so every hit is a citation to restate.

Several hits are one citation wrapped across two lines (e.g. `tokens.css:104-105`,
`renderer-theme.ts:82-84`); the unit of work is the comment, the unit of the count is the line.

Pinning: a Grep of `src`, `tests` and `probe` for `createHash|sha256|digest` matched 10 files,
none reading the five. Tests that read the five files' text: `src/renderer/src/styles/tokens.test.ts`
(imports `tokens.css#?raw`), `src/renderer/src/transcript/Transcript.styles.test.ts` (imports
`Transcript.module.css#?raw`), `src/renderer/src/__tests__/hygiene.test.ts` (reads `tokens.css`
and `renderer-theme.ts` at :498, :501), `src/renderer/src/lanes/LaneRail.styles.test.ts` (imports
`tokens.css#?raw`). Not yet read for whether any pins comment text: the spec phase does that.

## Decisions

- Track: Standard (Gate 1). Branch `docs/restate-citation-comments`.
- Scope is the five files above. Other files that cite sessions are out of scope.
- Comment and test-title text only: no code, token value, selector, declaration or assertion
  changes.
- Where a citing line carries a fact the code still needs, keep the fact and drop only the
  citation (e.g. `tokens.css:118` "Re-pinned from #8f8577 by escalation E1: that value measured
  1.022" keeps the old value and its measurement).
- The no-citation rule binds only lines this session adds or changes, with the row's
  `git grep -cE` as its instrument (lesson 75).
- Spec re-censuses the five files with a second, differently shaped predicate (dated tags such as
  `AMENDED 2026-08-21` at `transcript-filter.ts:75`, session-style ids such as
  `2026-08-25-orcastrate-pod-status-and-chrome`); a citing line the row's grep misses is either
  added to scope or named out of scope in the spec.
- Spec reads the four tests above and confirms none pins comment text before freezing.
- Verification: the full suite via `npm --prefix <worktree> test` (lesson at `.sir/lessons.md:31`)
  and a repo-wide `tsc`. No human checks.
- At Gate 3, row 37 is deleted from `.sir/backlog.md` once the row's grep prints 0 for all five
  files.
