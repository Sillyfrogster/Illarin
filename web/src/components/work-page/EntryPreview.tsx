"use client";

import { Lock } from "lucide-react";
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
          {entry.hidden ? (
            <Lock
              aria-label="Private"
              className="mb-0.5 ml-2 inline size-3.5 text-mute"
            />
          ) : null}
        </span>
        {note ? (
          <span className="block truncate text-ui text-mute">{note}</span>
        ) : null}
        <span className="mt-1.5 line-clamp-3 leading-relaxed text-ink/70">
          {entry.hidden ? (
            "Hidden by the creator."
          ) : (
            <Marked
              query={query}
              text={
                query && !entry.script
                  ? snippet(entry.text, query)
                  : (entry.gist ?? gist(entry.text))
              }
            />
          )}
        </span>
      </button>
    </li>
  );
}
