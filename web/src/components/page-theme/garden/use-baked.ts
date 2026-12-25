"use client";

import { type RefObject, useEffect, useState } from "react";
import type { Order } from "./bake";
import { bake } from "./gardener";
import { PARTS, type Part, sizeOf } from "./parts";
import { useGarden } from "./use-garden";

// the reader opens outside the page, so what both use is kept on the document
export function useParts(
  names: readonly Part[],
  on: boolean,
  inside?: RefObject<HTMLElement | null>,
) {
  const garden = useGarden();
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const to = inside?.current?.closest("section") ?? root;
    const density = Math.min(devicePixelRatio, 2);
    const orders = names.map((name) => PARTS[name](garden, density));
    return bake(orders, (urls) => {
      names.forEach((name, at) => {
        const { h, w } = sizeOf(name, garden);
        if (!urls[at]) {
          root.dataset.bare = "";
          return;
        }
        to.style.setProperty(`--${name}`, `url("${urls[at]}")`);
        to.style.setProperty(`--${name}-w`, String(w));
        to.style.setProperty(`--${name}-h`, String(h));
      });
    });
  }, [garden, inside, names, on]);
}

export function dropParts() {
  const root = document.documentElement;
  delete root.dataset.bare;
  for (const name in PARTS)
    for (const part of ["", "-w", "-h"])
      root.style.removeProperty(`--${name}${part}`);
}

export function useBaked(order?: Order): string | undefined {
  const [url, setUrl] = useState<string>();
  const asked = order && JSON.stringify(order);
  useEffect(() => {
    if (asked) return bake([JSON.parse(asked)], ([made]) => setUrl(made));
  }, [asked]);
  return url;
}
