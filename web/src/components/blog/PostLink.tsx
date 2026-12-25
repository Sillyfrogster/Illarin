"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { holdScroll } from "@/lib/view-transitions";

export function PostLink({
  back = false,
  ...link
}: ComponentProps<typeof Link> & { back?: boolean }) {
  return (
    <Link
      {...link}
      onNavigate={holdScroll}
      transitionTypes={[back ? "nav-back" : "nav-forward"]}
    />
  );
}
