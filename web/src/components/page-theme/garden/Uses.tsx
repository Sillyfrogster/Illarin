"use client";

import { useInView } from "framer-motion";
import { type CSSProperties, useRef } from "react";
import { Named } from "@/components/lorebook/InChat";
import { usePage } from "@/components/work-page/page-context";
import { Section } from "@/components/work-page/Section";
import { type Use, usesOf } from "@/lib/lorebook-view";
import { drawn, STEMS, type Stem } from "./Greetings";
import { useParts } from "./use-baked";
import { useGarden } from "./use-garden";

const COUNT = new Intl.NumberFormat("en-US");
const STEM: Record<Use["kind"], Stem> = {
  always: "stem1",
  mentioned: "stem3",
  silent: "stem2",
  off: "stem1",
};

export function Uses() {
  const { content } = usePage();
  const garden = useGarden();
  const bed = useRef<HTMLDivElement>(null);
  const seen = useInView(bed, { once: true, amount: 0.4 });
  useParts(STEMS, useInView(bed, { once: true, margin: "100% 0px" }), bed);
  const uses = usesOf(content.lore);
  return (
    <Section id="chat" title="In a chat">
      <div className="uses" data-seen={seen} ref={bed}>
        {uses.map((one, at) => (
          <div
            className="use"
            data-kind={one.kind}
            key={one.kind}
            style={
              {
                ...drawn(garden, STEM[one.kind]),
                "--late": `${at * 160}ms`,
              } as CSSProperties
            }
          >
            <div aria-hidden="true" className="use-bed">
              <span className="use-plant" />
            </div>
            <div className="use-words">
              <h3>
                <span className="use-count">{COUNT.format(one.total)}</span>{" "}
                {one.label}
              </h3>
              <p>{one.about}</p>
              <Named list={one.named} />
            </div>
          </div>
        ))}
        <span aria-hidden="true" className="use-floor" />
      </div>
    </Section>
  );
}
