# Pod tab permission mode

Every Pod tab shows its permission mode at a glance: a short word chip for each mode other than
`default`, beside the unchanged red BYPASS chip.

## Context

At base `5d8b08e` a Pod tab carries exactly one permission-mode mark: the bypass chip, rendered
when `pod.permissionMode === 'bypassPermissions'` (`src/renderer/src/pods/PodTab.tsx:86`,
`:185-195`), with id `pod-tab-bypass:<podId>`, class `.bypassBadge`
(`src/renderer/src/pods/PodBar.module.css:200-215`, its visible `BYPASS` supplied by `::before`)
and `BYPASS_PERMISSIONS_WARNING` as both `aria-label` and `srOnly` text. A Pod in `acceptEdits`,
`plan`, `dontAsk` or `auto` looks exactly like a Pod in `default`. The mode already follows the
CLI through the `podPermissionMode` push (merged in PR #39), so the tab can show the live mode with
no change outside the renderer. The backlog row (`.sir/backlog.md`, appended by
20261215-1929-permission-mode-from-cli) asks for this; Gate 1 settled the shape as a word chip per
mode in the shape of the BYPASS chip (E1).

## Definition of done

1. A Pod tab whose `permissionMode` is `acceptEdits`, `plan`, `dontAsk` or `auto` renders exactly
   one mode chip, `data-testid` `pod-tab-mode:<podId>`, inside the tab button, whose visible word
   is `EDITS`, `PLAN`, `DENY` or `AUTO` respectively (decided at Gate 2, D1), and whose accessible
   name (`aria-label`) is that mode's `label` in `PERMISSION_MODE_OPTIONS`, verbatim.
2. A Pod tab in `default` renders no mode chip and no bypass chip.
3. A Pod tab in `bypassPermissions` renders the bypass chip exactly as at base (id
   `pod-tab-bypass:<podId>`, class `.bypassBadge`, `aria-label` and `textContent` equal to
   `BYPASS_PERMISSIONS_WARNING`) and no mode chip.
4. The visible words are declared once, in `src/renderer/src/contracts/renderer-view.ts`, in an
   object annotated `Record<PermissionMode, …>`, so a mode added to or removed from the SDK union
   stops the renderer compiling until the table is updated.
5. `TEST_IDS` gains one key for the mode chip, `podTabModeBadge: 'pod-tab-mode'`, placed directly
   after `podTabBypassBadge`, and the exact ordered key list in
   `src/renderer/src/transcript/test-ids.test.tsx` holds it in that position.
6. The chip is drawn in characters, not SVG. Its stylesheet rule in `PodBar.module.css` uses
   tokens only: a hairline border in `--oc-border-strong`, no fill, `--oc-fg-primary` text, and
   the BYPASS chip's size, weight and tracking. The stylesheet's header docblock stays true of
   the sheet, and `PodBar.styles.test.ts` passes.
7. The chip follows the CLI. Through the workspace store, a `podPermissionMode` push from
   `default` to `plan` brings up the `PLAN` chip, a push from `plan` to `default` takes it down
   while the tab stays, and a push from `plan` to `bypassPermissions` replaces the mode chip with
   the bypass chip.
8. Prose the change makes false or incomplete is reworded: the test title "shows no bypass
   badge for the other three modes" (`PodBar.test.tsx:125`), which covers three of five
   non-bypass modes; the `describe` title "the status dot is the only mark on a Pod tab"
   (`PodTab.test.tsx:256`); and the docblocks that describe the bypass chip as the tab's mode
   mark (`store.ts:627`, `PodTab.tsx:12` and `:29`, and the header and `describe` title of
   `pod-permission-mode.e2e.test.tsx`).
9. `npm --prefix <worktree> run typecheck` exits 0 and `npm --prefix <worktree> test` passes
   every file.
10. Human check H1. In the real app, make Pods in `default`, `acceptEdits`, `plan` and
    `dontAsk` (and `auto` where the New Pod dialog offers it) and one in `bypassPermissions`,
    then look at the tab bar. Predicted: the `default` tab looks as it does today; each of the
    others shows its own word chip after the title, in the BYPASS chip's size and outline but
    neutral rather than red; the bypass tab keeps its red BYPASS chip and shows no second chip.
    Hovering a word chip shows the mode's dialog label as a tooltip.
11. The backlog row this session closes is removed from `.sir/backlog.md`: the row appended by
    20261215-1929-permission-mode-from-cli that opens "Show every Pod's permission mode on its
    tab at a glance, not only bypass". The design-doc row under *Not in scope* is appended in the
    same edit. These are the only rows this item removes or adds; other Gate 3 carries are
    Gate 3's.

## Scope

Renderer only: the tab component, its stylesheet, the view contract's copy table and test id,
and the tests and docblocks that describe the tab's mode mark.

### Not in scope

- Changing the bypass chip, its copy, or `BYPASS_PERMISSIONS_WARNING`. Held by T2-9 (both
  bypass sites hashed) and T2-34.
- Colour on the tab or its border as a mode carrier (E1 chose the chip alone). Held by T2-34:
  the stylesheet change only adds the `.modeBadge` rule.
- Any change in main, the preload bridge or the push channels. Held by ownership: every task
  owns only files under `src/renderer/src`, and Gate 3's change surface shows it.
- The design doc's three-mode description, `docs/superpowers/specs/2026-08-18-orcastrate-design.md:119-125`
  ("restricted by Orcastrate to `default` | `plan` | `bypassPermissions`", "a persistent warning
  badge"). It was stale before this session, since the dialog offers six modes, and is outside
  the renderer. Carried to `.sir/backlog.md` by DoD 11.

## Assumptions

| Question | Answer | Rung | Evidence |
|---|---|---|---|
| Does `default` get a chip? | No. It is the baseline; a chip on every ordinary tab is noise. | 4 | Gate 1 default, `discussion.md` Decisions |
| What is the chip's accessible name? | The mode's `label` in `PERMISSION_MODE_OPTIONS`, so the tab and the New Pod dialog name a mode alike. | 1 | `renderer-view.ts:190-217`; Gate 1 default |
| Where does the visible word render? | As `aria-hidden` text in the JSX, not from a stylesheet `::before`, so jsdom can assert it and the copy lives in the typed table. | 1 | `PodTab.tsx:215-217` (the `×` glyph rendered as `aria-hidden` text) |
| What test id does the chip carry? | `pod-tab-mode:<podId>`. It collides with none of `pod-tab:`, `pod-tab-permission:`, `pod-tab-bypass:`, `pod-tab-delete:`, nor the retired `pod-tab-open:`, `pod-tab-stop:`, `pod-tab-fork` prefixes that tests assert absent. | 1 | `git grep -n "pod-tab"` over `src`: `PodTab.test.tsx:125-126,150,167`, `pod-open.e2e.test.tsx:147-148`, `test-fixtures.ts:52` |
| Which colour tokens? | Hairline border in `--oc-border-strong`, no fill, `--oc-fg-primary` text. Neutral beside the red bypass chip; the word, not the colour, carries the mode. | 4 | `renderer-theme.ts:45-61` (the token set); `PodBar.module.css:200-227` (`.bypassBadge`, `.unread`) |
| Is the copy table exhaustive at compile time? | Yes: annotated `Record<PermissionMode, …>`, as `EVERY_PERMISSION_MODE` is. | 1 | `wording.e2e.test.tsx:78-85` |
| Can the human check reach `auto`? | Only where main reports auto mode as supported; the dialog hides it otherwise. | 1 | `NewPodDialog.tsx:66-67` |
| How is the work split, and does anything need ordering for builds? | Two tasks in a strict chain: T1 declares the copy table and test id in `renderer-view.ts`, T2 consumes them. Nothing can run concurrently, so there is nothing to order for builds. | 1 | `manifest.json` `dependsOn`; `package.json:16-19` (`tsc --noEmit`, `vitest run`, no shared output tree) |
| Can one task's injected defect be read by another? | No. T1 injects only into `renderer-view.ts` and T2 only into `PodTab.tsx` and `PodBar.module.css`, each inside its own run, and no peer runs alongside either. | 1 | `manifest.json` T1-3, T1-4, T2-5, T2-7, T2-8, T2-12, T2-16, T2-17 |
| Does the chip carry an `srOnly` child like the bypass chip? | No. Its accessible name is the `aria-label` on a `role="img"` span, so its `textContent` is exactly the word. The bypass chip needs `srOnly` only because its word is drawn by `::before`. | 1 | `PodTab.tsx:185-195`; `contracts/C1-mode-chip.md` §3 |
| Do the new stylesheet declarations face scanners? | Yes: the border-width scan and the header docblock's claims in `PodBar.styles.test.ts:312-539`, and the repo's length-literal scanners. Tokens only. | 1 | `PodBar.styles.test.ts:517-538`; `.sir/lessons.md` (2026-12-14 line) |

## Contracts

- `contracts/C1-mode-chip.md` (drafted by `sir-architect`).

## Open questions

None. Gate 2 settled the visible words (D1), kept the stylesheet header unedited (D2), kept H1
as a Gate 3 human check (D3), and gave the backlog edit to the orchestrator (D4).
