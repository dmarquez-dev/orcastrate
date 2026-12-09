# Coverage

| Item | Covering task | Gate 2 | End state |
|---|---|---|---|
| 1. `probe/capture-slash.mjs` byte-identical (sha256 `3477779d…957b`) | T1 C1 | covered | met (T1 C1, `reviews/T1.md`) |
| 2. `08-slash-commands.ndjson` byte-identical (sha256 `7dcee5c9…fcfad`) | T1 C2 | covered | met (T1 C2, `reviews/T1.md`) |
| 3. Corpus guards hold with 08: findings entry, contract layout and amendment, integrity pin, tool-summary census | T1 C3–C11, C18 | covered | met (T1 C3–C11, C18, `reviews/T1.md`) |
| 4. Fixtures README Files row and 08 provenance section, naming the discarded `/usage` run | T1 C12–C15 | covered | met (T1 C12–C15, `reviews/T1.md`) |
| 5. `probe/README.md` documents `capture-slash.mjs` | T1 C16–C17 | covered | met (T1 C16–C17, `reviews/T1.md`) |
| 6. Replay test: each local-command turn yields one Matriarch `assistant_text` from its `<synthetic>` line; each of their results yields only `result:success` | T2 C1–C6, C11 | covered | met (T2 C1–C6, C11, `reviews/T2.md`) |
| 7. Replay test: skill turn routes as an ordinary turn; no `user_message`; counter controlled on 07 | T2 C7–C8 | covered | met (T2 C7–C8, `reviews/T2.md`) |
| 8. Replay test: no `local_command_output` in 08, and the header says no mapping is pinned for it | T2 C9 | covered | met (T2 C9, `reviews/T2.md`) |
| 9. `routeResult` docblock states what 08 shows; `local_command_output` paragraph marked SDK-sourced | T2 C12–C15 | covered | met (T2 C12–C15, `reviews/T2.md`) |
| 10. No router code change | T2 C16 | covered | met (T2 C16, `reviews/T2.md`) |
| 11. `slash-command-output.test.ts` header corrected | T2 C17–C18 | covered | met (T2 C17–C18, `reviews/T2.md`) |
| 12. Census prose 08 falsifies corrected (`pending-echo.ts`, `user-prompt.test.ts`, `hygiene.test.ts`) | T2 C19, T3 C8–C9 | covered | met (T2 C19, `reviews/T2.md`; T3 C8–C9, `reviews/T3.md`) |
| 13. `protocol-findings.md` 08 section; its `lane-router.ts` line citations current | T3 C1–C7 | covered | met (T3 C1–C7, `reviews/T3.md`) |
| 14. Repo-wide typecheck and full suite exit 0, 198 files | T3 C10–C11 | covered | met (T3 C10–C11, `reviews/T3.md`) |
| 15. Backlog row F3 rewritten at Gate 3, narrowed to the `local_command_output` half, naming the commands tried | orchestrator: a task has no hand in the Gate 3 backlog edit | uncovered; D2 answered at Gate 2: the orchestrator rewrites it at Gate 3. Evidence: `grep -n 'F3:' .sir/backlog.md` in the main checkout before the records commit, the row's text quoted in `report.md`. The edit follows approval, so this row is filled `applied at Gate 3` after approval, not `met` in the approved report (lesson 21) | applied after approval: `grep -n 'F3:' .sir/backlog.md` in the main checkout prints line 33, the row as quoted in `report.md` (narrowed to `local_command_output`, naming `/context`, `/model`, `/effort`, `/theme` and the discarded `/usage`); its check, run over the worktree's fixtures, printed 0 for all 8 files, with the same key form printing 6 for `thinking_tokens` on 08 as its control |

No contract was drafted, so there are no contract-operation rows.

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|
