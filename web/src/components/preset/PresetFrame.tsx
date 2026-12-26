"use client";

import { useMemo } from "react";
import { Gallery } from "@/components/work-page/Gallery";
import { type FrameParts, PageFrame } from "@/components/work-page/PageFrame";
import type { Built, Parts } from "@/components/work-page/page-context";
import { Scripts } from "@/components/work-page/Scripts";
import { topicsName } from "@/components/work-page/Topics";
import type { PresetView } from "@/lib/preset-view";
import { GUIDE, Guide } from "./Guide";
import { Lead, LeadOptions, SampleReply } from "./Lead";
import { Options } from "./Options";
import { Prompts } from "./Prompts";
import { type Preset, PresetProvider } from "./preset-context";
import { Reading } from "./Reading";
import { Reply } from "./Reply";
import { Settings } from "./Settings";

const NONE: Parts = { title: "", all: [] };

export function PresetFrame({
  preset,
  twins,
  ...frame
}: FrameParts & { preset: PresetView; twins: Preset["twins"] }) {
  const pictures = frame.view.pictures.length;
  const whole = useMemo<Preset>(() => {
    const entries = new Map(preset.lore.map((one) => [one.id, one]));
    return {
      ...preset,
      twins,
      steady: preset.steady.map(({ ids, name }) => ({
        name,
        entries: ids.flatMap((id) => entries.get(id) ?? []),
      })),
    };
  }, [preset, twins]);
  const built = useMemo(() => {
    const sections: Built[] = [
      {
        id: "reply",
        label: "In a reply",
        Draw: Reply,
        Options: SampleReply,
        unlisted: !preset.drawable,
      },
    ];
    if (preset.guide.length)
      sections.push({
        id: "guide",
        label: topicsName(preset.guide, GUIDE),
        Draw: Guide,
        last: preset.guide.every((one) => one.links),
      });
    if (preset.choices.length)
      sections.push({ id: "options", label: "Options", Draw: Options });
    if (preset.steady.length)
      sections.push({ id: "prompts", label: "Prompts", Draw: Prompts });
    if (pictures > 1)
      sections.push({ id: "gallery", label: "Gallery", Draw: Gallery });
    if (!preset.drawable && preset.lore.some((one) => one.script))
      sections.push({
        id: "scripts",
        label: "Regex scripts",
        Draw: Scripts,
        last: true,
      });
    if (preset.settings.length)
      sections.push({
        id: "settings",
        label: "Settings",
        Draw: Settings,
        last: true,
      });
    return sections;
  }, [preset, pictures]);
  return (
    <PresetProvider value={whole}>
      <PageFrame
        {...frame}
        built={built}
        content={preset}
        Lead={Lead}
        LeadOptions={LeadOptions}
        parts={NONE}
        Reading={Reading}
      />
    </PresetProvider>
  );
}
