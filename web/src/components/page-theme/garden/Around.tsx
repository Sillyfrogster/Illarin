"use client";

import { useInView } from "framer-motion";
import { type ReactNode, useRef } from "react";
import { usePage } from "@/components/work-page/page-context";
import { Bed } from "./Bed";
import { layEnd, layWalk } from "./scenes";

export function Around({ children, id }: { children: ReactNode; id: string }) {
  const { theme, view } = usePage();
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, amount: 0.3 });
  if (id !== "gallery" || view.type === "extension" || !theme.garden.gallery)
    return children;
  return (
    <div className="walk garden-field" ref={box}>
      {children}
      <div aria-hidden="true" className="walk-front">
        <Bed grows={seen ? "grow" : "wait"} lay={layWalk} />
      </div>
    </div>
  );
}

export function Ending() {
  const { theme } = usePage();
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, amount: 0.35 });
  if (!theme.garden.ending) return null;
  return (
    <div aria-hidden="true" className="garden-end garden-field" ref={box}>
      <Bed grows={seen ? "grow" : "wait"} lay={layEnd} />
    </div>
  );
}
