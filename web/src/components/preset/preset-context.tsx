"use client";

import { createContext, useContext } from "react";
import type { LoreChapter } from "@/lib/page-view";
import type { PresetView } from "@/lib/preset-view";

export type Preset = Omit<PresetView, "steady"> & {
  steady: LoreChapter[];
  twins: { app: string; id: string; name: string }[];
};

const PresetContext = createContext<Preset | null>(null);
export const PresetProvider = PresetContext.Provider;

export function usePreset(): Preset {
  const preset = useContext(PresetContext);
  if (!preset) throw new Error("usePreset needs a PresetFrame above it");
  return preset;
}
