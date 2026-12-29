import { type RefObject, useLayoutEffect, useRef } from "react";
import { scrollerOf } from "@/components/ui/sortable";
import { still } from "@/lib/still";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function useLanding(ids: string[]) {
  const form = useRef<HTMLDivElement>(null);
  const tray = useRef<HTMLDivElement>(null);
  const flying = useRef<{ from: DOMRect; id: string }>(undefined);
  const trayTop = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: A picture lands only when the list changes.
  useLayoutEffect(() => {
    const landing = flying.current;
    flying.current = undefined;
    if (!landing || !form.current || !tray.current) return;
    const by = tray.current.getBoundingClientRect().top - trayTop.current;
    scrollerOf(tray.current).scrollBy({ behavior: "instant", top: by });
    const tile = form.current.querySelector<HTMLElement>(
      `[data-picture="${CSS.escape(landing.id)}"]`,
    );
    if (!tile || still()) return;
    const { from } = landing;
    const to = tile.getBoundingClientRect();
    const x = from.x + from.width / 2 - to.x - to.width / 2;
    const y = from.y + from.height / 2 - to.y - to.height / 2;
    tile.style.zIndex = "2";
    tile.animate(
      [
        {
          translate: `${x}px ${y}px`,
          scale: String(from.height / to.height),
        },
        { translate: "0 0", scale: "1" },
      ],
      { duration: 420, easing: EASE },
    ).onfinish = () => {
      tile.style.zIndex = "";
    };
  }, [ids.join()]);

  return {
    form,
    tray,
    land: (id: string, from: DOMRect) => {
      trayTop.current = tray.current?.getBoundingClientRect().top ?? 0;
      flying.current = { from, id };
    },
  };
}

export function useSliding(list: RefObject<HTMLElement | null>, key: string) {
  const before = useRef(new Map<string, { x: number; y: number }>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: Tiles move only when the list changes.
  useLayoutEffect(() => {
    const now = new Map<string, { x: number; y: number }>();
    for (const tile of list.current?.querySelectorAll<HTMLElement>(
      "[data-tile]",
    ) ?? []) {
      const at = { x: tile.offsetLeft, y: tile.offsetTop };
      const name = tile.dataset.tile ?? "";
      const was = before.current.get(name);
      now.set(name, at);
      if (!was || still() || (was.x === at.x && was.y === at.y)) continue;
      tile.animate(
        was.y === at.y
          ? [{ translate: `${was.x - at.x}px` }, { translate: "0" }]
          : [{ opacity: 0 }, { opacity: 1 }],
        { duration: 260, easing: EASE },
      );
    }
    before.current = now;
  }, [key]);
}

export const shapeOf = (width?: number, height?: number) =>
  width && height ? Math.min(Math.max(width / height, 0.62), 1.8) : 0.75;

export function tileButton(list: HTMLElement | null, at: number) {
  const buttons = list?.querySelectorAll<HTMLElement>("[data-tile] button");
  return buttons?.[Math.min(at, buttons.length - 1)];
}
