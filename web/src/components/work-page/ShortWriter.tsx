"use client";

import type { ComponentProps } from "react";
import { Writer } from "@/components/ui/writer/Writer";

// writing in the narrow panel beside the page
export function ShortWriter(
  props: Omit<ComponentProps<typeof Writer>, "className" | "kit">,
) {
  return (
    <Writer
      {...props}
      className="rounded-(--radius-control) bg-fill p-3.5 text-ui leading-relaxed text-ink focus-within:ring-2 focus-within:ring-accent"
      kit="short"
    />
  );
}
