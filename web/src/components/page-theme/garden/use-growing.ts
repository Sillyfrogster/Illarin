"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { still } from "@/lib/still";
import type { Grows, Told } from "./stage";

export type Growing = "waiting" | "growing" | "grown" | "there";

const COVER_MS = 420;

// a garden grows once, and is simply there when someone comes back to the work
const grown = new Set<string>();

export const GROWS: Record<Growing, Grows> = {
  waiting: "wait",
  growing: "grow",
  grown: "grow",
  there: "there",
};

export function useGrowing(id: string, beds: number) {
  const [now, setNow] = useState<Growing>(() =>
    grown.has(id) ? "there" : "waiting",
  );
  const [ready, setReady] = useState(0);
  const came = useRef(0);
  const done = useRef(0);
  useEffect(() => {
    came.current = performance.now();
    if (still()) setNow("there");
  }, []);
  useEffect(() => {
    if (ready < beds || now !== "waiting") return;
    const left = came.current + COVER_MS - performance.now();
    const timer = setTimeout(() => setNow("growing"), Math.max(0, left));
    return () => clearTimeout(timer);
  }, [beds, now, ready]);
  const told = useCallback(
    (one: Told) => {
      if (one === "ready") setReady((count) => count + 1);
      if (one === "failed") setNow("there");
      if (one === "grown") done.current += 1;
      if (one !== "grown" || done.current < beds) return;
      grown.add(id);
      setNow((before) => (before === "growing" ? "grown" : before));
    },
    [beds, id],
  );
  return { now, told };
}
