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
| D1 R1 config manager | orchestrator | orchestrator: Gate 3 backlog edit, applied after approval; evidence: `git diff 6ed9e53 -- .sir/backlog.md` read before the records commit, the removed L28 line and the D1 row quoted here | applied after approval, then met: `git diff 6ed9e53 -- .sir/backlog.md` shows L28 removed and the D1 row added |
| D2 R2 terminal-session adoption | orchestrator | orchestrator: Gate 3 backlog edit, applied after approval; evidence as D1, the removed L29 line and the D2 row quoted here | applied after approval, then met: the same diff shows L29 removed and the D2 row added |
| D3 R3 macOS and Linux | orchestrator | orchestrator: Gate 3 backlog edit, applied after approval; evidence as D1, the removed L30 line and the D3 row quoted here | applied after approval, then met: the same diff shows L30 removed and the D3 row added |
| D4 R4 F6 | orchestrator | orchestrator: row left as is; evidence: `grep -cF "F6: terminal-only commands are offered before a Pod's first turn" .sir/backlog.md` prints 1 after the edit (1 at base) | applied after approval, then met: the grep printed 1 after the edit |
| D5 R5 Calf slash commands | T1 (C14, C15); orchestrator | covered (spec sentence); orchestrator: L32 removed by the Gate 3 backlog edit, evidence as D1 | T1 half met (26/26 met, `reviews/T1.md`); backlog half applied after approval, then met: the D1 diff shows L32 removed |
| D6 R6 terminal_reason null | orchestrator | orchestrator: row left as is; evidence: `grep -cF "loopBypassed =" .sir/backlog.md` prints 1 (1 at base), and the check itself prints one line at the tip | check half met: `git grep -n "loopBypassed =" e64fd94 -- src/main/lane/lane-router.ts` printed one line (`:882`); row half applied after approval, then met: `grep -cF "loopBypassed =" .sir/backlog.md` printed 1 after the edit |
| D7 R7 per-Pod backend UI | T1 (C5-C10); orchestrator | covered (spec item 3); orchestrator: the D7 row appended by the Gate 3 backlog edit, evidence as D1 | T1 half met (26/26 met); backlog half applied after approval, then met: the D1 diff shows the D7 row added |
| D8 R8 raw terminal pane | T1 (C11-C13) | covered | met (T1 26/26 met) |
| D9 R9 Pod-to-Pod | T1 (C16); orchestrator | covered (item 7 hash); orchestrator: no row written, evidence: `grep -c "Pod-to-Pod" .sir/backlog.md` prints 0 after the edit (0 at base) | T1 half met (26/26 met); backlog half applied after approval, then met: `grep -c "Pod-to-Pod" .sir/backlog.md` printed 0 after the edit |
| D10 R10 section 4.2 drift | T1 (C2-C4, C26) | covered | met (T1 26/26 met) |
| D11 R11 unrouted SDK types | orchestrator | orchestrator: evidence: `git diff --stat 6ed9e53 HEAD -- src/main/lane/lane-router.ts` in the worktree prints nothing (control: same command over the spec path prints one file once T1 is committed), and `grep -cE "stream_event\|prompt_suggestion\|tool_use_summary" .sir/backlog.md` prints 0 after the edit (0 at base) | router half met: the router command printed nothing in the worktree at `e64fd94`, its control over the spec path printed `1 file changed, 16 insertions(+), 6 deletions(-)`; backlog half applied after approval, then met: the `grep -cE` printed 0 after the edit |
| D12 R12 canUseTool race | orchestrator | orchestrator: the D12 row appended by the Gate 3 backlog edit, applied after approval; evidence: `grep -c "canusetool-attribution-race" .sir/backlog.md` prints 1 after (0 at base) | applied after approval, then met: the grep printed 1 after the edit |
| D13 backlog edit shape | orchestrator | orchestrator: Gate 3 backlog edit, applied after approval; evidence: the `git diff 6ed9e53 -- .sir/backlog.md` of D1, its four removed `-2026-` lines named and the five D-quoted rows each found by `grep -cF` on its opening words | applied after approval, then met: the D1 diff removes exactly four `-2026-` lines (L28, L29, L30, L32) and adds exactly the five quoted rows; no other line changed |
| D14 no line citations | orchestrator | orchestrator: evidence: `grep -c "orcastrate-design[.]md:[0-9]"` over the five appended rows (written to a scratch copy) prints 0 | met: the grep printed 0 over the five rows in a scratch copy; control: the same grep printed 4 over `.sir/backlog.md` as it stands before the edit |
| D15 spec diff confined | T1 (C1, C15-C25) | covered | met (T1 26/26 met) |

<!-- Contract operations: one row per declared contract operation. `Operation`,
     `Consuming task`, and `Gate 2` are written at Gate 2; `Implementing task`
     and `End state` are written at Gate 3. -->

| Operation | Implementing task | Consuming task | Gate 2 | End state |
|---|---|---|---|---|

No contract operations: the session declares no contracts.
