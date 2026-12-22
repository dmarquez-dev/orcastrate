# Contract: the renderer cost model

Boundary between: T3 (writes `docs/real-session-load/renderer-cost-model.md` by reading `src/renderer/src/transcript/` and the state it reads from) and T4 (multiplies its per-event figures by the evidence profiles to estimate what the largest sessions put on screen, D8). It is written from code alone: it carries no corpus figure.

## Required content

1. **Per event type table** — exactly one row for each member of `EventType` (`src/shared/contracts/events.ts:247-259`, 12 members at 92435e9), with these columns:
   - `type` — the `EventType` literal;
   - `default filter` — `shown` or `hidden` under `DEFAULT_TRANSCRIPT_FILTER` (`src/renderer/src/transcript/transcript-filter.ts`), with the set that decides it (`CONVERSATION`, `DIAGNOSTIC` or `PLUMBING`) and any per-event exception the filter applies;
   - `full filter` — `shown` or `hidden` with the filter in its other state;
   - `renders as` — the component or function that draws it, by symbol (e.g. `EventBody`, `ToolDisclosure`, `DispatchCard`), with `file:line`;
   - `elements` — the number of DOM elements one event of this type adds to the pane in its default (collapsed) state, counted from the JSX at the cited lines, and the number when expanded where it can be expanded; a range where it depends on the payload, with what it depends on;
   - `text rendered` — whether the full payload text is put in the DOM, truncated (to what, citing the symbol), or deferred until expanded.
2. **Pane formula** — which events one `TranscriptPane` renders (one lane or several; how the lane is chosen; whether a `tool_result` renders as its own row or inside its `tool_use`'s disclosure), written as a formula in the per-type counts a profile supplies (`matriarchEventsByType`, `largestCalfLaneEventsByType`, `evidence.md`), citing `TranscriptPane` and every helper it calls by symbol and `file:line`.
3. **Update cost** — what one `podEvent` push makes the renderer do for a pane already holding `n` events (merge, filter, re-render; which steps are proportional to `n`), citing the state store's apply path and the pane by symbol and `file:line`; and what `memo` on `TranscriptEventItem` does and does not save.
4. **Virtualization** — the statement that `src/renderer/src/transcript/` renders every event it is given with no windowing, with the command that shows it.
