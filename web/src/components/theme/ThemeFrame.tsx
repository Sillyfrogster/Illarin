"use client";

import { useMemo } from "react";
import { Gallery } from "@/components/work-page/Gallery";
import { type FrameParts, PageFrame } from "@/components/work-page/PageFrame";
import type { Built, Parts } from "@/components/work-page/page-context";
import { Topics, topicsName } from "@/components/work-page/Topics";
import { TwinLink, TwinOption, useTwin } from "@/components/work-page/Twin";
import { Values } from "@/components/work-page/Values";
import { Code, Reading } from "./Code";
import { Colors } from "./Colors";
import { Screens, ShotChoices } from "./Screens";
import { type Theme, ThemeProvider, useTheme } from "./theme-context";

const NONE: Parts = { title: "", all: [] };
const NOTES = "Creator’s notes";

function Notes() {
  return <Topics name={NOTES} topics={useTheme().topics} />;
}

function Details() {
  return <Values id="details" title="Details" values={useTheme().details} />;
}

function Lead() {
  const twin = useTwin(useTheme().twins);
  return twin ? (
    <div className="text-ink/75">
      <TwinLink twin={twin} />
    </div>
  ) : null;
}

function LeadOptions() {
  const { twins } = useTheme();
  return <TwinOption name="Same theme for another app" twins={twins} />;
}

export function ThemeFrame({ look, ...frame }: FrameParts & { look: Theme }) {
  const pictures = frame.view.pictures.length;
  const built = useMemo(() => {
    const sections: Built[] = [];
    if (look.shots.length)
      sections.push({
        id: "app",
        label: `In ${look.app}`,
        Draw: Screens,
        Options: ShotChoices,
      });
    if (pictures > 1)
      sections.push({ id: "gallery", label: "Gallery", Draw: Gallery });
    if (look.topics.length)
      sections.push({
        id: "guide",
        label: topicsName(look.topics, NOTES),
        Draw: Notes,
      });
    if (look.palettes.length)
      sections.push({ id: "colors", label: "Colors", Draw: Colors });
    if (look.details.length)
      sections.push({
        id: "details",
        label: "Details",
        Draw: Details,
        last: true,
      });
    if (look.lore.length)
      sections.push({ id: "code", label: "Code", Draw: Code, last: true });
    return sections;
  }, [look, pictures]);
  return (
    <ThemeProvider value={look}>
      <PageFrame
        {...frame}
        built={built}
        content={look}
        Lead={Lead}
        LeadOptions={LeadOptions}
        parts={NONE}
        Reading={Reading}
      />
    </ThemeProvider>
  );
}
