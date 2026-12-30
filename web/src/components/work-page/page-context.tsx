"use client";

import {
  type ComponentType,
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
} from "react";
import { PopupDress } from "@/components/ui/popup-dress";
import type { Look } from "@/lib/looks";
import { useMoving } from "@/lib/moving";
import type { Added, PageTheme, Worn } from "@/lib/page-theme";
import type { LoreEntry, PageView } from "@/lib/page-view";
import type { FrameView, Picture } from "@/lib/work-view";
import type { From } from "./glide";

export type LoreIndex = {
  pattern: RegExp | null;
  find: (words: string) => LoreEntry | undefined;
  words: (id: string) => string[];
};

type Part = Partial<PageTheme>;

export type Change = (part: Part, how?: "move" | From | Element) => void;

// a section made from the work itself, where the last ones follow anything the creator added
export type Built = {
  id: string;
  label: string;
  Draw: ComponentType;
  Options?: ComponentType;
  last?: boolean;
  unlisted?: boolean;
  empty?: (theme: PageTheme) => boolean;
};

// the smaller parts inside the sections that a creator can switch off
export type Parts = { title: string; all: { id: string; label: string }[] };

export type Page = {
  view: FrameView;
  content: PageView;
  theme: PageTheme;
  // the theme on show. theme.worn keeps the choice even after support ends
  wears: Worn;
  lore: LoreIndex;
  built: Built[];
  parts: Parts;
  sections: string[];
  entry?: string;
  open: (entry: string) => void;
  close: () => void;
  Reading?: ComponentType<{ entry: LoreEntry }>;
  Lead?: ComponentType;
  LeadOptions?: ComponentType;
  Layouts?: ComponentType;
  Details?: ComponentType;
  dressed: CSSProperties;
  looks: Look[];
  look?: Look;
  wear: (id?: string) => void;
  art?: string;
  setArt: (id?: string) => void;
  picture: (id?: string) => Picture | undefined;
  source: (url: string) => string;
  clear: boolean;
  show: () => void;
  editing: boolean;
  writing: boolean;
  // an entry opens in the editor rather than the reader
  opensEditor: boolean;
  edit: (on: boolean) => void;
  picked?: string;
  pick: (id?: string) => void;
  change: Change;
  add: (kind: Added["kind"], at: number) => void;
  move: (id: string, by: number) => void;
  drop: (id: string) => void;
};

const PageContext = createContext<Page | null>(null);

export function PageProvider({
  children,
  value,
}: {
  children: ReactNode;
  value: Page;
}) {
  return (
    <PageContext value={value}>
      <PopupDress value={value.dressed}>{children}</PopupDress>
    </PageContext>
  );
}

export function usePage(): Page {
  const page = useContext(PageContext);
  if (!page) throw new Error("usePage needs a PageFrame above it");
  return page;
}

// covered adult pictures never move
export function useMovingPicture(picture?: Picture) {
  const { clear, source, view } = usePage();
  const url = clear && !view.asksAge ? picture?.moving : undefined;
  return { canMove: Boolean(url), moving: useMoving(url && source(url)) };
}

const escaped = (key: string) => key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const wordPattern = (words: string[]) =>
  words.length
    ? new RegExp(
        `(?<![\\p{L}\\p{N}-])((?:${words.map(escaped).join("|")})s?)(?![\\p{L}\\p{N}]|-\\p{L})`,
        "giu",
      )
    : null;

// a word that names one entry and is a keyword of another leads to the one it names
export function loreIndex(entries: LoreEntry[], name: string): LoreIndex {
  const own = new Set(name.toLowerCase().split(/\s+/));
  const byKey = new Map<string, LoreEntry>();
  const learn = (entry: LoreEntry, raw: string) => {
    const key = raw.trim().toLowerCase();
    const fits =
      key.length > 3 && key.length < 41 && /^\p{L}[\p{L}\p{N}' -]+$/u.test(key);
    if (!fits || own.has(key) || key === name.toLowerCase()) return;
    if (!byKey.has(key)) byKey.set(key, entry);
  };
  const named = entries.filter((one) => !one.always);
  for (const entry of named) learn(entry, entry.name);
  for (const entry of named) for (const key of entry.keys) learn(entry, key);
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length);
  return {
    pattern: wordPattern(keys),
    find: (words) => {
      const key = words.toLowerCase();
      return byKey.get(key) ?? byKey.get(key.replace(/s$/, ""));
    },
    words: (id) => keys.filter((key) => byKey.get(key)?.id === id),
  };
}
