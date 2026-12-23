"use client";

import { useState } from "react";
import { Browser } from "@/components/work-page/Browser";
import { EntryPreview } from "@/components/work-page/EntryPreview";
import { usePage } from "@/components/work-page/page-context";
import { Deal, Section } from "@/components/work-page/Section";
import type { LoomKind } from "@/lib/pack-view";
import type { LoreEntry } from "@/lib/page-view";
import { usePack } from "./pack-context";
import { Written } from "./Written";

const FEW = 9;
const MARKS = /(\{\{[\s\S]*?\}\}|<\/?[^<>\n]{1,60}>)/;
const ONE: Record<LoomKind, string> = {
  "Narrative styles": "Narrative style",
  Utilities: "Utility",
  Retrofits: "Retrofit",
};

export function Loom() {
  const { content } = usePage();
  const { looms } = usePack();
  const [picked, setPicked] = useState<string>();
  const all = looms.flatMap((one) => one.entries);
  if (all.length > FEW)
    return (
      <Browser
        all="See all items"
        chapters={looms}
        first={picked}
        id="loom"
        onPick={setPicked}
        searched={content.lore}
        searchTitle="In this pack"
        title="Loom items"
      />
    );
  return (
    <Section id="loom" title="Loom items">
      <div className="book" data-divided="false">
        <Deal as="ul" className="hand">
          {all.map((one, place) => (
            <EntryPreview
              entry={one}
              key={one.id}
              note={ONE[one.chapter as LoomKind]}
              place={place}
              query=""
            />
          ))}
        </Deal>
      </div>
    </Section>
  );
}

// an item is a prompt, so it is shown as written with its codes marked
export function Reading({ entry }: { entry: LoreEntry }) {
  const { people } = usePack();
  const person = people.find((one) => one.id === entry.id);
  if (person) return <Written parts={person.parts} />;
  return (
    <>
      <p className="mt-3 text-ui text-mute">{ONE[entry.chapter as LoomKind]}</p>
      <p className="reading mt-7 whitespace-pre-wrap text-ink/90">
        {entry.text.split(MARKS).map((part, at) =>
          at % 2 ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: Pieces follow the writing.
            <span className="text-accent/85" key={at}>
              {part}
            </span>
          ) : (
            part
          ),
        )}
      </p>
    </>
  );
}
