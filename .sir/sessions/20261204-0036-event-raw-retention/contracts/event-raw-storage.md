# CONTRACT C2 - the store keeps no `raw`

Defined by T1 (database). No other task consumes it: T2 checks it only through
the full suite. Its runtime consumers are callers that already exist at
5fe4e18 and that this session does not edit: `PodManager`, which pushes the
events `appendMany` returns (`src/main/pod-manager/pod-manager.ts:1539-1541`
at 5fe4e18), and the `events.read` IPC path, which serves `readEvents`.

Declarations only. No type, field or signature changes: `NormalizedEvent.raw?:
unknown` (`src/shared/contracts/events.ts:380`) and the `EventStore` interface
(`src/shared/contracts/event-store.ts`) keep their shape. Only behaviour and
docblocks change.

## Writes - `EventStore.append`, `EventStore.appendMany`

- Every row these methods insert has SQL NULL in `events.raw`, whether the
  `NewEvent` carries no `raw`, `raw: null`, or any other value.
- The value each returns is unchanged: the event as given, with `id` and `seq`
  assigned, carrying the `raw` it was given (the same reference, not a copy
  read back). The live push carries `raw` exactly as before.
- `encodeRaw` (`src/main/store/rows.ts:131` at 5fe4e18) is removed; nothing in
  `src` encodes `raw` for storage.
- Error cases: unchanged. Ordering, seq assignment, the all-or-nothing batch
  and every `EventStoreError` code are as at 5fe4e18.

## Reads - `EventStore.readEvents`

- No event it returns has an own `raw` property, whatever the column holds,
  including a row whose `raw` was written as non-NULL by something other than
  this store.
- Every other field is read as at 5fe4e18.
- Error cases: unchanged.

## Router - `LaneRouter`

Unchanged in behaviour: it still sets `raw` on the events it produces
(`src/main/lane/lane-router.ts:959` at 5fe4e18). Only comments that call that
`raw` stored change, and the three test titles in
`src/main/lane/lane-router.test.ts` that call it stored (:708, :718, :1032 at
5fe4e18) are retitled with their assertions unchanged.

## Docblocks that change with it

Each states the rule in place, citing no session id and no `.sir` path:

| Site at 5fe4e18 | Must say |
|---|---|
| `src/shared/contracts/events.ts:376-379` (`raw`) | present on stream-derived events as the router produces and pushes them; absent on synthetic events; absent on every event read back from the store |
| `src/shared/contracts/event-store.ts:196-197` (`append`) and `:215` (`readEvents`) | the returned event carries the `raw` it was given, which is not stored; events read back carry no `raw` |
| `src/main/store/rows.ts:121-123` (`toEvent`) and `:130` (`encodeRaw`) | nothing that says the column holds or round-trips `raw` |
| `src/main/lane/lane-router.ts:302`, `:544`, `:1016`, `:1032-1033` | the event's `raw`, not a stored one |
| `src/shared/conversation-boundary.ts:40-42` | the boundary event's `raw` as the router produces it, not as stored |
