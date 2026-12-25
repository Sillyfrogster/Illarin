"use client";

import { useReducedMotion } from "framer-motion";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { endPageTurn, usePageTurning } from "@/lib/page-turn";

// each lift ends with the wings open, so the beating only stops there and never snaps
export function HomeLink() {
  const turning = usePageTurning();
  const [beating, setBeating] = useState(false);
  const still = useReducedMotion();
  if (turning && !beating) setBeating(true);

  return (
    <>
      <Link
        aria-label="Illarin home"
        className="flex min-h-control shrink-0 items-center rounded-control"
        href="/"
        onAnimationIteration={(event) => {
          if (!turning && event.animationName === "wing-lift")
            setBeating(false);
        }}
      >
        <BrandLogo
          beating={still ? turning : beating}
          className="h-[1.375rem] max-sm:[&>svg+svg]:hidden"
        />
      </Link>
      <output className="sr-only">{turning ? "Loading" : ""}</output>
      <Suspense fallback={null}>
        <Arrival />
      </Suspense>
    </>
  );
}

function Arrival() {
  const pathname = usePathname();
  const search = useSearchParams();
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new address is what says the page arrived
  useEffect(endPageTurn, [pathname, search]);
  return null;
}
