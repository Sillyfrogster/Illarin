"use client";

import { useState } from "react";
import { Section } from "@/components/work-page/Section";
import type { PlaceKind } from "@/lib/extension-view";
import { useExtension } from "./extension-context";
import { Sketch } from "./Sketch";

const names = new Intl.ListFormat("en-US", { type: "conjunction" });

const WORDS: Record<PlaceKind, { alone: string; where: string }> = {
  drawer: { alone: "Its own tab", where: "A tab in the side drawer" },
  extras: {
    alone: "Its own button",
    where: "In the Extras menu beside the message box",
  },
  widget: {
    alone: "A floating widget",
    where: "Stays on top of the app, and you can drag it",
  },
  dock: { alone: "Its own panel", where: "Fixed to one side of the app" },
  layer: {
    alone: "A layer over the app",
    where: "Drawn on top of every page",
  },
  settings: { alone: "Its own settings", where: "A tab in Settings" },
  character: {
    alone: "In the character editor",
    where: "A tab in the character editor",
  },
  connection: {
    alone: "In the connection editor",
    where: "A tab in the connection editor",
  },
  preset: {
    alone: "In the preset editor",
    where: "A tab in the preset editor",
  },
  toolbar: {
    alone: "In the preset editor",
    where: "A button in the preset editor",
  },
};

export function Places() {
  const { adds, app, places } = useExtension();
  const [over, setOver] = useState<PlaceKind>();
  const drawn = places.some((one) =>
    /drawer|extras|widget|dock|layer/.test(one.kind),
  );
  const list = [
    ...places.map(({ kind, names: own }) => ({
      key: kind as string,
      kind,
      title: own.length ? names.format(own) : WORDS[kind].alone,
      line: WORDS[kind].where,
    })),
  ];
  return (
    <Section id="places" title={`In ${app}`}>
      <div className="places" data-drawn={drawn}>
        {drawn ? (
          <Sketch kinds={places.map((one) => one.kind)} over={over} />
        ) : null}
        <dl className="m-0 grid content-start gap-6">
          {list.map((one) => (
            <div
              key={one.key}
              onPointerEnter={() => setOver(one.kind)}
              onPointerLeave={() => setOver(undefined)}
            >
              <dt className="text-[1.125rem] leading-snug font-semibold text-ink [overflow-wrap:anywhere]">
                {one.title}
              </dt>
              <dd className="m-0 mt-1 text-ink/70">{one.line}</dd>
            </div>
          ))}
          {adds.map((one) => (
            <div key={one.name}>
              <dt className="text-[1.125rem] leading-snug font-semibold text-ink">
                {one.name}
              </dt>
              <dd className="m-0 mt-1 text-ink/70 [overflow-wrap:anywhere]">
                {one.values.join(", ")}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  );
}
