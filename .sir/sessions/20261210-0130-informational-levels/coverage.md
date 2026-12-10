# Coverage

<!-- Definition of done: one row per spec.md item. `Item`, `Covering task`, and
     `Gate 2` are written at Gate 2; `End state` is written at Gate 3.

     Every `|` inside a cell is written `\|` — an evidence cell naming a
     `grep ... | wc -l` otherwise splits the row. After writing, mask every
     `\|` and then check that each data row's field count equals the
     header's: a count that splits on raw bytes counts the escape too and
     rejects a row that renders correctly. -->

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. Value-only shared module declaring the marker, levels and labels once; named in `PERMITTED_SHARED_MODULES` | T1 (C1-C5), T2 (C5) | covered | met: T1 5/5 met; T2 C5 met |
| 2. Displayable banner becomes one marked Matriarch `system` event, `data` new with every CLI field, `raw` unmutated, no lane touched | T2 (C1, C6 R1-R4, C9, C12, C14) | covered | met: T2 C1, C6, C9, C12, C14 met |
| 3. `info`, unknown level or bad content routes as at base, unmarked | T2 (C2, C6 R5 R8, C10, C11) | covered | met: T2 C2, C6, C10, C11 met |
| 4. A CLI line posing as the marker is one `malformed` event; a `_v2` subtype is ordinary | T2 (C3, C6 R6 R7, C13) | covered | met: T2 C3, C6, C13 met |
| 5. Single-definition source-scan guard for the marker | T5 (C1-C6); T3 (C6 P1, the one exempt file) | covered | met: T5 C1-C6 met; T3 C6 met |
| 6. One shared predicate; fourth exemption as one statement; partition and guards untouched; unmarked `info` hidden | T3 (C2, C3, C6 P8-P10, C9) | covered | met: T3 C2, C3, C6, C9 met |
| 7. Predicate semantics: either carrier, exact match, level and content checks, subtype carrier answers | T3 (C1, C6 P2-P7, C10-C14) | covered | met: T3 C1, C6, C10-C14 met |
| 8. Labelled level-styled text row in both modes; text not markup; no `role="alert"`; other `system` rows unchanged | T4 (C4-C14) | covered | met: T4 C4-C14 met |
| 9. `--oc-warning` in `TOKENS` and `tokens.css`, amber, measured contrast at least 4.5:1, nothing else touched | T4 (C1-C3) | covered | met: T4 C1-C3 met |
| 10. Docblocks counting exemptions or refused subtypes name the fourth; census prints none | T2 (C15), T3 (C15), T5 (C7) | covered | met: T2 C15, T3 C15 (amended, A3), T5 C7 met |
| 11. Repo-wide typecheck and suite exit 0 at the last task commit | T5 (C8, C9) | covered | met: T5 C8, C9 met (203 files / 3369 tests, typecheck exit 0) |
| 12. Human check H1: a UserPromptSubmit hook's block reason shows as a styled row | orchestrator | uncovered: orchestrator, a human check performed at Gate 3. The state is produced by a scratch working folder whose `.claude/settings.json` has a blocking UserPromptSubmit hook (Pods load project settings: `settingSources` is never set and the SDK loads every source when it is omitted). The result is the user's observation, recorded in the report | met: human check H1, observed by the user at Gate 3 against `npm --prefix <worktree> run dev` at `5095f0d`: a `Warning` row in amber with the hook's reason and no JSON |
| 13. Backlog row F1 removed | orchestrator | uncovered: orchestrator. The records commit after approval applies it. The approved report shows `pending: applied by the records commit`, and the evidence is that commit's diff of `.sir/backlog.md` | applied after approval: the F1 row is removed from `.sir/backlog.md` in the records commit (`grep -c "F1: render" .sir/backlog.md` printed 0 before it) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
| `INFORMATIONAL_BANNER_SUBTYPE` | T1 | T2 (stamp, refusal), T3 (predicate, fixture) | covered · predicted applied | applied: read by `lane-router.ts:607` (refusal) and `:1153`/`:1159` (stamp), `transcript-filter.ts:455`/`:457` (predicate) · prediction confirmed |
| `INFORMATIONAL_LEVELS` | T1 | T2 (level gate), T3 (predicate) | covered · predicted applied | applied: `lane-router.ts:649` and `transcript-filter.ts:460` find the level in it · prediction confirmed |
| `InformationalLevel` | T1 | T3 (`InformationalBanner.level`, fixture), T4 | covered | called: `TranscriptEventItem.tsx:213`, `transcript-filter.ts:395` |
| `INFORMATIONAL_LEVEL_LABELS` | T1 | T4 (the row's label, a map lookup) | covered · predicted applied | applied: map lookup at `TranscriptEventItem.tsx:220` · prediction confirmed |
| `InformationalBannerPayload` | T1 | T2 (class A payload), T3 (fixture typing) | covered | called: `lane-router.ts:1149` (the builder's return type) |
| Router output classes A-D, reached through the existing `LaneRouter.ingest` | T2 | T3 (predicate and fixture read the stored shape), T4 (row tests) | covered | called (pre-existing): `src/main/pod-manager/pod-manager.ts:1447` calls `session.router.ingest` |
| `informationalBannerOf` | T3 | T4 (`TranscriptEventItem`'s `system` case) | covered · predicted called | called: `TranscriptEventItem.tsx:209` · prediction confirmed |
| `InformationalBanner` | T3 | T4 | covered | called: `transcript-filter.ts:451`, the return type of `informationalBannerOf` (whole-repo search; absent at base) |
| `makeInformationalBannerEvent` (test seam) | T3 | T4 (`informational-banner.test.tsx`) | covered · predicted called | called (test seam): `informational-banner.test.tsx:76` · prediction confirmed |

Gate 2's D1 dropped `contracts/warning-token.ts`, because T4 both defines and consumes `--oc-warning`. The token has no operation row, and T4 C1 carries its value and contrast.
