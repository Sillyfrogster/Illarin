"use client";

import { useInView } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { type CSSProperties, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Editable } from "@/components/work-page/Editable";
import { usePage } from "@/components/work-page/page-context";
import { Section } from "@/components/work-page/Section";
import { linked, Term } from "@/components/work-page/Told";
import { useBook, usePassage } from "./book-context";

const SPARE = 160;

export function Passage() {
  const { editing, lore, open } = usePage();
  const { spent } = useBook();
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, margin: "0px 0px -40% 0px" });
  const { entry, told } = usePassage();
  if (!entry || !told.length)
    return editing ? (
      <Section id="world">
        <p className="text-mute">Pick an entry in the panel.</p>
      </Section>
    ) : null;
  const more = entry.text.length > told.join(" ").length + spent.length + SPARE;
  const met = new Set([entry.id]);
  let place = 0;
  return (
    <Section id="world">
      <Editable
        className="edits-left"
        label={entry.name}
        onEdit={() => open(entry.id)}
      >
        <div className="passage" data-seen={seen} ref={box}>
          {told.map((line) => (
            <p key={line}>
              {linked(line, lore, met, (other, words) => (
                <Term entry={other}>
                  <span
                    className="lit"
                    style={{ "--n": place++ } as CSSProperties}
                  >
                    {words}
                  </span>
                </Term>
              ))}
            </p>
          ))}
        </div>
      </Editable>
      {more ? (
        <Button
          className="mt-8 max-w-full font-semibold"
          onClick={() => open(entry.id)}
        >
          <span className="truncate">Read {entry.name}</span>
          <ArrowRight aria-hidden="true" />
        </Button>
      ) : null}
    </Section>
  );
}
