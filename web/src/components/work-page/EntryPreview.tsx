"use client";

import type { CSSProperties, ReactNode } from "react";
import { cn, focusRing } from "@/lib/cn";
import { gist, type LoreEntry } from "@/lib/page-view";
import { Marked, snippet } from "./find";
import { usePage } from "./page-context";

export function EntryPreview({
  entry,
  note,
  place,
  query,
}: {
  entry: LoreEntry;
  note?: ReactNode;
  place?: number;
  query: string;
}) {
  const { open } = usePage();
  return (
    <li className="min-w-0" style={{ "--n": place } as CSSProperties}>
      <button
        className={cn(
          "group/entry block w-full cursor-pointer rounded-chip text-left",
          focusRing,
        )}
        data-entry={entry.id}
        onClick={() => open(entry.id)}
        type="button"
      >
        <span className="line-clamp-2 text-[1.125rem] leading-snug font-semibold text-balance text-ink group-hover/entry:text-accent">
          <Marked query={query} text={entry.name} />
        </span>
        {note ? (
          <span className="block truncate text-ui text-mute">{note}</span>
        ) : null}
        <span className="mt-1.5 line-clamp-3 leading-relaxed text-ink/70">
          <Marked
            query={query}
            text={query ? snippet(entry.text, query) : gist(entry.text)}
          />
        </span>
      </button>
    </li>
  );
}
