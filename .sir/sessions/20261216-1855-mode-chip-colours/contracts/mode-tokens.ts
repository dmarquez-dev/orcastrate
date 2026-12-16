// frozen: 20261216-1855-mode-chip-colours, Gate 2

/**
 * CONTRACT — the `--oc-mode-*` colour token family, one token per permission
 * mode that shows a word chip on a Pod tab.
 *
 * BETWEEN: T1 defines the tokens; T2 consumes them in the mode chip's
 * stylesheet and tests.
 *
 * SOURCE-TREE OWNERS (both T1's). The declarations a consumer reaches are:
 *   - the four `TOKENS` keys in `src/renderer/src/contracts/renderer-theme.ts`,
 *     added after `warning` as an additions-only amendment;
 *   - the four `:root` declarations in `src/renderer/src/styles/tokens.css`.
 * T2 reaches a token only as `var(--oc-mode-…)` in `PodBar.module.css` and as a
 * literal name in `PodBar.styles.test.ts`, checked against `TOKENS`. Nothing
 * in this file is imported by the product.
 *
 * WHICH MODES. Exactly the modes whose `POD_TAB_MODE_WORD` entry
 * (`src/renderer/src/contracts/renderer-view.ts`) is not null at the base
 * commit: `acceptEdits` EDITS, `plan` PLAN, `dontAsk` DENY, `auto` AUTO.
 * `default` and `bypassPermissions` have no chip and no token. The bypass chip
 * keeps `--oc-danger` / `--oc-danger-bg` and is the only red chip; no mode
 * token equals either value.
 *
 * TOKEN NAME RULE. `--oc-mode-` followed by the `PermissionMode` string
 * converted from camelCase to kebab-case.
 *
 * ERROR CASES — how a breach surfaces:
 *   - a `--oc-mode-*` name used in a `*.module.css` and absent from `TOKENS`:
 *     that directory's `*.styles.test.ts` "references only tokens that the
 *     frozen TOKENS map names" fails (for the Pod bar, `PodBar.styles.test.ts`);
 *   - a `TOKENS` name with no `tokens.css` declaration, or the reverse:
 *     `src/renderer/src/styles/tokens.test.ts` fails;
 *   - a worded mode with no `--oc-mode-*` declaration, or a declaration for a
 *     mode with no word: T1's `src/renderer/src/styles/mode-tokens.test.ts`
 *     fails its exhaustiveness case;
 *   - a value below the 4.5:1 floor on any of the three tab surfaces, a value
 *     that drifts from `ModeContrastFigures` / `ModeSeparationFigures`, or a
 *     value equal to another mode's, to `--oc-danger`, `--oc-danger-bg` or to
 *     any `--oc-status-*`: `mode-tokens.test.ts` fails.
 *
 * MEASUREMENT. Contrast is the WCAG 2.x contrast ratio over sRGB relative
 * luminance, `(L1 + 0.05) / (L2 + 0.05)`. Hue difference is the absolute
 * difference of OKLCH hue angles in degrees, folded into [0, 180], with OKLab
 * computed from linear sRGB through Ottosson's linear-sRGB-to-LMS matrix, a
 * cube root, and his LMS-to-OKLab matrix; hue is `atan2(b, a)`. Tolerances:
 * a contrast figure holds to within 0.005, a hue figure to within 0.5 degrees.
 * The three tab surfaces are `.tabItem` (`--oc-bg-raised`),
 * `.tabItem:hover` (`--oc-bg-hover`) and `.tabItemActive` (`--oc-bg-selected`)
 * in `src/renderer/src/pods/PodBar.module.css`.
 *
 * REPRODUCED BY, once T1 lands:
 *   npx --prefix <worktree> vitest run --root <worktree> src/renderer/src/styles/mode-tokens.test.ts
 * which computes every figure below from `tokens.css` and asserts it. Before
 * T1 the figures were measured at authorship; that derivation reproduced
 * `tokens.css`'s own recorded figures (`--oc-warning` on `--oc-bg-app` 8.815
 * against the recorded 8.82; `--oc-status-stopped` against `--oc-status-idle`
 * 1.796 against the recorded 1.796) and gave OKLCH hues of 29.2 for `#ff0000`
 * and 264.1 for `#0000ff` before its own figures were trusted.
 */

/** The permission modes that show a word chip. */
export type WordedPermissionMode = 'acceptEdits' | 'plan' | 'dontAsk' | 'auto';

/** The four `TOKENS` entries T1 adds, after `warning`, in this order. */
export interface ModeTokenKeys {
  readonly modeAcceptEdits: '--oc-mode-accept-edits';
  readonly modePlan: '--oc-mode-plan';
  readonly modeDontAsk: '--oc-mode-dont-ask';
  readonly modeAuto: '--oc-mode-auto';
}

/** Which token colours which mode's chip. */
export interface ModeTokenForMode {
  readonly acceptEdits: '--oc-mode-accept-edits';
  readonly plan: '--oc-mode-plan';
  readonly dontAsk: '--oc-mode-dont-ask';
  readonly auto: '--oc-mode-auto';
}

/**
 * The `tokens.css` value of each token, lowercase six-digit hex. Hues follow
 * the Claude Code CLI's per-mode table: `acceptEdits` violet, `plan` teal,
 * `auto` amber; `dontAsk` is a cool indigo (Gate 1 E1), not the CLI's red.
 */
export interface ModeTokenValues {
  readonly '--oc-mode-accept-edits': '#d49cf5';
  readonly '--oc-mode-plan': '#4fd1c5';
  readonly '--oc-mode-dont-ask': '#aab4f2';
  readonly '--oc-mode-auto': '#f2cc7a';
}

/** The floor every token clears on every tab surface. */
export type ModeContrastFloor = 4.5;

/** One token's WCAG 2.x contrast on each tab surface, to three decimals. */
export interface SurfaceContrast<Raised extends number, Hover extends number, Selected extends number> {
  readonly bgRaised: Raised;
  readonly bgHover: Hover;
  readonly bgSelected: Selected;
}

/** Twelve figures; the lowest is 5.375 (`acceptEdits` on `--oc-bg-selected`). */
export interface ModeContrastFigures {
  readonly '--oc-mode-accept-edits': SurfaceContrast<7.13, 6.223, 5.375>;
  readonly '--oc-mode-plan': SurfaceContrast<8.131, 7.096, 6.129>;
  readonly '--oc-mode-dont-ask': SurfaceContrast<7.597, 6.63, 5.727>;
  readonly '--oc-mode-auto': SurfaceContrast<9.889, 8.631, 7.454>;
}

/** A pair's WCAG 2.x contrast (three decimals) and OKLCH hue difference (one decimal, degrees). */
export interface PairSeparation<Wcag extends number, HueDeg extends number> {
  readonly wcagRatio: Wcag;
  readonly oklchHueDifferenceDeg: HueDeg;
}

/**
 * The three neighbours the spec asked to be measured apart.
 *   - DENY against the blue running dot that sits on the same tab.
 *   - AUTO against the filled amber `.permissionBadge` it can sit beside. The
 *     two share a hue family and are kept apart by SHAPE (outline on a
 *     transparent ground versus a filled ground) and by WORD, not by hue.
 *   - EDITS against the violet orphaned lane status, which is drawn in the
 *     lane rail, not on the Pod tab; the pair separates by lightness.
 */
export interface ModeSeparationFigures {
  readonly dontAskVsStatusRunning: PairSeparation<1.315, 24.7>;
  readonly autoVsStatusWaiting: PairSeparation<1.416, 11.3>;
  readonly acceptEditsVsStatusOrphaned: PairSeparation<1.475, 6.9>;
}
