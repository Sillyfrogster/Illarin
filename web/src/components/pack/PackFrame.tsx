"use client";

import { useMemo } from "react";
import { Gallery } from "@/components/work-page/Gallery";
import { type FrameParts, PageFrame } from "@/components/work-page/PageFrame";
import type { Built, Parts } from "@/components/work-page/page-context";
import { Scripts } from "@/components/work-page/Scripts";
import { Topics, topicsName } from "@/components/work-page/Topics";
import { type PackView, PEOPLE } from "@/lib/pack-view";
import { FacePictures, Lineup } from "./Lineup";
import { Loom, Reading } from "./Loom";
import { PackProvider, useFaces, usePack } from "./pack-context";
import { Use } from "./Use";

const NONE: Parts = { title: "", all: [] };
const NOTES = "Creator’s notes";

function Notes() {
  return <Topics name={NOTES} topics={usePack().topics} />;
}

function Pictures() {
  const shown = Object.values(useFaces()).flatMap((one) => one?.id ?? []);
  return <Gallery without={shown} />;
}

export function PackFrame({ pack, ...frame }: FrameParts & { pack: PackView }) {
  const { start, view } = frame;
  const faces = new Set(
    pack.people.flatMap((one) => start.faces[one.id] ?? one.picture ?? []),
  );
  const pictures = view.pictures.filter(
    (one, at) =>
      !faces.has(one.id) && (start.top ? one.id !== start.top : at > 0),
  ).length;
  const built = useMemo(() => {
    const sections: Built[] = [];
    if (pack.people.length)
      sections.push({
        id: "people",
        label: pack.people.length === 1 ? pack.people[0].name : PEOPLE,
        Draw: Lineup,
        Options: FacePictures,
      });
    if (pack.looms.length)
      sections.push({ id: "loom", label: "Loom items", Draw: Loom });
    if (pack.lore.some((one) => one.script))
      sections.push({ id: "scripts", label: "Regex scripts", Draw: Scripts });
    if (pack.topics.length)
      sections.push({
        id: "guide",
        label: topicsName(pack.topics, NOTES),
        Draw: Notes,
      });
    if (pictures)
      sections.push({ id: "gallery", label: "Gallery", Draw: Pictures });
    if (pack.lore.length)
      sections.push({ id: "use", label: "In Lumiverse", Draw: Use });
    return sections;
  }, [pack, pictures]);
  return (
    <PackProvider value={pack}>
      <PageFrame
        {...frame}
        built={built}
        content={pack}
        parts={NONE}
        Reading={Reading}
      />
    </PackProvider>
  );
}
