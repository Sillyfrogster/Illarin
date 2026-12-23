"use client";

import { useMemo } from "react";
import { Browser } from "@/components/work-page/Browser";
import { usePage } from "@/components/work-page/page-context";
import { firstOf } from "@/lib/lorebook-view";
import { chapterPart, useBook, usePassage } from "./book-context";

export function Entries() {
  const { picture, theme } = usePage();
  const book = useBook();
  const passage = usePassage();
  const above =
    passage.told.length && !theme.hidden.includes("world")
      ? passage.entry?.id
      : undefined;
  const kept = useMemo(
    () =>
      book.chapters.filter(
        (one) => !theme.hidden.includes(chapterPart(one.name)),
      ),
    [book, theme.hidden],
  );
  const chapters = useMemo(() => {
    const rest = kept
      .map((one) => ({
        ...one,
        entries: one.entries.filter((entry) => entry.id !== above),
      }))
      .filter((one) => one.entries.length);
    return rest.length ? rest : kept;
  }, [above, kept]);
  const searched = useMemo(() => kept.flatMap((one) => one.entries), [kept]);
  const first =
    chapters.find((one) => one.name === book.picked) ?? firstOf(chapters);
  return (
    <Browser
      all="Open the lorebook"
      banner={Object.fromEntries(
        chapters.map((one) => [one.name, picture(theme.chapters[one.name])]),
      )}
      chapters={chapters}
      first={first?.name}
      id="entries"
      names={theme.display.entries === "names"}
      onPick={book.pick}
      searched={searched}
      title="Entries"
    />
  );
}
