"use client";

import { Values } from "@/components/work-page/Values";
import { usePreset } from "./preset-context";

export function Settings() {
  return (
    <Values id="settings" title="Settings" values={usePreset().settings} />
  );
}
