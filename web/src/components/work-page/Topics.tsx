"use client";

import { useState } from "react";
import { RichText } from "@/components/ui/RichText";
import type { Topic } from "@/lib/page-view";
import { Chapters } from "./Browser";
import { Editable } from "./Editable";
import { usePage } from "./page-context";
import { Fold, Section } from "./Section";

export function topicsName(topics: Topic[], name: string) {
  if (topics.length === 1 && topics[0].title) return topics[0].title;
  return topics.every((one) => one.links) ? "Links" : name;
}

export function Topics({
  name: called,
  topics,
}: {
  name: string;
  topics: Topic[];
}) {
  const { open } = usePage();
  const [picked, setPicked] = useState(0);
  const shown = topics[picked];
  if (!shown) return null;
  const { entry } = shown;
  const divided = topics.length > 1;
  const name = (at: number) => topics[at].title || "Start here";
  return (
    <Section id="guide" title={topicsName(topics, called)}>
      <div className="book" data-divided={divided}>
        {divided ? (
          <Chapters
            chapters={topics.map((_, at) => ({ name: name(at) }))}
            here={name(picked)}
            label="Instructions"
            onPick={(wanted) =>
              setPicked(topics.findIndex((_, at) => name(at) === wanted))
            }
          />
        ) : null}
        <div className="swap max-w-[46rem] min-w-0" key={picked}>
          {divided ? (
            <h3 className="mb-4 text-article font-semibold text-ink">
              {name(picked)}
            </h3>
          ) : null}
          <Editable
            label={shown.title || called}
            onEdit={entry ? () => open(entry) : undefined}
            spot={shown.spot}
          >
            <Fold height={460}>
              <RichText
                className="reading text-ink/90"
                text={shown.text}
                belowHeading={divided ? 3 : 2}
              />
            </Fold>
          </Editable>
        </div>
      </div>
    </Section>
  );
}
