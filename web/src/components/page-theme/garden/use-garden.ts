"use client";

import { useMemo } from "react";
import { usePage } from "@/components/work-page/page-context";
import { NO_COVER } from "@/lib/dyes";
import { gardenOf } from "@/lib/garden";

export function useGarden() {
  const { theme, view } = usePage();
  return useMemo(
    () => gardenOf(view.id, view.dyes ?? NO_COVER, theme.garden),
    [theme.garden, view.dyes, view.id],
  );
}
