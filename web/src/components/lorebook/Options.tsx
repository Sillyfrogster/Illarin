"use client";

import { EntryFinder, Thumbs } from "@/components/work-page/Customize";
import { usePage } from "@/components/work-page/page-context";
import { cn, focusRing } from "@/lib/cn";
import { useBook, usePassage } from "./book-context";

export function PassageEntry() {
  const { change } = usePage();
  const { entry: now } = usePassage();
  return (
    <>
      <p className="text-ui text-mute">
        The start of an entry, shown in large text.
      </p>
      {now ? (
        <p className="truncate rounded-(--radius-control) px-3.5 py-2.5 text-ui font-medium text-ink ring-2 ring-accent">
          {now.name}
        </p>
      ) : null}
      <EntryFinder
        onPick={(passage) => change({ passage })}
        without={now ? [now.id] : []}
      />
    </>
  );
}

export function ChapterPictures() {
  const { change, theme, view } = usePage();
  const { chapters, pick, picked: name } = useBook();
  if (!name || view.pictures.length < 2 || chapters.length < 2) return null;
  return (
    <>
      <p className="text-ui text-mute">Picture for each section</p>
      <div className="flex flex-wrap gap-1">
        {chapters.map((one) => (
          <button
            aria-pressed={one.name === name}
            className={cn(
              "h-10 cursor-pointer rounded-(--radius-control) px-3 text-ui font-medium text-mute hover:bg-fill hover:text-ink aria-pressed:bg-fill aria-pressed:text-ink",
              theme.chapters[one.name] && "text-accent",
              focusRing,
            )}
            key={one.name}
            onClick={() => pick(one.name)}
            type="button"
          >
            {one.name}
          </button>
        ))}
      </div>
      <Thumbs
        none
        onPick={(id) => {
          const next = { ...theme.chapters };
          if (id) next[name] = id;
          else delete next[name];
          change({ chapters: next });
        }}
        picked={theme.chapters[name]}
      />
    </>
  );
}
