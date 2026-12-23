"use client";

import { Choices } from "@/components/work-page/Choices";
import { usePreset } from "./preset-context";

export function Options() {
  return (
    <Choices
      called="options"
      choices={usePreset().choices}
      id="options"
      off="Off"
      on="On when you get it"
      title="Options"
    />
  );
}
