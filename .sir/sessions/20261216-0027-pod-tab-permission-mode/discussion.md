# Pod tab permission mode

Show every Pod's permission mode on its tab at a glance, not only bypass. Source: `.sir/backlog.md`
line 35, appended by 20261215-1929-permission-mode-from-cli.

## Context

- PR mode · gh ready. `preflight` found no `CLAUDE.md` or auto-memory line that overrides the closeout.
- At base `5d8b08e`, `src/renderer/src/pods/PodTab.tsx` renders exactly one mode mark: the bypass
  chip, gated on `pod.permissionMode === 'bypassPermissions'` (`PodTab.tsx:86`), rendered at
  `PodTab.tsx:185-195` with `TEST_IDS.podTabBypassBadge` (`'pod-tab-bypass'`,
  `renderer-view.ts:457`), class `.bypassBadge` (`PodBar.module.css:200-215`, its visible `BYPASS`
  text supplied by `::before`), and `BYPASS_PERMISSIONS_WARNING` as both `aria-label` and
  `srOnly` text.
- `PermissionMode` is the SDK's union (`src/shared/contracts/events.ts:154`), six members at
  `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts:2193`: `default`, `acceptEdits`,
  `bypassPermissions`, `plan`, `dontAsk`, `auto`.
- `PERMISSION_MODE_OPTIONS` (`renderer-view.ts:190-217`) already gives each mode a `label`:
  `Ask each time`, `Auto-accept edits`, `Plan only`, `Deny unless pre-approved`, `Auto mode`,
  `Bypass permissions`. Its exhaustiveness is checked by the `EVERY_PERMISSION_MODE` record in
  `src/renderer/src/__tests__/wording.e2e.test.tsx`, per its docblock at `renderer-view.ts:182-188`.
- The mode already follows the CLI through `push:podPermissionMode` (20261215-1929), and
  `src/renderer/src/__tests__/pod-permission-mode.e2e.test.tsx:44-63` pins the bypass chip
  appearing and disappearing on that push. This work is renderer-only.
- Guards the change must keep green, found at discuss:
  - `src/renderer/src/transcript/test-ids.test.tsx:83` asserts `Object.keys(TEST_IDS)` equals an
    exact ordered list; a new key must be added there in the same position.
  - `src/renderer/src/pods/PodBar.styles.test.ts` scans `PodBar.module.css` and pins claims made
    in the stylesheet's own header docblock (its docblock at `:314-319`, the `.bypassBadge`
    `letter-spacing` check at `:535`). A new rule must keep that header's claims true.
  - `src/renderer/src/__tests__/wording.e2e.test.tsx:200-204` asserts the bypass chip's
    `aria-label` and `textContent` are `BYPASS_PERMISSIONS_WARNING` verbatim.
- Lessons that bear on this work: line 59 (a `*.module.css` import is a Proxy under vitest, so a
  class-absence assertion needs a positive control on the same key, and quote that lesson whole
  in any brief); lines 68 and 77 (census a rule's wording across the tree before fixing the file
  list: comments that say the tab shows only bypass, or that the bypass chip is the tab's only
  mode mark, must be found by grep, not by reading the files above).

## Decisions

- Track: **Standard** (Gate 1). It adds a member to the frozen `TEST_IDS` contract in
  `renderer-view.ts` and per-mode copy across seven files.
- E1, answered at Gate 1: a non-bypass mode is shown as **a short word chip per mode, in the
  shape of the existing BYPASS chip** — not a colour on the tab or its border, and not both.
  Reason given on the card: colour is never the only carrier in this app (`PodTab.tsx:206-208`).
- Defaults the user let stand at Gate 1:
  - `default` ("Ask each time") shows **no chip**: it is the baseline.
  - The bypass chip is **unchanged**: id `pod-tab-bypass`, `BYPASS` text, red, and
    `BYPASS_PERMISSIONS_WARNING` as its accessible name.
  - Each other mode's chip takes its **accessible name from its `label` in
    `PERMISSION_MODE_OPTIONS`**, so the tab and the New Pod dialog name a mode the same way.
  - The chip is **characters, not SVG**, per the glyph convention at `PodTab.tsx:10-17`.
- Left to the spec phase: the visible word for each of `acceptEdits`, `plan`, `dontAsk` and
  `auto`; the new test id's key and string (it must not collide with `pod-tab:`,
  `pod-tab-permission:`, `pod-tab-bypass:` or `pod-tab-delete`); the chip's neutral colour tokens;
  and whether the per-mode copy is a `Record<PermissionMode, …>` (exhaustive at compile time) in
  `renderer-view.ts`.
- Surface named at Gate 1 (seven files): `src/renderer/src/pods/PodTab.tsx`,
  `src/renderer/src/pods/PodBar.module.css`, `src/renderer/src/contracts/renderer-view.ts`,
  `src/renderer/src/transcript/test-ids.test.tsx`, `src/renderer/src/pods/PodBar.test.tsx`,
  `src/renderer/src/pods/PodBar.styles.test.ts`,
  `src/renderer/src/__tests__/pod-permission-mode.e2e.test.tsx`. Comments elsewhere found by the
  census above join it.
- One human check: in the real app, give Pods different modes and look at the tab bar. Predicted:
  `default` tabs unchanged; each other mode shows its own word chip; bypass keeps its red BYPASS
  chip.
