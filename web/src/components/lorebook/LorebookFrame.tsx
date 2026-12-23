"use client";

import { useMemo, useState } from "react";
import { Gallery } from "@/components/work-page/Gallery";
import { type FrameParts, PageFrame } from "@/components/work-page/PageFrame";
import type { Built, Parts } from "@/components/work-page/page-context";
import { chaptersOf, firstOf, type LorebookView } from "@/lib/lorebook-view";
import { BookProvider, chapterPart } from "./book-context";
import { Entries } from "./Entries";
import { InChat } from "./InChat";
import { Notes } from "./Notes";
import { ChapterPictures, PassageEntry } from "./Options";
import { Passage } from "./Passage";

export function LorebookFrame({
  lorebook,
  ...frame
}: FrameParts & { lorebook: LorebookView }) {
  const pictures = frame.view.pictures.length;
  const chapters = useMemo(
    () => chaptersOf(lorebook.lore, lorebook.readme),
    [lorebook],
  );
  const [picked, pick] = useState(() => firstOf(chapters)?.name);
  const book = useMemo(
    () => ({ ...lorebook, chapters, pick, picked }),
    [chapters, lorebook, picked],
  );
  const built = useMemo(() => {
    const sections: Built[] = [];
    if (lorebook.lore.length)
      sections.push(
        {
          id: "world",
          label: "Opening text",
          Draw: Passage,
          Options: PassageEntry,
          unlisted: true,
        },
        {
          id: "entries",
          label: "Entries",
          Draw: Entries,
          Options: ChapterPictures,
        },
      );
    if (pictures > 1)
      sections.push({ id: "gallery", label: "Gallery", Draw: Gallery });
    if (lorebook.lore.length)
      sections.push({
        id: "chat",
        label: "In a chat",
        Draw: InChat,
        last: true,
      });
    if (lorebook.notes.length > 20)
      sections.push({
        id: "notes",
        label: "Creator’s notes",
        Draw: Notes,
        last: true,
      });
    return sections;
  }, [lorebook, pictures]);
  const parts = useMemo<Parts>(
    () => ({
      title: "Entry sections",
      all:
        chapters.length > 1
          ? chapters.map(({ name }) => ({
              id: chapterPart(name),
              label: name,
            }))
          : [],
    }),
    [chapters],
  );
  return (
    <BookProvider value={book}>
      <PageFrame {...frame} built={built} content={lorebook} parts={parts} />
    </BookProvider>
  );
}
