sir-sdlc 1.0.62 — Gate 3 report — Small

## 1. Decisions needed

**D1 (E1):** C1 says `auto` is left out of the New Pod dialog "when the selected model does not support it", but the dialog has no model selector: it hides `auto` only while the renderer's copy of main's auto-mode flag is false, a flag set from the most recent Pod session to report auto-mode support (`NewPodDialog.tsx:66-69`, `pod-manager.ts:837-844`, `ipc.ts:397-402`). No true bullet can meet C1's letter. Amend C1's `auto` clause?

- **Amend C1** ← *recommended*: reword its `auto` clause to "left out while the flag the dialog holds says the most recent Pod session's model lacks auto mode". The premise was false when the criterion was written, and the re-review found the bullet met under this reading.
- **Keep C1 as written**: record C1 as not met, with the reason. Honest about the miss, but it leaves a criterion that is false of the code in the session record.

## 2. Acceptance criteria

Verdicts are the re-review's, after revision round 1. Two round-1 verdicts were superseded by it; they are listed after the criteria.

- **C1** · not met as written; met under D1's amended reading · reviewer-reproduced: the bullet names all six modes and says the dialog offers every `PERMISSION_MODE_OPTIONS` entry (doc :119-122); the stale-phrase grep printed 0 on the working tree and 3 at 6bd8295; it cannot say "the selected model" truthfully, since `NewPodDialog.tsx` has no model field (its form is title, cwd, mode and env, :190-300), and doc :124-127 states the flag-based condition instead.
- **C2** · met: `canSubmit` requires `bypassConfirmed` when the danger option is selected (`NewPodDialog.tsx:131-135`); the BYPASS chip is `.bypassBadge` in `--oc-danger` with `::before` content `'BYPASS'` (`PodBar.module.css:200-215`); `POD_TAB_MODE_WORD` gives EDITS/PLAN/DENY/AUTO and null for `default` (`renderer-view.ts:233-240`); no colour is named for the word chips.
- **C3** · met: the SDK's `PermissionMode` has the same six members, aliased at `events.ts:154`; `manual` is cited to `protocol-findings.md:164` (row 2) and appears only as the CLI-also-accepts clause; the bullet cites no `node_modules` path or line.
- **C4** · met: each claim checked at its source; the offered set equals the union (`renderer-view.ts:190-217`); `auto` is hidden only on `false` (`NewPodDialog.tsx:66-69`); the dialog's value is the renderer store's (`workspace-provider.tsx:153`, `PodsChrome.tsx:51`, `:237`), starting `null` (`store.ts:281`) and set only by the push (`store.ts:367`, `:618-621`), which main sends only on change (`pod-manager.ts:837-844`, `ipc.ts:397-402`).
- **C5** · met · reviewer-reproduced: `git diff -U0 6bd8295` is one hunk, `@@ -119,7 +119,15 @@`, replacing exactly the old bullet; `git diff --stat 6bd8295` lists only the design doc; `git status --porcelain --untracked-files=all` shows only it and this session's `session.json`.
- **C6** · met · reviewer-reproduced: the widest line of :119-133 is 80 with `\r` stripped; every continuation line starts with two spaces; the id and path predicate counted 0 on the bullet and 1 on the positive control at :110-118.

Superseded by revision round 1, in the round-1 reviewer's words:

- **C1** (round 1) · not met: "The bullet does not say what C1 requires about `auto` ("left out when the selected model does not support it"). That premise is false in the tree."
- **C4** (round 1) · not met: "the claim at lines 124-126, "The dialog leaves `auto` out while main's cached auto-mode flag is false", is false after a renderer reload (blocking finding B1)."

## 3. What ran

- **T1** · sir-frontend-engineer, then sir-reviewer · frontend · opus / opus · 2 reviews · 1 revision round · rewrote the `permissionMode` bullet of `docs/superpowers/specs/2026-08-18-orcastrate-design.md`
- **Revision round 1**: B1 (blocking, correctness risk, C4) — the `auto` sentence said the dialog hides `auto` "while main's cached auto-mode flag is false", but the dialog reads the renderer's copy, which is `null` after a reload until main's value next changes. The re-dispatched implementer reworded only that sentence; the re-review found no blocking finding.
- **Change surface**: nothing is committed yet. `git diff --stat HEAD -- docs/superpowers/specs/2026-08-18-orcastrate-design.md` reports 1 file changed, 15 insertions and 7 deletions; `git status --short --` on the same path shows it modified and no new file. The full diff is `git diff HEAD -- docs/superpowers/specs/2026-08-18-orcastrate-design.md`. The branch is `docs/design-doc-permission-modes`; GitHub performs the merge after this gate, so there is no local merged-tree comparison.
- No build or test command ran: the change is one Markdown paragraph and touches no code.

## 4. Advisory findings

Contract gaps: 1

- `src/renderer/src/pods/NewPodDialog.tsx:43`, `src/renderer/src/state/store.ts:613`: the comments call the dialog's `autoModeSupported` prop and the store's value "main's cached auto-mode flag", but the value is the renderer's push-fed copy, which can be `null` while main's cache is `false` (`ipc.ts:400-402`). This wording led round 1 into B1. The same phrase also appears at `failure-paths.e2e.test.tsx:570`, `auto-mode-support.test.tsx:4` and `stub-api.ts:493`, where it describes what the push carries.

Session conduct: 1

- T1's implementer reported the design doc as LF in both rounds, and said the brief was wrong to call it CRLF; `git ls-files --eol` shows `i/lf w/crlf`, and the diff is confined to the bullet. It does not affect the deliverable.

Cosmetics: 1

- `docs/superpowers/specs/2026-08-18-orcastrate-design.md:123`: the pointer "`docs/protocol-findings.md`, finding 2" names row 2 of the corrections table (`protocol-findings.md:164`), but that file also has an "Open question 2" (:89) and a numbered item "2." (:103). C3 used the same wording.
