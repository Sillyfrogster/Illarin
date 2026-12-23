"use client";

import { useState } from "react";
import { Browser } from "@/components/work-page/Browser";
import { usePage } from "@/components/work-page/page-context";
import { usePreset } from "./preset-context";

export function Prompts() {
  const { lore } = usePage().content;
  const { choices, steady } = usePreset();
  const [picked, pick] = useState<string>();
  const first = steady.find((one) => one.entries.length > 2) ?? steady[0];
  const optional = choices.some((one) => one.options.some((two) => two.entry));
  return (
    <Browser
      all="Read the prompts"
      chapters={steady}
      first={picked ?? first?.name}
      id="prompts"
      onPick={pick}
      searched={lore}
      searchTitle="Prompts"
      title={optional ? "Always on" : "Prompts"}
    />
  );
}
