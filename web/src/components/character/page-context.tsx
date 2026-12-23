"use client";

import { type CSSProperties, createContext, useContext } from "react";
import type { CharacterView, LoreEntry } from "@/lib/character-view";
import type { Added, PageTheme } from "@/lib/page-theme";
import type { Picture, StageView } from "@/lib/work-view";
import type { From } from "./glide";

export type LoreIndex = {
  pattern: RegExp | null;
  find: (words: string) => LoreEntry | undefined;
};

export type Part = Partial<PageTheme>;

export type Change = (part: Part, how?: "move" | From) => void;

export type Page = {
  view: StageView;
  character: CharacterView;
  theme: PageTheme;
  lore: LoreIndex;
  sections: string[];
  entry?: string;
  open: (entry: string) => void;
  close: () => void;
  dressed: CSSProperties;
  art?: string;
  setArt: (id?: string) => void;
  picture: (id?: string) => Picture | undefined;
  source: (url: string) => string;
  clear: boolean;
  show: () => void;
  editing: boolean;
  picked?: string;
  pick: (id?: string) => void;
  change: Change;
  add: (kind: Added["kind"], at: number) => void;
  move: (id: string, by: number) => void;
  drop: (id: string) => void;
};

const PageContext = createContext<Page | null>(null);
export const PageProvider = PageContext.Provider;

export function usePage(): Page {
  const page = useContext(PageContext);
  if (!page) throw new Error("usePage needs a CharacterFrame above it");
  return page;
}

const escaped = (key: string) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function loreIndex(entries: LoreEntry[], name: string): LoreIndex {
  const own = new Set(name.toLowerCase().split(/\s+/));
  const byKey = new Map<string, LoreEntry>();
  for (const entry of entries) {
    if (entry.always) continue;
    for (const raw of [entry.name, ...entry.keys]) {
      const key = raw.trim().toLowerCase();
      const fits =
        key.length > 3 &&
        key.length < 41 &&
        /^\p{L}[\p{L}\p{N}' -]+$/u.test(key);
      if (!fits || own.has(key) || key === name.toLowerCase()) continue;
      if (!byKey.has(key)) byKey.set(key, entry);
    }
  }
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length);
  return {
    pattern: keys.length
      ? new RegExp(
          `(?<![\\p{L}\\p{N}])(${keys.map(escaped).join("|")})(?![\\p{L}\\p{N}])`,
          "giu",
        )
      : null,
    find: (words) => byKey.get(words.toLowerCase()),
  };
}
