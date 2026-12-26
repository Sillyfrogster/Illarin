"use client";

import { useReducedMotion } from "framer-motion";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/** Anything already on screen has nothing to arrive from. */
const BELOW_THE_FOLD = 0.92;

/** Arrive settles a block into view, and rests visible so nothing is left hidden. */
export function Arrive({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const node = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(false);
  const still = useReducedMotion();

  useLayoutEffect(() => {
    const here = node.current;
    if (!here || still) return;
    if (
      here.getBoundingClientRect().top <
      window.innerHeight * BELOW_THE_FOLD
    ) {
      setWaiting(false);
      return;
    }

    setWaiting(true);
    const follow = new IntersectionObserver(
      ([seen]) => {
        if (!seen.isIntersecting) return;
        setWaiting(false);
        follow.disconnect();
      },
      { rootMargin: "0px 0px -60px 0px" },
    );
    follow.observe(here);
    return () => follow.disconnect();
  }, [still]);

  return (
    <div
      className={cn(
        "motion-safe:transition-[opacity,translate] motion-safe:duration-240 motion-safe:ease-[var(--ease-wipe)]",
        waiting && "translate-y-[18px] opacity-0",
        className,
      )}
      data-waiting={waiting || undefined}
      ref={node}
    >
      {children}
    </div>
  );
}
