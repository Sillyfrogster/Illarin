"use client";

import { createContext, useContext } from "react";
import { usePage } from "@/components/work-page/page-context";
import { type LorebookView, lead } from "@/lib/lorebook-view";
import type { LoreChapter } from "@/lib/page-view";

export type Book = LorebookView & {
  chapters: LoreChapter[];
  picked?: string;
  pick: (chapter: string) => void;
};

const BookContext = createContext<Book | null>(null);
export const BookProvider = BookContext.Provider;

export function useBook(): Book {
  const book = useContext(BookContext);
  if (!book) throw new Error("useBook needs a LorebookFrame above it");
  return book;
}

export const chapterPart = (name: string) => `chapter:${name}`;

export function usePassage() {
  const { content, theme } = usePage();
  const { opening, spent } = useBook();
  const entry = content.lore.find(
    (one) => one.id === (theme.passage ?? opening),
  );
  return { entry, told: entry ? lead(entry.text, spent) : [] };
}
