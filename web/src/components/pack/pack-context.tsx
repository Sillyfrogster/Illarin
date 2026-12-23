"use client";

import { createContext, useContext } from "react";
import { usePage } from "@/components/work-page/page-context";
import type { PackView } from "@/lib/pack-view";

const PackContext = createContext<PackView | null>(null);
export const PackProvider = PackContext.Provider;

export function usePack(): PackView {
  const pack = useContext(PackContext);
  if (!pack) throw new Error("usePack needs a PackFrame above it");
  return pack;
}

export function useFaces() {
  const { picture, theme } = usePage();
  const { people } = usePack();
  return Object.fromEntries(
    people.map((one) => [one.id, picture(theme.faces[one.id] ?? one.picture)]),
  );
}
