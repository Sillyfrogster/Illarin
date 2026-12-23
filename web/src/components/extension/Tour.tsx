"use client";

import { type CSSProperties, useState } from "react";
import { ImageZoom } from "@/components/ui/image-zoom";
import { Chapters } from "@/components/work-page/Browser";
import { Gallery } from "@/components/work-page/Gallery";
import { usePage } from "@/components/work-page/page-context";
import type { Picture } from "@/lib/work-view";

const FEWEST = 2;
const WIDEST = 1.4;

// a tall picture leaves most of the large frame empty, so it stays in the row
export function Tour() {
  const { content, theme, view } = usePage();
  const top = theme.top ?? view.pictures[0]?.id;
  const met = new Set<string>();
  const named = view.pictures.filter((one) => {
    const name = content.captions[one.id]?.trim();
    const tall = one.height > one.width;
    if (!name || tall || one.id === top || one.expression || met.has(name))
      return false;
    met.add(name);
    return true;
  });
  if (named.length < FEWEST || theme.display.gallery !== "row")
    return <Gallery />;
  return (
    <Gallery
      lead={<Shown pictures={named} />}
      without={named.map((one) => one.id)}
    />
  );
}

function Shown({ pictures }: { pictures: Picture[] }) {
  const { content, source } = usePage();
  const [at, setAt] = useState(0);
  const [way, setWay] = useState(1);
  const name = (one: Picture) => content.captions[one.id];
  const now = pictures[Math.min(at, pictures.length - 1)];
  const tallest = Math.min(...pictures.map((one) => one.width / one.height));
  return (
    <div className="book" data-divided="true">
      <Chapters
        chapters={pictures.map((one) => ({ name: name(one) }))}
        here={name(now)}
        label="Pictures"
        onPick={(wanted) => {
          const next = pictures.findIndex((one) => name(one) === wanted);
          setWay(next < at ? -1 : 1);
          setAt(next);
        }}
      />
      <div
        className="tour"
        style={{ "--ratio": Math.max(WIDEST, tallest) } as CSSProperties}
      >
        <div
          className="swap h-full"
          key={now.id}
          style={{ "--way": way } as CSSProperties}
        >
          <ImageZoom
            alt={name(now)}
            className="h-full overflow-hidden rounded-(--corner) [&_[data-rmiz-content]]:h-full [&_[data-rmiz]]:h-full"
            detailSrc={source(now.url)}
            plain
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt={name(now)}
              className="block size-full object-contain object-top-left"
              src={source(now.url)}
            />
          </ImageZoom>
        </div>
      </div>
    </div>
  );
}
