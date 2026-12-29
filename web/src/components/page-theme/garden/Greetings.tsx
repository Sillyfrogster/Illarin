"use client";

import { useInView } from "framer-motion";
import { type CSSProperties, useRef } from "react";
import { useCharacter } from "@/components/character/character-context";
import {
  NewGreeting,
  useGreeting,
  Written,
} from "@/components/character/Greetings";
import { usePage } from "@/components/work-page/page-context";
import { Fold, Section, useArrived } from "@/components/work-page/Section";
import { Told } from "@/components/work-page/Told";
import { cn, focusRing } from "@/lib/cn";
import type { Garden } from "@/lib/garden";
import { STEM_FRAMES } from "./parts";
import { PLANTS } from "./plants";
import { useParts } from "./use-baked";
import { useGarden } from "./use-garden";

export const STEMS = ["stem1", "stem3", "stem2"] as const;
export type Stem = (typeof STEMS)[number];
const SIZES = [1, 0.86, 1.05, 0.93, 1.1, 0.89, 1.02];
const LONG = 460;
const FEW = 5;

export function drawn({ roles }: Garden, stem: Stem) {
  const { h, root, w } = PLANTS[roles[stem].plant] ?? {};
  return {
    "--strip": `var(--${stem})`,
    "--w": w,
    "--h": h,
    "--frames": STEM_FRAMES,
    "--root": root,
  } as CSSProperties;
}

export function Greetings() {
  const { picture, source, theme } = usePage();
  const garden = useGarden();
  const { openings } = useCharacter();
  const [at, setAt] = useGreeting();
  const bed = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const arrived = useArrived(text, 0.15);
  const seen = useInView(bed, { once: true, amount: 0.6 });
  useParts(STEMS, useInView(bed, { once: true, margin: "100% 0px" }), bed);
  const now = openings[Math.min(at, openings.length - 1)];
  if (!now) return null;
  const shown = picture(theme.greetings[now.id]);
  const many = openings.length > 1;
  return (
    <Section id="greetings" title={many ? "Greetings" : "Greeting"}>
      <div className="row" data-few={openings.length <= FEW} data-seen={seen}>
        <div className="row-ground" ref={bed}>
          <ol className="row-bed">
            {openings.map((one, index) => (
              <li key={one.title}>
                <button
                  aria-label={`Greeting ${index + 1}: ${one.title}`}
                  aria-pressed={index === at}
                  className={cn("row-flower", focusRing)}
                  disabled={!many}
                  onClick={() => setAt(index)}
                  style={
                    {
                      ...drawn(garden, STEMS[index % STEMS.length]),
                      "--size": SIZES[index % SIZES.length],
                      "--late": `${(index % 9) * 70}ms`,
                    } as CSSProperties
                  }
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className="row-plant"
                    data-flip={index % 4 > 1}
                  />
                  {many ? (
                    <span className="row-number">{index + 1}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ol>
          <span aria-hidden="true" className="row-floor" />
        </div>
        <div className="row-told" data-pictured={Boolean(shown)}>
          <div
            className={cn(
              "min-w-0",
              arrived ? "stream" : "motion-safe:opacity-0",
            )}
            ref={text}
          >
            <Written at={now.at} key={at}>
              <Fold height={LONG}>
                <Told stream text={now.text} />
              </Fold>
            </Written>
            <NewGreeting />
          </div>
          {shown ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="row-picture swap"
              key={shown.id}
              src={source(shown.url)}
            />
          ) : null}
        </div>
      </div>
    </Section>
  );
}
