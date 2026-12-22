"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { WorkStage } from "@/components/dress/WorkStage";
import { shellClasses } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import { cn, focusRing } from "@/lib/cn";
import { type Dress, dressStyle } from "@/lib/dress";
import { workHref } from "@/lib/work-url";
import type { StageView } from "@/lib/work-view";

export function Lead({
  picks,
}: {
  picks: { dress: Dress; view: StageView }[];
}) {
  const [at, setAt] = useState(0);
  const still = useReducedMotion();
  const pick = picks[at];
  if (!pick) return null;
  return (
    <section
      aria-label="Popular characters"
      className="bg-field transition-colors duration-500"
      style={dressStyle(pick.dress, pick.view.tones)}
    >
      <div className="lg:h-[33rem] lg:overflow-hidden">
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            exit={still ? {} : { opacity: 0, transition: { duration: 0.12 } }}
            key={pick.view.id}
          >
            <WorkStage
              actions={
                <Button asChild className="h-11 px-5" variant="primary">
                  <Link href={workHref(pick.view.id, pick.view.name)}>
                    Open <ArrowRight aria-hidden="true" />
                  </Link>
                </Button>
              }
              creator={
                <Link
                  className="text-ui font-medium text-accent hover:underline"
                  href={`/@${pick.view.creator}`}
                >
                  {pick.view.creator}
                </Link>
              }
              dress={{ ...pick.dress, layout: "right" }}
              lead
              view={pick.view}
            />
          </motion.div>
        </AnimatePresence>
      </div>
      <div className={cn(shellClasses, "pb-6")}>
        <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 lg:grid-cols-4">
          {picks.map(({ view }, index) => (
            <li key={view.id}>
              <button
                aria-pressed={index === at}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-control p-2 text-left transition-colors duration-150 hover:bg-fill aria-pressed:bg-fill",
                  focusRing,
                )}
                onClick={() => setAt(index)}
                type="button"
              >
                {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
                <img
                  alt=""
                  className="h-14 w-11 shrink-0 rounded-chip object-cover object-top"
                  src={view.pictures[0]?.thumb}
                />
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block truncate text-ui font-medium",
                      index === at ? "text-ink" : "text-mute",
                    )}
                  >
                    {view.name}
                  </span>
                  <span className="block truncate text-meta text-mute">
                    {view.creator}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
