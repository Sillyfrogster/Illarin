"use client";

import { Topics } from "@/components/work-page/Topics";
import { usePreset } from "./preset-context";

export const GUIDE = "How to use it";

export function Guide() {
  return <Topics name={GUIDE} topics={usePreset().guide} />;
}
