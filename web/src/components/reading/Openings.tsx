"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { cn, focusRing } from "@/lib/cn";
import type { Turn } from "@/lib/work-view";
import { Clamp } from "./Clamp";
import { Story } from "./Story";

function Face({ name, picture }: { name: string; picture?: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-fill text-ui text-mute"
    >
      {picture ? (
        // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
        <img
          alt=""
          className="size-full object-cover object-top"
          src={picture}
        />
      ) : (
        name.slice(0, 1)
      )}
    </span>
  );
}

function start(text: string): string {
  return text
    .replace(/<[^>]+>|[*#_`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 130);
}

export function Openings({
  name,
  picture,
  texts,
}: {
  name: string;
  picture?: string;
  texts: string[];
}) {
  const [at, setAt] = useState(0);
  const several = texts.length > 1;
  return (
    <div
      className={cn(
        "grid items-start gap-x-10 gap-y-6",
        several && "lg:grid-cols-[21rem_minmax(0,1fr)]",
      )}
    >
      {several ? (
        <ol className="m-0 flex list-none gap-2 p-0 max-lg:-mx-(--gutter) max-lg:overflow-x-auto max-lg:px-(--gutter) lg:max-h-[36rem] lg:flex-col lg:overflow-y-auto">
          {texts.map((text, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Openings keep their order and hold no state.
            <li className="max-lg:w-60 max-lg:shrink-0" key={index}>
              <button
                aria-pressed={index === at}
                className={cn(
                  "flex w-full cursor-pointer gap-4 rounded-control px-4 py-3 text-left transition-colors duration-150 hover:bg-fill aria-pressed:bg-accent-wash",
                  focusRing,
                )}
                onClick={() => setAt(index)}
                type="button"
              >
                <span
                  className={cn(
                    "dress-name w-5 shrink-0 text-[1.375rem] leading-tight",
                    index === at ? "text-accent" : "text-mute",
                  )}
                >
                  {index + 1}
                </span>
                <span
                  className={cn(
                    "line-clamp-2 text-ui leading-snug",
                    index === at ? "text-ink" : "text-mute",
                  )}
                >
                  {start(text)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <AnimatePresence initial={false} mode="wait">
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          className="flex min-w-0 gap-4"
          exit={{ opacity: 0, transition: { duration: 0.08 } }}
          initial={{ opacity: 0, y: 10 }}
          key={at}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <Face name={name} picture={picture} />
          <div className="min-w-0 max-w-[46rem] flex-1 rounded-[18px] rounded-tl-[4px] bg-plane px-6 py-5 text-article text-ink/90 max-sm:px-4">
            <p className="mb-2 text-ui font-semibold text-ink">{name}</p>
            <Clamp height={430}>
              <Story text={texts[at]} />
            </Clamp>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export function Talk({
  name,
  picture,
  turns,
}: {
  name: string;
  picture?: string;
  turns: Turn[];
}) {
  return (
    <Clamp height={520}>
      <ol className="m-0 flex max-w-[52rem] list-none flex-col gap-4 p-0">
        {turns.slice(0, 24).map((turn, at) => (
          <li
            className={cn("flex gap-3.5", turn.mine && "justify-end")}
            // biome-ignore lint/suspicious/noArrayIndexKey: Turns keep their order and hold no state.
            key={at}
          >
            {turn.mine ? null : <Face name={name} picture={picture} />}
            <div
              className={cn(
                "max-w-[38rem] rounded-[18px] px-5 py-3.5 text-article text-ink/90",
                turn.mine
                  ? "rounded-br-[4px] bg-accent-wash"
                  : "rounded-tl-[4px] bg-plane",
              )}
            >
              <Story text={turn.text} />
            </div>
          </li>
        ))}
      </ol>
    </Clamp>
  );
}
