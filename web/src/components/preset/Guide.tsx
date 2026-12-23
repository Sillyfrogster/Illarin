"use client";

import { useState } from "react";
import { RichText } from "@/components/ui/RichText";
import { Chapters } from "@/components/work-page/Browser";
import { Fold, Section } from "@/components/work-page/Section";
import type { Guide as Written } from "@/lib/preset-view";
import { usePreset } from "./preset-context";

export const guideName = (guide: Written[]) =>
  guide.every((one) => one.links) ? "Links" : "How to use it";

export function Guide() {
  const { guide } = usePreset();
  const [picked, setPicked] = useState(0);
  const shown = guide[picked];
  if (!shown) return null;
  const divided = guide.length > 1;
  const name = (at: number) => guide[at].title || "Start here";
  return (
    <Section id="guide" title={guideName(guide)}>
      <div className="book" data-divided={divided}>
        {divided ? (
          <Chapters
            chapters={guide.map((_, at) => ({ name: name(at) }))}
            here={name(picked)}
            label="Instructions"
            onPick={(wanted) =>
              setPicked(guide.findIndex((_, at) => name(at) === wanted))
            }
          />
        ) : null}
        <div className="swap max-w-[46rem] min-w-0" key={picked}>
          {divided ? (
            <h3 className="mb-4 text-article font-semibold text-ink">
              {name(picked)}
            </h3>
          ) : null}
          <Fold height={460}>
            <RichText className="reading text-ink/90" text={shown.text} />
          </Fold>
        </div>
      </div>
    </Section>
  );
}
