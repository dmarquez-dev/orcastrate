# restate-citation-comments

Restate in place, without citing a session, sub-session, work-item id or session artifact, every comment and test-title line in five renderer files that cites one, keeping the facts the code still needs, and close backlog row 37.

## Context

Backlog row 37 (from 20261210-0130-informational-levels, lesson 75) names 32 lines in five files that cite a session, sub-session, task id, escalation or session `contracts/` path. That session's whole-file no-citation criteria could not be met because these lines were already there. The row's predicate (P1 below) reproduces 32 at base `90f2e0b`: `renderer-theme.ts` 14, `tokens.css` 7, `transcript-filter.ts` 5, `transcript-filter.test.ts` 5, `Transcript.module.css` 1.

A second, differently shaped census found citing lines P1 misses. P3 (below) prints 48 lines at base: `renderer-theme.ts` 20, `tokens.css` 13, `Transcript.module.css` 3, `transcript-filter.test.ts` 5, `transcript-filter.ts` 7. It adds session-id `AMENDMENT` tags (`tokens.css:31,85,126,183`), capitalised `Sub-session` / `SUB-SESSION`, `This session`, `resolved-unknowns U1`, `Gate 2`, and `spec N` section cites. A session-word census (P4) catches two citations wrapped across a line break that no line predicate sees: `renderer-theme.ts:176-177` and `transcript-filter.ts:279-280`. None of the cited `contracts/<name>.ts` files exists in the tree.

No test pins comment text in these files. The raw readers either strip comments (`tokens.test.ts`, `Transcript.styles.test.ts`, the hygiene status-value test) or match only a declaration (`LaneRail.styles.test.ts`'s first `--oc-<name>: #hex`, hygiene's `declare function statusToken(`). The repository has no digest test over them.

Predicates, run over the five files:

- **P1** (row 37's own): `[.]sir/|sub-session|in session|this session|previous session|escalation E[0-9]|\(AC[0-9]+\)|\bT[0-9]+\b|[(`]contracts/[a-z-]+[.]ts`
- **P3** (this session's scope): `[Ss]ub-[Ss]ession|SUB-SESSION|[Tt]his session|[Pp]revious session|[Ii]n session|resolved-unknowns|\bU[0-9]+\b|\bspec [0-9]|[Gg]ate [0-9]|20[0-9]{2}-?[0-9]{2}-?[0-9]{2}-[0-9a-z]|[Ee]scalation E[0-9]|\(AC[0-9]+\)|\bT[0-9]+\b|[(`]contracts/[a-z-]+[.]ts`. Its near-miss: `tokens.css:3`, an in-tree `src/renderer/src/contracts/` path, is not a hit.
- **P4** (session word, any case): `[Ss][Ee][Ss][Ss][Ii][Oo][Nn]`

## Definition of done

1. P1 prints no hit for any of the five files at the tip.
2. P3 prints no hit for any of the five files at the tip.
3. P4 prints exactly 2 lines for `transcript-filter.ts` (the two "dozens … a session" CLI-session lines) and 8 for `transcript-filter.test.ts` (seven `session_id` fixtures and "dozens a session"), and none for the other three files.
4. No `:<n>` or `:<n>-<n>` self line citation remains in `renderer-theme.ts`. The two blocks they pointed at (`:140-148`, `:97-107` at base) are named in words.
5. Every fact a citing line carried that the code still needs survives at the tip, per file. That covers figures, hex values and user-decision provenance, and the two test files that enforce renderer-theme.ts's rules, named by path (`hygiene.test.ts` only for the halves of rule 3 it enforces).
6. With comments removed, each file is identical at base and tip. In the test file the only non-comment change is the two describe titles losing ` (AC1)` and ` (AC6)`.
7. No restated comment spells `--oc-<name>:` before a hex colour, `declare function statusToken(`, a guarded marker literal or a `criterion N` tag.
8. `npm --prefix <worktree> test` passes with its RUN line naming the worktree, and `npm --prefix <worktree> run typecheck` exits 0, at the tip.
9. Gate 3 confirms P1 prints no hit for any of the five files at the tip with `git grep -cE`, then deletes row 37 from `.sir/backlog.md` in the records commit.

## Scope

The five files `src/renderer/src/contracts/renderer-theme.ts`, `src/renderer/src/styles/tokens.css`, `src/renderer/src/transcript/transcript-filter.ts`, `src/renderer/src/transcript/transcript-filter.test.ts` and `src/renderer/src/transcript/Transcript.module.css`. Every line P3 or P4 flags as a citation is in scope, plus `renderer-theme.ts:201`, whose `:97-107` self-citation is in scope only because the edits above it move lines. Comment and test-title text only.

### Not in scope

- Other files that cite sessions. They stay as they are.
- Bare dates kept as provenance (`the 2026-08-20 first run`, `Probe run 2026-08-20`, `added 2026-08-26`). They may stay, or go where the citation beside them goes.
- Process words that name no session: "the frozen contract" without a path, "every reviewer", "backlog", and the word "task" with no id. None is required to change, and none is required to stay.
- Test titles other than the two carrying `(AC1)` and `(AC6)`.
- `docs/human-checks/message-alerting.md:131,160,255,263` cite `tokens.css` by line number. The cited lines had already drifted before this session, and this session moves them again. That file records a past hand-run.
- Any code, token value, selector, declaration, import or assertion change.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| What counts as a citation beyond row 37's predicate? | Anything that names a session or sub-session (any case, including across a wrap), a session id, a session's work item (`T<n>`, `AC<n>`, `E<n>`, `U<n>`, `resolved-unknowns`), or a session artifact (`contracts/<name>.ts` not in the tree, `spec <n>`, `Gate <n>`). | 4 | discussion.md Decisions ("added to scope or named out of scope in the spec"); P3/P4 census at `90f2e0b` |
| Does any test pin the comment text? | No. Raw readers strip comments or match only a declaration. The restated text must avoid the two declaration shapes and the guarded marker literals. | 1 | `tokens.test.ts:64`, `Transcript.styles.test.ts:18`, `hygiene.test.ts` (`stripCssComments`, `statusToken` match), `LaneRail.styles.test.ts:159,198`, `marker-single-definition.test.ts:91-93,119` |
| Are the contrast figures `tokens.css` keeps still true? | Yes, re-measured at Gate 2: 1.7962, 3.9026, 1.0525, 2.1727, 1.0219 (`#8f8577`/idle), 1.0053, 1.1949, 1.2062. Seven of 28 pairs sit under 1.2 over 8 tokens, and six of 21 over the 7 tokens before `stopped`. | 1 | WCAG 2.x relative-luminance computation over the hex values in `tokens.css` at `90f2e0b` |
| What enforces rule 3 of `renderer-theme.ts` ("no component hardcodes a colour, a font stack, or a spacing value")? | `src/renderer/src/__tests__/hygiene.test.ts` enforces the colour and font-stack halves. No test title in that file rejects a raw spacing value. | 1 | `hygiene.test.ts:448-461` ('hardcodes no colour outside styles/', 'sizes no text in px and hardcodes no font stack outside styles/'); its `describe`/`it` title list |
| What asserts that `tokens.css` defines every `TOKENS` name? | `src/renderer/src/styles/tokens.test.ts`. | 1 | `tokens.test.ts:69` ('defines every token named in the frozen TOKENS map, exactly once') |
| Must THE RULES keep their numbering? | Yes: a test title cites "renderer-theme.ts rule 5". | 1 | `tokens.test.ts:153` |
| Is the `_UncoveredAtSchemaHead` aside in `transcript-filter.ts` still true? | Yes: it is routed through `_AssertNever`. | 1 | `src/main/store/schema.ts:432` |
| How is "no code change" measured? | SHA-256 of each file with `/*…*/` and `//` comments stripped (the tests' own regexes), CRLF normalised, blank lines dropped. Base and tip are equal, and the test file's tip equals base minus the two title tags. TypeScript's printer is unavailable because the installed `typescript` 7.0.2 exposes no compiler API. | 1 | `marker-single-definition.test.ts:141`; `tokens.test.ts`'s comment regex; architect's controls on scratch copies; tip digest reproduced at Gate 2 |
| Can T1 and T2 run at once? | Yes. Neither runs a build, and the suite and typecheck are T3's alone. | 1 | `package.json` scripts `test`, `typecheck` |
| How are the suite and typecheck run? | `npm --prefix <worktree> test` and `npm --prefix <worktree> run typecheck`, never `npx vitest`. At base: 203 files, 3369 tests, exit 0; typecheck exit 0. | 1 | `.sir/lessons.md` 2026-11-12 and 2026-11-13 entries on `npm --prefix`; probe at session setup |

## Contracts

None. The three tasks share no interface, only disjoint files, so `contracts/` is empty.

## Open questions

None.
