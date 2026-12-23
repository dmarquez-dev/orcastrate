<!-- frozen: 20261223-1837-transcript-windowing, Gate 2 -->

# The windowed transcript pane

How `TranscriptPane` renders, anchors and pins its event list once windowing exists, stated
as what the DOM and the pane's scroll behaviour must be, so that the task building the pane and
the task testing it agree without talking. The declarations it names (constants, functions,
types) are in `contracts/transcript-window.ts` beside this file and ship in
`src/renderer/src/transcript/transcript-window.ts`.

Library sources cited below are `@tanstack/react-virtual` 3.15.4 `src/index.tsx` (`rv:`) and
`@tanstack/virtual-core` 3.22.2 `src/index.ts` (`vc:`) and `src/scroll-classifier.ts`
(`vc-sc:`), as published.

## 1. Which path a render takes

- `events` is the pane's rendered events: `filterTranscriptEvents(view.events, filterMode)`, as
  today. The path is decided on every render by `isTranscriptWindowed(events.length)`: false is
  the **unwindowed path**, true the **windowed path**.
- A commit that crosses the threshold in either direction (a filter toggle, a page, a push) is
  an ordinary commit of the same lane: the anchor recorded before it is restored after it, by
  the rules of the path the NEW commit takes (sections 5 and 6).
- The empty-state `<p>` branch is unchanged; it can only occur on the unwindowed path.

## 2. The unwindowed path (rendered events at or below `TRANSCRIPT_WINDOW_THRESHOLD`)

- The DOM is exactly the base DOM (`TranscriptPane.tsx:464-478` and `TranscriptEventItem.tsx:354-373`
  at `09c0646`): one `<ol>` with the `events` class and no other attribute than at base, holding
  one `<li>` per entry of `events`, in order, keyed by `seq`. No `data-windowed`, no `style`
  attribute on the `<ol>`, no `data-index` and no `style` attribute on any `<li>`, no spacer.
- `readScrollAnchor`, `rowToHold`, the pin, and the focus rule behave exactly as at base,
  including the named errors `readScrollAnchor` and `rowToHold` throw when the `<ol>` is not one
  `<li>` per event: on this path that invariant holds, so its breaking is a defect.
- `useVirtualizer` is still called on every render (a hook cannot be conditional), with
  `enabled: false`. Disabled, it attaches no listener and no observer and reads nothing from the
  DOM (`vc:1309-1320`: no scroll element is taken; `vc:2033-2048`: size 0 and no offset;
  `vc:2147-2155`: no measurements, size cache cleared).

## 3. The windowed path (rendered events above `TRANSCRIPT_WINDOW_THRESHOLD`)

### DOM shape

- The events `<ol>` keeps `eventsListRef` and the `events` class, adds a windowed class, and
  carries:
  - `data-windowed="true"`;
  - an inline `style` whose `height` is `` `${virtualizer.getTotalSize()}px` `` (`vc:3465-3469`).
- Its children are exactly one `<li>` per item of `virtualizer.getVirtualItems()` (`vc:2875-2903`),
  in ascending `index` order, and nothing else: no spacer element, no placeholder row.
- Each `<li>` is `TranscriptEventItem`'s own `<li>` for `events[item.index]`, React key
  `event.seq`, with every attribute it has at base plus:
  - `data-index` set to `item.index` (the virtualizer's default index attribute, `vc:923`, read
    by `vc:2507-2519`);
  - an inline `style` whose `top` is `` `${item.start}px` ``;
  - `ref` set to `virtualizer.measureElement` (`vc:2572-2653`, wrapped at `rv:233`).
- `item.start` is in list coordinates (px from the `<ol>`'s top edge), because the pane sets no
  `scrollMargin` and no `paddingStart` (both default 0, `vc:911`, `vc:921`).
- Positioning lives in `Transcript.module.css`, in three rules with exactly these selectors,
  placed after the base `.event[data-turn-role='user']` rule and in this order:
  - `.eventsWindowed` (the windowed class the `<ol>` adds): `position: relative` and
    `overflow-anchor: none`, so the browser's own scroll anchoring never selects a windowed row
    and the pane's code is the only thing that moves the position (section 4);
  - `.eventsWindowed > .event`: `position: absolute` and `inset-inline: 0`, spanning the list's
    inline size;
  - `.eventsWindowed > .event[data-turn-role='user']`: `inset-inline-start: auto`, so the user's
    row keeps its base shape on the windowed path — as wide as its content up to its base
    `max-width`, at the trailing edge — instead of stretching to the `max-width`. It must follow
    the base user rule because `Transcript.styles.test.ts` finds that rule by `indexOf` of its
    selector, which this selector contains.

  No length other than `0` is written in those rules. The `.events` rule keeps
  `gap: var(--oc-space-3)` (`Transcript.module.css:136` at base); it spaces the unwindowed rows,
  and `TRANSCRIPT_ROW_GAP_PX` mirrors it for the windowed ones.

### Virtualizer options

`useVirtualizer` from `@tanstack/react-virtual` (`rv:304-320`), called with exactly these
options; every other option keeps its default:

| option | value |
|---|---|
| `count` | `events.length` |
| `getScrollElement` | the pane's scroll container (`scrollRef.current`) |
| `estimateSize` | `() => TRANSCRIPT_ROW_ESTIMATE_PX` |
| `overscan` | `TRANSCRIPT_WINDOW_OVERSCAN` |
| `gap` | `TRANSCRIPT_ROW_GAP_PX` |
| `getItemKey` | `events[index].seq`; for an index with no event, the string `` `missing:${index}` `` (a key no `seq` can equal) |
| `enabled` | `isTranscriptWindowed(events.length)` |

Left at their defaults on purpose: `anchorTo` (`'start'`, `vc:926`), so the library's own prepend
anchoring never runs (`vc:955-961` requires `'end'`); `followOnAppend` (`false`, `vc:927`);
`directDomUpdates` (`false`, `rv:85`), so React renders every position.

## 4. Only the pane moves the scroll position

- The pane sets `virtualizer.shouldAdjustScrollPositionOnItemSizeChange` (a public field,
  `vc:733-739`) to a predicate that returns `false`, so a row measured at a new size never makes
  the library write a correction (`vc:2798-2830`).
- The pane calls none of `scrollToIndex`, `scrollToOffset`, `scrollBy`, `scrollToEnd`, `measure`.
- The library's other size-change correction, for a list held at its end, runs only with
  `anchorTo: 'end'` (`vc:2763-2764`, applied at `vc:2824-2827`), which the pane does not set.
- In jsdom every library write goes through `scrollTo` rather than being held, because the hold
  applies only on iOS WebKit, an overscroll or a live wheel (`vc:1777-1780`).
- What remains of the library's writes is the attach-time write of the element's own current
  offset (`vc:1333-1335`, `vc:1552`), which moves nothing.
- So on the windowed path the only writes to the scroll container's `scrollTop` are the pane's
  pin (section 7) and restore (section 6).

## 5. Recording the anchor (windowed)

- Where the base pane calls `readScrollAnchor` — the scroll handler and the record effect — a
  windowed commit instead records `windowedScrollAnchor(events, boxAt, viewTop)`:
  - `viewTop` is `container.getBoundingClientRect().top - list.getBoundingClientRect().top`;
  - `boxAt(i)` is the virtualizer's current item `i` as `{ start, end }`, read from a layout that
    includes every measurement made so far. (`measurementsCache` alone lags a size change until
    the layout is rebuilt, `vc:3171-3173`; `getTotalSize()` rebuilds it, `vc:3465`, `vc:3517-3518`.)
- No row's geometry is read on the windowed path.
- A pinned reader records `null` without reading anything, as at base.

## 6. Restoring the anchor (windowed)

On every commit of the same lane, when the reader is not pinned and the recorded anchor is not
`null` (the same conditions as at base):

- `start = windowedRowStartToHold(events, boxAt, anchor.seq)`;
- `start === null`: nothing is held, and the pane writes nothing;
- otherwise `drift = (list.getBoundingClientRect().top + start - container.getBoundingClientRect().top) - anchor.distance`,
  and when `drift !== 0` the pane adds `drift` to the container's `scrollTop`.

This includes commits the virtualizer causes itself (a range change after a scroll event, a
re-render after a measurement), and the anchor row need not be inside the window.

## 7. The pin

The base rule stands: a reader at the bottom follows appended events. On the windowed path the
pin also runs on any commit whose rendered `<ol>` height (`getTotalSize()`) differs from the last
commit's, so a pinned reader is still at the bottom after a new row is measured at a height other
than `TRANSCRIPT_ROW_ESTIMATE_PX`. The unwindowed path pins on exactly the commits it pins on at
base.

## 8. Absence is a state on the windowed path, never a throw

The signed default: where the window makes an absent row normal, hold nothing rather than throw.
On the windowed path each of these yields `null` (record) or no write (restore), and none throws
(the frontend fragment's rule for a legitimate absence):

| site | absent value | result |
|---|---|---|
| record | `events` empty | anchor `null` |
| record | no row ends below `viewTop` | anchor `null` |
| record | `boxAt` has no box for an index read | anchor `null` |
| restore | no rendered event at or above `anchor.seq` | no write |
| restore | `boxAt` has no box for the held index | no write |

## 9. Unchanged

- Load earlier and its focus rule (`TranscriptPane.tsx:311-335`, `:436-446` at base): the button
  stays above the `<ol>`, unkeyed, and focus moves to the scroll container only when the button
  stops rendering while it holds focus.
- The scroll container's `role`, `aria-*` attributes, `tabIndex` and test id; the working
  indicator and the permission slot after the `<ol>`.
- `TranscriptPaneProps` (`src/renderer/src/contracts/renderer-view.ts:310`).

## 10. What the library reads and writes in the DOM

For whoever stubs geometry under jsdom (which has no layout, no `ResizeObserver`, and no
`Element.prototype.scrollTo`):

- **Scroll container size**: `clientHeight` and `clientWidth` (`vc:89-92`), read once when the
  container is attached (`vc:150`, from `_willUpdate`, a layout effect, `rv:291`) and again
  on each `ResizeObserver` delivery for it, observed as `content-box` (`vc:157-168`). Stubbed after mount, it is never
  re-read: with no observer, the size stays 0 and the range is empty (`vc:2441-2444`).
- **Scroll offset**: `scrollTop` (`vc:258-265`, `vc:1744-1757`), read at attach (`vc:1333-1335`)
  and on each `scroll` event. A scroll event moves the range: the library re-renders the pane
  synchronously from it (`vc:1526`, `vc:1235-1236`, `rv:217-218`). A `scrollTop` write by the pane
  reaches the library only through the next `scroll` event; jsdom dispatches none, so a test
  dispatches `scroll` after a pane write to stand for the browser's event. A `scroll` event at an
  unchanged offset with nothing pending is ignored by the library (`vc-sc:70-72`).
- **Scroll range**: `scrollHeight - clientHeight` (`vc:2972-2987`).
- **Row size**: on a row's mount, `offsetHeight` (`vc:316-318`), but only while the list is not
  scrolling (`vc:2646-2652`); `isScrolling` is set by a `scroll` event and cleared 150 ms after the
  last one (`vc:226-232`, `vc:929`). After that, a size reaches the library only from a
  `ResizeObserver` entry's `borderBoxSize[0].blockSize` (`vc:291-298`), delivered to the observer
  the library creates on `window.ResizeObserver` (`vc:763-810`; it creates none when that is
  absent, `vc:769-771`).
- **Row index**: the `data-index` attribute (`vc:2507-2519`).
- **Writes**: `scrollElement.scrollTo({ top })` only, and only when it exists (`vc:336`);
  section 4 leaves just the position-neutral attach write.
