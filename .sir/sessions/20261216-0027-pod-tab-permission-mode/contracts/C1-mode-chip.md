<!-- frozen: 20261216-0027-pod-tab-permission-mode, Gate 2 -->
# C1 — the Pod tab's permission-mode chip

Boundary between **T1** (owns `src/renderer/src/contracts/renderer-view.ts`, the declarations) and
**T2** (owns `src/renderer/src/pods/PodTab.tsx`, `PodBar.module.css` and the tests, the consumer).
§1 and §2 are the operations that cross the boundary. §3 and §4 are requirements on T2 alone,
recorded here so Gate 2 signs them; no other task consumes them.

Markdown, because the boundary is two TypeScript declarations plus a DOM and stylesheet shape that
has no interface form of its own. Nothing below is implementation: §1 and §2 are the declarations
T1 writes, verbatim in type and value; §3 and §4 are tables, not code.

## §1 `POD_TAB_MODE_WORD` — the visible words (the ONE place they are written)

Declared and exported by T1 in `src/renderer/src/contracts/renderer-view.ts`, in the permission-mode
section (after `PERMISSION_MODE_OPTIONS`). Consumers import it from that file; no other file
declares a word.

```ts
export const POD_TAB_MODE_WORD: Record<PermissionMode, string | null>;
```

| key | value |
|---|---|
| `default` | `null` |
| `acceptEdits` | `'EDITS'` |
| `plan` | `'PLAN'` |
| `dontAsk` | `'DENY'` |
| `auto` | `'AUTO'` |
| `bypassPermissions` | `null` |

The four strings were decided at Gate 2 (D1). They are written here, in T1's table criterion
(T1-2) and in spec DoD 1, and nowhere else in the frozen set.

- **Type.** The annotation is exactly `Record<PermissionMode, string | null>` (no `Readonly<>`
  wrapper, no `as const`, no `satisfies`), on an object literal, as `EVERY_PERMISSION_MODE` is in
  `wording.e2e.test.tsx:78`. `PermissionMode` is the import already at `renderer-view.ts:23`.
- **Nullability.** `null` means *this mode shows no mode chip*. `default` is null because it is the
  baseline; `bypassPermissions` is null because it keeps its own chip (`TEST_IDS.podTabBypassBadge`),
  unchanged. A non-null value is a non-empty string of capital letters.
- **Exhaustiveness (the guarantee consumers rely on).** A `PermissionMode` member with no key fails
  `tsc` with TS2741 at this declaration; a key the union does not hold fails with TS2353. Measured
  at authorship on a scratch copy of the declaration with `--strict --noUncheckedIndexedAccess`.
- **Indexing.** `POD_TAB_MODE_WORD[mode]` for `mode: PermissionMode` is typed `string | null`,
  never `| undefined`, under `noUncheckedIndexedAccess` (keys are a finite literal union; measured
  in the same scratch compile). No guard is needed on the index.
- **Errors.** None at runtime. Every failure is a compile error, as above.

## §2 `TEST_IDS.podTabModeBadge`

T1 adds one key to the frozen `TEST_IDS` object in `renderer-view.ts`:

```ts
podTabModeBadge: 'pod-tab-mode',
```

- **Position.** Immediately after `podTabBypassBadge: 'pod-tab-bypass',` in key order, so
  `Object.keys(TEST_IDS)` holds `'podTabBypassBadge', 'podTabModeBadge', 'newPodButton'` in that
  sequence. A doc comment above the key is allowed and does not change key order.
- **Usage.** Suffixed with the Pod id: `pod-tab-mode:<podId>`, through `testId()` from
  `shell/contract-runtime`, as every other Pod-tab id is.
- **Collisions.** `pod-tab-mode:` is anchored on its own colon and is not a prefix of, nor prefixed
  by, `pod-tab:`, `pod-tab-permission:`, `pod-tab-bypass:`, `pod-tab-delete:`, or the retired
  `pod-tab-open:`, `pod-tab-stop:`, `pod-tab-fork`. `new-pod-mode:` (the dialog's option id) shares
  no prefix with it.

## §3 The chip's markup (T2, `PodTab.tsx`)

Rendered **inside the tab `<button>`** (the element carrying `pod-tab:<podId>`), directly after the
bypass chip's slot and before the unread count, **if and only if**
`POD_TAB_MODE_WORD[pod.permissionMode] !== null`. The table is the only gate: no second list of
modes in the component.

Outer element: `<span>`

| attribute | value |
|---|---|
| `role` | `"img"` |
| `aria-label` | the `label` of the `PERMISSION_MODE_OPTIONS` entry whose `mode` is `pod.permissionMode`, read from that array at render; no copy of any label string in `PodTab.tsx` |
| `title` | the same label |
| `className` | `styles.modeBadge` and nothing else |
| `data-testid` | `testId(TEST_IDS.podTabModeBadge, pod.id)` |

Its one child: `<span aria-hidden="true">` whose text is `POD_TAB_MODE_WORD[pod.permissionMode]`.

- **No `srOnly` child.** The accessible name is the `aria-label` on a `role="img"` element, so the
  chip's `textContent` is exactly the word. (The bypass chip carries an `srOnly` copy because its
  word is drawn by `::before` and its `textContent` is pinned to `BYPASS_PERMISSIONS_WARNING`; the
  mode chip has neither constraint.)
- **No `data-icon`, no `data-mode`, no SVG.** The word is characters, per the glyph convention in
  `PodTab.tsx:10-17`.
- **Error case.** A chip mode with no `PERMISSION_MODE_OPTIONS` entry is a defect (`wording.e2e`
  asserts the array covers the union). The lookup narrows its `undefined` with a guard that throws
  `Error` whose message names the missing mode; never `!`, never `as` (frontend discipline,
  *Indexed access under `noUncheckedIndexedAccess`*). The path cannot be reached from a valid
  `PermissionMode` and is not tested.
- **Bypass chip.** The `{bypass ? ( … ) : null}` block at `PodTab.tsx:185-195` is unchanged, byte
  for byte. The two chips are mutually exclusive because the table maps `bypassPermissions` to
  `null`.

## §4 The stylesheet rule (T2, `PodBar.module.css`)

One new rule, selector exactly `.modeBadge` (its own rule, NOT a selector list shared with
`.bypassBadge`: `PodBar.styles.test.ts:534-537` finds `.bypassBadge` by exact selector), placed
directly after `.bypassBadge::before`. Declarations, in this order:

| property | value |
|---|---|
| `display` | `inline-flex` |
| `align-items` | `center` |
| `padding-inline` | `var(--oc-space-1)` |
| `border` | `var(--oc-border-hairline) solid var(--oc-border-strong)` |
| `border-radius` | `var(--oc-radius-sm)` |
| `background` | `transparent` |
| `color` | `var(--oc-fg-primary)` |
| `font-size` | `var(--oc-text-xs)` |
| `font-weight` | `var(--oc-weight-bold)` |
| `letter-spacing` | `var(--oc-tracking-wide)` |

- No `::before`, no `content`, no other rule whose selector names `.modeBadge`.
- Every value is a token or a keyword: no bare length, no colour literal. The sheet's header
  docblock (`PodBar.module.css:1-8`) stays true without edit — the border is hairline, and the
  bare-length declarations stay exactly the two `box-shadow`s — and T2 does not edit it.
- A comment above the rule may explain it; it cites no session, task id or `.sir/` path.
