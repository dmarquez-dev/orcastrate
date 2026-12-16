# Mode chip colours

Each permission-mode chip on a Pod tab is drawn in its own colour token, by what its mode means.
The word stays the primary carrier and the chip keeps its outline shape.

## Context

At base `5ae9c3b` every mode chip is neutral. `.modeBadge` (`src/renderer/src/pods/PodBar.module.css:224-235`)
draws a `--oc-border-strong` hairline outline with `--oc-fg-primary` text on a transparent ground.
Its docblock (`:217-223`) says "the word, not a hue, says which mode it is".
`PodBar.styles.test.ts:541-584` pins that neutral rule.
The chip is rendered in `PodTab.tsx:227-236`, gated by `POD_TAB_MODE_WORD`: `acceptEdits` EDITS,
`plan` PLAN, `dontAsk` DENY, `auto` AUTO.
`default` and `bypassPermissions` show no mode chip; bypass keeps its own red `.bypassBadge`.
This session closes the backlog row asked at the previous session's H1 ("Colour-code the Pod tab's
mode chips").
Gate 1 settled the hues:
- acceptEdits violet, plan teal and auto amber, following the bundled Claude Code CLI's per-mode
  table;
- dontAsk a cool indigo, because the bypass chip stays the only red one (E1).

## Definition of done

1. `tokens.css` declares four `--oc-mode-*` tokens at the values `contracts/mode-tokens.ts` freezes:
   `--oc-mode-accept-edits #d49cf5`, `--oc-mode-plan #4fd1c5`, `--oc-mode-dont-ask #aab4f2` and
   `--oc-mode-auto #f2cc7a`. `TOKENS` gains the four matching keys as an additions-only amendment,
   and no existing line of either file changes.
2. Each mode token clears a WCAG 2.x contrast of 4.5:1 against `--oc-bg-raised`, `--oc-bg-hover` and
   `--oc-bg-selected`, the resting, hovered and active tab surfaces. A test asserts this by computing
   the ratios from `tokens.css`.
3. The measured figures are recorded beside the tokens in `tokens.css`, and a test asserts them:
   - twelve contrast figures, the lowest 5.375 (`accept-edits` on `--oc-bg-selected`);
   - three separations: DENY against `--oc-status-running`, AUTO against `--oc-status-waiting`, and
     EDITS against `--oc-status-orphaned`.
4. The four mode values differ from each other, from `--oc-danger` and `--oc-danger-bg`, and from
   every `--oc-status-*`.
5. The `--oc-mode-*` family is exactly the set of modes that `POD_TAB_MODE_WORD` gives a word.
6. The mode chip carries `data-mode` equal to the Pod's `PermissionMode` string, and it is the only
   element in the tab button that carries one.
7. Each worded mode's outline and word are drawn in its own token. The rule is
   `.modeBadge[data-mode='<mode>']`, declaring `border-color` and `color`.
8. There is exactly one per-mode rule per worded mode and none for `default` or `bypassPermissions`.
   Each per-mode rule declares only `border-color` and `color`.
9. The four per-mode rules name four different tokens, and no rule naming `.modeBadge` references
   `--oc-danger` or `--oc-danger-bg`.
10. The chip keeps its shape: a hairline outline on a transparent ground, in the bypass chip's font
    size, weight and tracking.
11. The chip's word, accessible name, `title`, `role` and class are unchanged.
12. The bypass chip is unchanged, and a new test pins its colours.
13. The prose that called the chip neutral is rewritten: the `.modeBadge` docblock, the
    `PodBar.styles.test.ts` describe title, and the `PodTab.tsx` chip comment.
14. No shipped line cites a session, a task id or a `.sir/` path.
15. `npm --prefix <worktree> run typecheck` exits 0, and `npm --prefix <worktree> test` passes every
    file: 207, which is base's 206 plus `mode-tokens.test.ts`.
16. Human check H1, in the real app.
    - Setup: launch `npm --prefix <worktree> run dev`. This opens the real profile, so the Pods
      created are real rows; delete them afterwards. With the New Pod dialog, make four Pods in a
      throwaway folder, in `acceptEdits`, `plan`, `dontAsk` and `auto`. The dialog offers `auto`
      unless the renderer's auto-mode flag is `false`, and the flag is unknown after a fresh start.
      If a tab is dimmed because its Pod is closed, press Start in its composer.
    - Observe each chip three ways: on the active tab, on a resting tab (another tab selected,
      pointer away), and on a hovered tab (pointer over a non-active tab).
    - Predicted: EDITS violet, PLAN teal, DENY a pale indigo, AUTO a pale amber. On every chip the
      word and the outline share one hue. None of the four is red; the bypass tab keeps its red
      BYPASS chip. DENY reads apart from the blue running dot on its own tab. The chip's size and
      outline weight are as today. A dimmed closed tab is not a fail (D1).
17. Gate 3's backlog edit removes the row this session closes: the row appended by
    20261216-0027-pod-tab-permission-mode that opens "Colour-code the Pod tab's mode chips". This
    is the only row this item removes; other Gate 3 carries are Gate 3's.

## Scope

Renderer only:
- the token family, in `tokens.css` and `TOKENS`;
- a new token test, `mode-tokens.test.ts`;
- the chip's `data-mode` attribute in `PodTab.tsx`;
- the per-mode rules and docblock in `PodBar.module.css`;
- the tests in `PodBar.styles.test.ts` and `PodBar.test.tsx`.

### Not in scope

- Changing the bypass chip, its copy or its colours. DoD 12 holds it: T2 C10 pins it, and the
  reviewer finds no changed line in its rules.
- Colour on the tab or its border as a mode carrier. T2 C7 holds it: each per-mode rule declares
  only `border-color` and `color`.
- The closed-tab dimming (`.tabClosed`, `opacity: 0.65`). This session neither changes it nor
  exempts the chip from it (D1).
- The design doc (`docs/superpowers/specs/2026-08-18-orcastrate-design.md:131-133`). It names no
  colour for the four word chips, so it stays true.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Which hex value does each mode get? | `accept-edits #d49cf5` (violet), `plan #4fd1c5` (teal), `dont-ask #aab4f2` (cool indigo), `auto #f2cc7a` (amber). DENY is indigo rather than slate, because a low-chroma slate sits beside the `--oc-fg-muted` title colour | judgment, measured | Architect's scratch derivation, re-measured by the orchestrator: every one of the twelve contrast figures and three separations reproduced to the last decimal |
| What are the tokens named? | `--oc-mode-` plus the `PermissionMode` string in kebab-case | repo | `--oc-status-*` is named after its union's members (`tokens.css:72-117`) |
| What value does `data-mode` carry? | The `PermissionMode` string unchanged, set on the chip only | repo | `data-status={status}` on the status dot and the `.statusDot[data-status='…']` rules (`PodBar.module.css:143-172`) |
| How does a per-mode rule apply the hue? | It names its token in both `border-color` and `color`. No local custom property and no `currentColor` | repo | `.bypassBadge` names `--oc-danger` twice (`PodBar.module.css:204,207`); `hygiene.test.ts` says no `*.module.css` declares a custom property (`:22-24` and three more places) |
| Is the contrast floor described or asserted? | Asserted by a test that computes it from `tokens.css`, which first checks its own instruments against known figures | repo | `PodBar.styles.test.ts` already enforces its stylesheet's docblock claims with tests (`:360-539`); no luminance helper exists under `src/` today |
| How is separation from a neighbour measured? | The WCAG pair ratio, as `tokens.css:88-92` already uses, plus the OKLCH hue difference, because the WCAG ratio measures lightness only | repo, judgment | `tokens.css:88-117` |
| Does the 4.5:1 floor hold on a closed tab? | No, and it is not required to (Gate 2, D1). The floor is for open tabs. A closed tab is drawn at `opacity: 0.65`, so with the chip composited at 0.65 over each surface, EDITS, PLAN and DENY measure about 3.2 to 4.3 on every surface, and AUTO about 4.1 to 5.0. Today's neutral chip measures 5.0 to 6.2 and the `--oc-fg-muted` title 2.8 to 3.3 | repo, measured | `.tabClosed` (`PodBar.module.css:100-102`): "Dimmed, and said in words for anyone who cannot see the dimming"; orchestrator re-measure, matching the architect's to within 0.02 |
| Must the design doc change? | No. Lines 131-133 say the four modes "each show a word chip" and name no colour | repo | `docs/superpowers/specs/2026-08-18-orcastrate-design.md:131-133` |
| Can the two tasks' builds run at once? | It does not arise: T2 depends on T1, because its CSS names tokens only T1 defines | repo | `package.json` `typecheck` emits nothing; `manifest.json` `dependsOn` |

## Contracts

- [`contracts/mode-tokens.ts`](contracts/mode-tokens.ts): the token names, the mode-to-token map,
  the frozen values, the contrast floor, the twelve contrast and three separation figures, and how
  they are measured.

## Open questions

None. Gate 2 settled its three decisions before the freeze:
- D1: the floor is for open tabs.
- D2: the contract keeps its records.
- D3: H1 is a Gate 3 human check, and the backlog edit is the orchestrator's.
