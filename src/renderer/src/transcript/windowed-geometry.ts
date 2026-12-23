import { act, fireEvent } from '@testing-library/react';

import { TRANSCRIPT_ROW_ESTIMATE_PX, TRANSCRIPT_ROW_GAP_PX } from './transcript-window';

/**
 * LAYOUT FOR A TRANSCRIPT PANE UNDER JSDOM, which performs none: every size is
 * 0, `scrollTop` cannot be set, and there is no `ResizeObserver` and no
 * `Element.prototype.scrollTo`. The windowed pane and the virtualizer under it
 * read exactly these, so this installs, on the prototypes and before the pane
 * mounts, a stand-in for each one, derived from what the pane rendered:
 *
 * - the scroll container's `clientHeight` (and `clientWidth`), fixed;
 * - its `scrollTop`, a plain settable number, never clamped;
 * - its `scrollHeight`: the list's offset plus, on the windowed path, the
 *   events `<ol>`'s inline `height`, and on the unwindowed path the rendered
 *   rows' heights and the gaps between them;
 * - `getBoundingClientRect` for the container (fixed, `CONTAINER_TOP` from the
 *   window's top), the events `<ol>` and each of its `<li>` rows — a windowed
 *   row placed by its inline `top`, an unwindowed one stacked after the rows
 *   before it in DOM order — all moving with the container's live `scrollTop`;
 * - each row's `offsetHeight`, from the test's own per-row height function;
 * - a `scrollTo` on the container that sets `scrollTop` and records each call
 *   with the position before it;
 * - a fake `window.ResizeObserver` that delivers `borderBoxSize` entries.
 *
 * Nothing here moves on its own. `flush` stands for one browser frame and is
 * the only way the stubbed layout advances, so a test never waits on a timer.
 *
 * This file imports no test runner, so it can sit beside the suites that use it.
 */

/** Where the scroll container's rect sits in the window. Not 0, so a pane that forgot to subtract it is off by this much. */
export const CONTAINER_TOP = 40;

/** The scroll container's stubbed inline size, and every stubbed rect's width. */
export const CONTAINER_WIDTH = 600;

/**
 * How many frames `flush` may run before it gives up. A layout that is still
 * moving after this many is not settling, and the test fails rather than
 * spinning.
 */
export const MAX_FLUSH_ROUNDS = 100;

const CONTAINER_SELECTOR = '[data-testid^="transcript-scroll-"]';
const ROW_TEST_ID_PREFIX = 'transcript-event:';

export interface WindowedGeometryOptions {
  /** The scroll container's `clientHeight`, in px. */
  readonly clientHeight: number;
  /**
   * A rendered row's height, in px, asked afresh on every read, so a test that
   * changes what this returns grows or shrinks a row. Defaults to
   * `TRANSCRIPT_ROW_ESTIMATE_PX` for every row.
   */
  readonly rowHeight?: (row: HTMLElement) => number;
  /** How far below the top of the scroll content the events `<ol>` starts, in px. Defaults to 0. */
  readonly listOffset?: number;
}

/** One `scrollTo` call on a scroll container: where it asked to go, and where it was. */
export interface ScrollToCall {
  readonly top: number;
  readonly before: number;
}

export interface WindowedGeometry {
  /**
   * One browser frame, repeated until nothing changes: dispatch `scroll` on
   * every scroll container whose `scrollTop` changed since its last dispatch,
   * and deliver, inside `act`, a `ResizeObserver` entry for every observed
   * connected element that is new to its observer or whose stubbed size
   * changed. Throws when that has not settled within `MAX_FLUSH_ROUNDS`.
   */
  flush(): void;
  /** Every `scrollTo` call made on a scroll container since install, in order. */
  scrollToCalls(): readonly ScrollToCall[];
  /** Puts back every property this installed, exactly as it was. */
  restore(): void;
}

/** The `seq` of a rendered event row, read from its test id. */
export function rowSeq(row: Element): number {
  const id = row.getAttribute('data-testid') ?? '';
  if (!id.startsWith(ROW_TEST_ID_PREFIX)) throw new Error(`not a transcript event row: ${id}`);
  return Number(id.slice(ROW_TEST_ID_PREFIX.length));
}

function rectAt(top: number, height: number): DOMRect {
  return {
    x: 0,
    y: top,
    top,
    bottom: top + height,
    left: 0,
    right: CONTAINER_WIDTH,
    width: CONTAINER_WIDTH,
    height,
    toJSON: () => ({}),
  };
}

/** The object on `start`'s prototype chain that owns `key`, or `start` itself when none does. */
function ownerOf(start: object, key: PropertyKey): object {
  let current: object | null = start;
  while (current !== null) {
    if (Object.prototype.hasOwnProperty.call(current, key)) return current;
    current = Object.getPrototypeOf(current) as object | null;
  }
  return start;
}

export function installWindowedGeometry(options: WindowedGeometryOptions): WindowedGeometry {
  const rowHeight = options.rowHeight ?? (() => TRANSCRIPT_ROW_ESTIMATE_PX);
  const listOffset = options.listOffset ?? 0;
  const restores: (() => void)[] = [];
  const scrollTops = new WeakMap<Element, number>();
  const dispatchedTops = new WeakMap<Element, number>();
  const calls: ScrollToCall[] = [];
  const observers: FakeResizeObserver[] = [];

  /**
   * Replace `key` where `start`'s prototype chain owns it, and remember how to
   * put the original back — or to delete the replacement when nothing owned it.
   */
  function replace(
    start: object,
    key: string,
    build: (original: PropertyDescriptor | undefined) => PropertyDescriptor,
  ): void {
    const owner = ownerOf(start, key);
    const original = Object.getOwnPropertyDescriptor(owner, key);
    Object.defineProperty(owner, key, { configurable: true, ...build(original) });
    restores.push(() => {
      if (original === undefined) {
        Reflect.deleteProperty(owner, key);
      } else {
        Object.defineProperty(owner, key, original);
      }
    });
  }

  const isContainer = (el: Element): el is HTMLElement =>
    el instanceof HTMLElement && el.matches(CONTAINER_SELECTOR);

  const isEventsList = (el: Element): el is HTMLOListElement =>
    el instanceof HTMLOListElement && el.parentElement !== null && isContainer(el.parentElement);

  const isEventRow = (el: Element): el is HTMLLIElement =>
    el instanceof HTMLLIElement && el.parentElement !== null && isEventsList(el.parentElement);

  const scrollTopOf = (container: Element): number => scrollTops.get(container) ?? 0;

  function eventsListOf(container: Element): HTMLOListElement | null {
    for (const child of Array.from(container.children)) {
      if (isEventsList(child)) return child;
    }
    return null;
  }

  const isWindowedList = (list: HTMLOListElement): boolean => list.getAttribute('data-windowed') === 'true';

  /** Px from a list's top edge to `row`'s top: its inline `top` when windowed, the rows above it and their gaps when not. */
  function rowOffset(row: HTMLLIElement, list: HTMLOListElement): number {
    if (isWindowedList(list)) {
      const top = Number.parseFloat(row.style.top);
      if (Number.isNaN(top)) throw new Error(`windowed row ${row.getAttribute('data-testid') ?? ''} has no inline top`);
      return top;
    }
    let offset = 0;
    for (const sibling of Array.from(list.children)) {
      if (sibling === row) return offset;
      offset += rowHeight(sibling as HTMLElement) + TRANSCRIPT_ROW_GAP_PX;
    }
    throw new Error('row is not a child of its own list');
  }

  /** A list's laid-out height: its inline `height` when windowed, its rows and the gaps between them when not. */
  function listHeight(list: HTMLOListElement): number {
    if (isWindowedList(list)) {
      const height = Number.parseFloat(list.style.height);
      if (Number.isNaN(height)) throw new Error('windowed events list has no inline height');
      return height;
    }
    const rows = Array.from(list.children);
    let height = 0;
    rows.forEach((row, index) => {
      height += rowHeight(row as HTMLElement) + (index > 0 ? TRANSCRIPT_ROW_GAP_PX : 0);
    });
    return height;
  }

  function scrollHeightOf(container: Element): number {
    const list = eventsListOf(container);
    return list === null ? 0 : listOffset + listHeight(list);
  }

  /** The size a `ResizeObserver` reports for `target`: a row's stubbed height, or the container's client height. */
  function observedSize(target: Element): number {
    if (isEventRow(target)) return rowHeight(target);
    if (isContainer(target)) return options.clientHeight;
    return 0;
  }

  class FakeResizeObserver implements ResizeObserver {
    /** Every observed element, with the size last delivered for it, or `undefined` before its first entry. */
    private readonly targets = new Map<Element, number | undefined>();

    constructor(private readonly callback: ResizeObserverCallback) {
      observers.push(this);
    }

    observe(target: Element): void {
      if (!this.targets.has(target)) this.targets.set(target, undefined);
    }

    unobserve(target: Element): void {
      this.targets.delete(target);
    }

    disconnect(): void {
      this.targets.clear();
    }

    /** The entries a frame would deliver now, each marked delivered. */
    takeEntries(): ResizeObserverEntry[] {
      const entries: ResizeObserverEntry[] = [];
      for (const [target, delivered] of this.targets) {
        if (!target.isConnected) continue;
        const size = observedSize(target);
        if (delivered === size) continue;
        this.targets.set(target, size);
        const box: ResizeObserverSize = { blockSize: size, inlineSize: CONTAINER_WIDTH };
        entries.push({
          target,
          borderBoxSize: [box],
          contentBoxSize: [box],
          devicePixelContentBoxSize: [box],
          contentRect: rectAt(0, size),
        });
      }
      return entries;
    }

    deliver(entries: ResizeObserverEntry[]): void {
      this.callback(entries, this);
    }
  }

  replace(HTMLElement.prototype, 'clientHeight', (original) => ({
    get(this: Element): number {
      if (isContainer(this)) return options.clientHeight;
      return (original?.get?.call(this) as number | undefined) ?? 0;
    },
  }));

  replace(HTMLElement.prototype, 'clientWidth', (original) => ({
    get(this: Element): number {
      if (isContainer(this)) return CONTAINER_WIDTH;
      return (original?.get?.call(this) as number | undefined) ?? 0;
    },
  }));

  replace(HTMLElement.prototype, 'offsetHeight', (original) => ({
    get(this: Element): number {
      if (isEventRow(this)) return rowHeight(this);
      return (original?.get?.call(this) as number | undefined) ?? 0;
    },
  }));

  replace(HTMLElement.prototype, 'scrollHeight', (original) => ({
    get(this: Element): number {
      if (isContainer(this)) return scrollHeightOf(this);
      return (original?.get?.call(this) as number | undefined) ?? 0;
    },
  }));

  replace(HTMLElement.prototype, 'scrollTop', (original) => ({
    get(this: Element): number {
      if (isContainer(this)) return scrollTopOf(this);
      return (original?.get?.call(this) as number | undefined) ?? 0;
    },
    set(this: Element, next: number): void {
      if (isContainer(this)) {
        scrollTops.set(this, next);
        return;
      }
      original?.set?.call(this, next);
    },
  }));

  replace(Element.prototype, 'scrollTo', (original) => ({
    writable: true,
    value(this: Element, ...args: unknown[]): void {
      if (!isContainer(this)) {
        (original?.value as ((...rest: unknown[]) => void) | undefined)?.apply(this, args);
        return;
      }
      const [first, second] = args;
      const before = scrollTopOf(this);
      const top =
        typeof first === 'object' && first !== null
          ? ((first as ScrollToOptions).top ?? before)
          : typeof second === 'number'
            ? second
            : before;
      calls.push({ top, before });
      scrollTops.set(this, top);
    },
  }));

  replace(Element.prototype, 'getBoundingClientRect', (original) => ({
    writable: true,
    value(this: Element): DOMRect {
      if (isContainer(this)) return rectAt(CONTAINER_TOP, options.clientHeight);
      if (isEventsList(this)) {
        const container = this.parentElement as HTMLElement;
        return rectAt(CONTAINER_TOP + listOffset - scrollTopOf(container), listHeight(this));
      }
      if (isEventRow(this)) {
        const list = this.parentElement as HTMLOListElement;
        const container = list.parentElement as HTMLElement;
        const top = CONTAINER_TOP + listOffset + rowOffset(this, list) - scrollTopOf(container);
        return rectAt(top, rowHeight(this));
      }
      return (original?.value as (this: Element) => DOMRect).call(this);
    },
  }));

  // The virtualizer creates its observers on the scroll element's own window.
  // Install on both names for it, in case the test environment keeps two.
  const windows = new Set<object>([window]);
  if (document.defaultView !== null) windows.add(document.defaultView);
  for (const target of windows) {
    replace(target, 'ResizeObserver', () => ({ writable: true, value: FakeResizeObserver }));
  }

  return {
    flush(): void {
      for (let round = 0; round < MAX_FLUSH_ROUNDS; round += 1) {
        let changed = false;
        for (const container of Array.from(document.querySelectorAll(CONTAINER_SELECTOR))) {
          const top = scrollTopOf(container);
          if ((dispatchedTops.get(container) ?? 0) === top) continue;
          dispatchedTops.set(container, top);
          // Testing Library's `fireEvent` runs inside `act`.
          fireEvent.scroll(container);
          changed = true;
        }
        for (const observer of [...observers]) {
          const entries = observer.takeEntries();
          if (entries.length === 0) continue;
          act(() => {
            observer.deliver(entries);
          });
          changed = true;
        }
        if (!changed) return;
      }
      throw new Error(`the stubbed layout did not settle within ${MAX_FLUSH_ROUNDS} flush rounds`);
    },

    scrollToCalls(): readonly ScrollToCall[] {
      return [...calls];
    },

    restore(): void {
      while (restores.length > 0) restores.pop()?.();
      observers.length = 0;
    },
  };
}
