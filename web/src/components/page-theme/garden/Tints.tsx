"use client";

import { useInView } from "framer-motion";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { Colors } from "@/components/theme/Colors";
import { useTheme } from "@/components/theme/theme-context";
import { petalOf } from "@/lib/dyes";
import { bake } from "./gardener";
import { headOf, portrait } from "./parts";
import { useGarden } from "./use-garden";

const HEX = /^#[0-9a-f]{6}/i;

export function Tints() {
  const { dyes, flower } = useGarden();
  const { palettes } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const near = useInView(box, { once: true, margin: "100% 0px" });
  const [blooms, setBlooms] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!near) return;
    const values = new Set(
      palettes.flatMap((one) => one.colors.map((color) => color.value)),
    );
    const leaving = [...values].flatMap((value, at) => {
      const [hex] = HEX.exec(value) ?? [];
      if (!hex) return [];
      const one = { dye: petalOf(hex), plant: headOf(flower, at) };
      const show = ([url]: (string | undefined)[]) => {
        if (url) setBlooms((before) => ({ ...before, [value]: url }));
      };
      return [bake([portrait(one, dyes.leaf, 120)], show)];
    });
    return () => {
      for (const leave of leaving) leave();
    };
  }, [dyes.leaf, flower, near, palettes]);
  return (
    <div ref={box}>
      <Colors
        paint={(value) =>
          blooms[value]
            ? ({ "--bloom": `url("${blooms[value]}")` } as CSSProperties)
            : undefined
        }
      />
    </div>
  );
}
