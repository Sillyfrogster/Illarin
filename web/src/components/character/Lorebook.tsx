"use client";

import { ArrowRight, Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { gist, type LoreEntry, readsWell } from "@/lib/character-view";
import { cn, focusRing } from "@/lib/cn";
import { found, Marked, snippet } from "./find";
import { usePage } from "./page-context";
import { Section } from "./Section";

const SHOWN = 9;
const NAMES = 60;

export function Lorebook() {
  const { character, open, theme } = usePage();
  const { lore } = character;
  const [wanted, setWanted] = useState("");
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const names = theme.display.lorebook === "names";
  const most = names ? NAMES : SHOWN;
  const picked = useMemo(() => {
    if (names) return lore;
    const good = lore.filter(readsWell);
    return good.length >= Math.min(SHOWN, lore.length) ? good : lore;
  }, [lore, names]);
  const list = useMemo(
    () => (query ? found(lore, query) : picked),
    [lore, picked, query],
  );
  if (!lore.length) return null;
  const all = lore.length.toLocaleString("en-US");
  return (
    <Section
      action={
        lore.length > SHOWN ? (
          <label className="flex h-11 w-full items-center gap-3 rounded-(--radius-control) bg-fill px-4 text-mute focus-within:text-ink focus-within:ring-2 focus-within:ring-accent @lg:w-80">
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <input
              aria-label="Search the lorebook"
              className="min-w-0 flex-1 bg-transparent text-ui text-ink outline-none! placeholder:text-mute"
              onChange={(event) => setWanted(event.target.value)}
              placeholder={`Search ${all} entries`}
              type="search"
              value={wanted}
            />
          </label>
        ) : null
      }
      id="lorebook"
      title="Lorebook"
    >
      {names ? (
        <ul className="m-0 list-none columns-2 gap-x-8 p-0 @3xl:columns-3 @5xl:columns-4">
          {list.slice(0, most).map((one) => (
            <li key={one.id}>
              <button
                className={cn(
                  "block w-full cursor-pointer truncate rounded-chip py-1.5 text-left text-ink/85 hover:text-accent",
                  focusRing,
                )}
                onClick={() => open(one.id)}
                type="button"
              >
                {one.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <ul
          className={cn(
            "m-0 grid list-none grid-cols-1 gap-x-12 gap-y-9 p-0 @2xl:grid-cols-2 @4xl:grid-cols-3",
            !query &&
              "@max-2xl:[&>li:nth-child(n+6)]:hidden @max-4xl:[&>li:nth-child(n+9)]:hidden",
          )}
        >
          {list.slice(0, most).map((one) => (
            <Preview entry={one} key={one.id} query={query} />
          ))}
        </ul>
      )}
      {list.length ? null : (
        <p className="py-8 text-mute">No entry mentions “{wanted.trim()}”.</p>
      )}
      {query ? (
        list.length > most ? (
          <p className="mt-9 text-ui text-mute">
            {(list.length - most).toLocaleString("en-US")} more
          </p>
        ) : null
      ) : (
        <Button className="mt-10 font-semibold" onClick={() => open("")}>
          {lore.length > most ? `See all ${all} entries` : "Open the lorebook"}
          <ArrowRight aria-hidden="true" />
        </Button>
      )}
    </Section>
  );
}

function Preview({ entry, query }: { entry: LoreEntry; query: string }) {
  const { open } = usePage();
  return (
    <li className="min-w-0">
      <button
        className={cn(
          "group/entry block w-full cursor-pointer rounded-chip text-left",
          focusRing,
        )}
        data-entry={entry.id}
        onClick={() => open(entry.id)}
        type="button"
      >
        <span className="block truncate text-[1.125rem] font-semibold text-ink group-hover/entry:text-accent">
          <Marked query={query} text={entry.name} />
        </span>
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
