"use client";

import { GripVertical } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { cn, focusRing } from "@/lib/cn";
import { still } from "@/lib/still";

const EASE = "180ms cubic-bezier(0.22, 1, 0.36, 1)";
const EDGE = 56;

type Slot = { fixed: boolean; middle: number; node: HTMLElement; top: number };

class Drag {
  at: number;
  readonly from: number;
  private by = 0;
  private readonly room: number;
  private readonly scroller: Element;
  private readonly scrolled: number;
  private readonly slots: Slot[];

  // headings stuck to the top of the list go back to their own places first
  constructor(nodes: HTMLElement[], from: number) {
    for (const node of nodes) node.style.position = "relative";
    this.at = from;
    this.from = from;
    this.slots = nodes.map((node) => {
      const { height, top } = node.getBoundingClientRect();
      const fixed = node.dataset.fixed !== undefined;
      return { fixed, middle: top + height / 2, node, top };
    });
    const { height, top } = nodes[from].getBoundingClientRect();
    const next = this.slots[from + 1]?.top;
    const before = nodes[from - 1]?.getBoundingClientRect().bottom;
    this.room = next ? next - top : height + (before ? top - before : 0);
    this.scroller = scrollerOf(nodes[from]);
    this.scrolled = this.scroller.scrollTop;
    nodes[from].dataset.dragging = "";
    for (const node of nodes)
      if (node !== nodes[from] && !still())
        node.style.transition = `translate ${EASE}`;
  }

  get node() {
    return this.slots[this.from].node;
  }

  // puts the picked row under the pointer, and the others out of its way
  follow(by: number) {
    const { middle, top } = this.slots[this.from];
    const first = this.slots[0].top - top;
    const last = (this.slots.at(-1)?.top ?? top) - top;
    const moved = by + this.scroller.scrollTop - this.scrolled;
    this.by = Math.min(Math.max(moved, first), Math.max(last, 0));
    let near = this.from;
    this.slots.forEach((slot, index) => {
      const away = Math.abs(slot.middle - middle - this.by);
      const best = Math.abs(this.slots[near].middle - middle - this.by);
      if (!slot.fixed && away < best) near = index;
    });
    this.settleAt(near);
  }

  step(way: -1 | 1) {
    let next = this.at + way;
    while (this.slots[next]?.fixed) next += way;
    if (!this.slots[next]) return;
    const { from, slots } = this;
    const { height } = this.node.getBoundingClientRect();
    const there = slots[next].node.getBoundingClientRect().height;
    this.by =
      slots[next].top - slots[from].top + (next > from ? there - height : 0);
    this.settleAt(next);
    this.node.scrollIntoView({ block: "nearest" });
  }

  scroll(y: number) {
    const page = this.scroller === document.scrollingElement;
    const box = this.scroller.getBoundingClientRect();
    const top = page ? 0 : box.top;
    const bottom = page ? innerHeight : box.bottom;
    const by =
      y < top + EDGE
        ? y - top - EDGE
        : y > bottom - EDGE
          ? y - bottom + EDGE
          : 0;
    if (by) this.scroller.scrollTop += Math.max(-EDGE, Math.min(EDGE, by)) / 5;
  }

  end() {
    for (const { node } of this.slots) {
      node.style.position = "";
      node.style.transition = "";
      node.style.translate = "";
    }
    delete this.node.dataset.dragging;
  }

  private settleAt(at: number) {
    this.at = at;
    this.slots.forEach(({ node }, index) => {
      const by =
        index === this.from
          ? this.by
          : index > this.from && index <= at
            ? -this.room
            : index < this.from && index >= at
              ? this.room
              : 0;
      node.style.translate = by ? `0 ${by}px` : "";
    });
  }
}

export function scrollerOf(node: HTMLElement): Element {
  for (let up = node.parentElement; up; up = up.parentElement)
    if (
      up.scrollHeight > up.clientHeight &&
      /auto|scroll/.test(getComputedStyle(up).overflowY)
    )
      return up;
  return document.scrollingElement ?? document.documentElement;
}

type List = {
  help: string;
  hold: (id: string, node: HTMLElement | null) => void;
  keys: (id: string, event: KeyboardEvent<HTMLButtonElement>) => void;
  leave: () => void;
  press: (id: string, event: PointerEvent<HTMLButtonElement>) => void;
};

const ListContext = createContext<List | null>(null);
const ItemContext = createContext("");

export function Sortable(props: {
  children: ReactNode;
  disabled?: boolean;
  ids: string[];
  labels: (id: string) => string;
  onMove: (from: number, to: number) => void;
}) {
  const help = useId();
  const now = useRef(props);
  now.current = props;
  const said = useRef<HTMLSpanElement>(null);
  const [list] = useState(() => {
    const nodes = new Map<string, HTMLElement>();
    let drag: Drag | null = null;
    let byKeys = false;
    let landing: ((late?: boolean) => void) | null = null;
    let listening: AbortController | null = null;

    const say = (words: string) => {
      if (said.current) said.current.textContent = words;
    };
    const name = () => now.current.labels(now.current.ids[drag?.from ?? 0]);

    // hears Escape before a window around the list, which would close on it
    function start(id: string) {
      landing?.();
      const { disabled, ids } = now.current;
      const rows = ids.map((one) => nodes.get(one));
      if (disabled || drag || !rows.every((row) => row !== undefined)) return;
      drag = new Drag(rows, ids.indexOf(id));
      listening ??= new AbortController();
      window.addEventListener(
        "keydown",
        (event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        },
        { capture: true, signal: listening.signal },
      );
    }

    // the rows stay where they were dropped until the list is drawn in its new order
    function finish(keep: boolean) {
      listening?.abort();
      listening = null;
      if (!drag) return;
      const { at, from } = drag;
      const to = keep ? at : from;
      const label = name();
      const id = now.current.ids[from];
      const focus = byKeys;
      const held = drag;
      byKeys = false;
      drag = null;
      const land = (late = true) => {
        const { ids, labels } = now.current;
        const moved =
          to in ids && (ids[to] === id || labels(ids[to]) === label);
        if (landing !== land || !(moved || late)) return;
        landing = null;
        const shown = held.node.getBoundingClientRect().top;
        held.end();
        const row = nodes.get(ids[to]);
        const by = row ? shown - row.getBoundingClientRect().top : 0;
        if (row && by && !still())
          row.animate([{ translate: `0 ${by}px` }, { translate: "0 0" }], {
            duration: 180,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          });
        if (focus) row?.querySelector<HTMLElement>("[data-handle]")?.focus();
      };
      landing = land;
      if (to === from) land();
      else {
        now.current.onMove(from, to);
        setTimeout(land, 1000);
      }
      say(
        to === from
          ? `${label} went back to where it was.`
          : `${label} is now ${to + 1} of ${now.current.ids.length}.`,
      );
    }

    return {
      cancel: () => {
        finish(false);
        landing?.();
      },
      drawn: () => landing?.(false),
      hold: (id: string, node: HTMLElement | null) => {
        if (node) nodes.set(id, node);
        else nodes.delete(id);
      },
      leave: () => {
        if (byKeys) finish(false);
      },
      press: (id: string, event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0 || !event.isPrimary) return;
        finish(false);
        const from = event.clientY;
        const { pointerId } = event;
        let y = from;
        const follow = () => {
          if (!drag) return;
          drag.scroll(y);
          drag.follow(y - from);
          requestAnimationFrame(follow);
        };
        listening = new AbortController();
        const { signal } = listening;
        event.currentTarget.setPointerCapture(pointerId);
        window.addEventListener(
          "pointermove",
          (move) => {
            if (move.pointerId !== pointerId) return;
            y = move.clientY;
            if (drag || Math.abs(y - from) < 4) return;
            start(id);
            follow();
          },
          { signal },
        );
        window.addEventListener("pointerup", () => finish(true), { signal });
        window.addEventListener("pointercancel", () => finish(false), {
          signal,
        });
      },
      keys: (id: string, event: KeyboardEvent<HTMLButtonElement>) => {
        const lifts = event.key === " " || event.key === "Enter";
        const way =
          event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
        if (!byKeys && !lifts) return;
        if (byKeys && event.key === "Tab") return finish(true);
        if (!lifts && !way) return;
        event.preventDefault();
        if (!byKeys) {
          start(id);
          if (!drag) return;
          byKeys = true;
          say(
            `Picked up ${name()}, ${drag.from + 1} of ${now.current.ids.length}. Arrow keys move it, space drops it, escape puts it back.`,
          );
        } else if (lifts) finish(true);
        else if (way && drag) {
          drag.step(way);
          say(
            `${name()} is over position ${drag.at + 1} of ${now.current.ids.length}.`,
          );
        }
      },
    };
  });
  const [context] = useState<List>(() => ({ ...list, help }));
  useLayoutEffect(list.drawn);
  useEffect(() => list.cancel, [list]);

  return (
    <ListContext.Provider value={context}>
      {props.children}
      <span className="sr-only" id={help}>
        Press space to pick this up. While holding it, the up and down arrows
        move it. Press space again to drop it, or escape to put it back.
      </span>
      <span aria-live="assertive" className="sr-only" ref={said} />
    </ListContext.Provider>
  );
}

function useList() {
  const list = useContext(ListContext);
  if (!list) throw new Error("A sortable row belongs inside Sortable.");
  return list;
}

export function SortableItem({
  className,
  disabled = false,
  id,
  ...props
}: Omit<ComponentProps<"li">, "ref"> & { disabled?: boolean; id: string }) {
  const { hold } = useList();
  return (
    <ItemContext.Provider value={id}>
      <li
        className={cn(
          "relative data-dragging:z-10 data-dragging:opacity-85",
          className,
        )}
        data-fixed={disabled ? "" : undefined}
        ref={(node) => {
          hold(id, node);
          return () => hold(id, null);
        }}
        {...props}
      />
    </ItemContext.Provider>
  );
}

export function SortableItemHandle({
  className,
  disabled = false,
  label,
}: {
  className?: string;
  disabled?: boolean;
  label: string;
}) {
  const { help, keys, leave, press } = useList();
  const id = useContext(ItemContext);
  return (
    <button
      aria-describedby={help}
      aria-label={label}
      className={cn(
        "inline-flex size-control shrink-0 cursor-grab touch-none items-center justify-center rounded-control text-mute select-none hover:bg-fill hover:text-ink active:cursor-grabbing disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent",
        focusRing,
        className,
      )}
      data-handle=""
      disabled={disabled}
      onBlur={leave}
      onKeyDown={(event) => keys(id, event)}
      onPointerDown={(event) => press(id, event)}
      type="button"
    >
      <GripVertical aria-hidden="true" className="size-4" />
    </button>
  );
}
