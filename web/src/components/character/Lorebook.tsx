"use client";

import { ArrowRight } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EntryPreview } from "@/components/work-page/EntryPreview";
import { found } from "@/components/work-page/find";
import { usePage } from "@/components/work-page/page-context";
import { SearchBox } from "@/components/work-page/SearchBox";
import { Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import { readsWell } from "@/lib/page-view";

const SHOWN = 9;
const NAMES = 60;

export function Lorebook() {
  const { content, opensEditor, open, theme } = usePage();
  const { lore } = content;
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
          <SearchBox
            className="w-full @lg:w-80"
            label="Search the lorebook"
            onChange={setWanted}
            total={lore.length}
            value={wanted}
          />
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
            <EntryPreview entry={one} key={one.id} query={query} />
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
      ) : opensEditor ? null : (
        <Button className="mt-10 font-semibold" onClick={() => open("")}>
          {lore.length > most ? `See all ${all} entries` : "Open the lorebook"}
          <ArrowRight aria-hidden="true" />
        </Button>
      )}
    </Section>
  );
}
