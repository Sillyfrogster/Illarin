"use client";

import { motion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  type CSSProperties,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { EntryPreview } from "@/components/work-page/EntryPreview";
import { found } from "@/components/work-page/find";
import { usePage } from "@/components/work-page/page-context";
import { SearchBox } from "@/components/work-page/SearchBox";
import { Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import { firstOf } from "@/lib/lorebook-view";
import type { LoreEntry } from "@/lib/page-view";
import { timing } from "@/lib/timing";
import { PHONE_WIDTH, useMediaQuery } from "@/lib/use-media-query";
import { chapterPart, useBook, usePassage } from "./book-context";

const COUNT = new Intl.NumberFormat("en-US");
const SEARCHED = 9;

// a short last set keeps the height of a full one, so nothing below it moves
export function Entries() {
  const { content, open, picture, source, theme } = usePage();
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
  const [narrowed, setNarrowed] = useState<string>();
  const [wanted, setWanted] = useState("");
  const [turn, setTurn] = useState({ at: 0, way: 0, held: 0 });
  const hand = useRef<HTMLUListElement>(null);
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const matches = useMemo(
    () =>
      query
        ? found(
            kept.flatMap((one) => one.entries),
            query,
          )
        : undefined,
    [kept, query],
  );
  const phone = useMediaQuery(PHONE_WIDTH);
  const divided = chapters.length > 1;
  const names = theme.display.entries === "names";
  const chapter =
    chapters.find((one) => one.name === book.picked) ?? firstOf(chapters);
  if (!chapter) return null;

  const here = matches ? narrowed : chapter.name;
  const list = matches
    ? matches.filter((one) => !narrowed || one.chapter === narrowed)
    : chapter.entries;
  const most = names ? list.length : phone ? 5 : divided ? 8 : 9;
  const turns = Math.ceil(list.length / Math.max(1, most));
  const at = Math.max(0, Math.min(turn.at, turns - 1));
  const from = at * most;
  const shown = list.slice(from, from + most);
  const total = content.lore.length;
  const banner = matches ? undefined : picture(theme.chapters[chapter.name]);
  const count = (name: string, all: LoreEntry[]) =>
    matches ? matches.filter((one) => one.chapter === name).length : all.length;

  const pick = (name: string) => {
    const place = (one?: string) =>
      chapters.findIndex((two) => two.name === one);
    setTurn({ at: 0, way: place(name) < place(here) ? -1 : 1, held: 0 });
    if (matches) setNarrowed(narrowed === name ? undefined : name);
    else book.pick(name);
  };
  const search = (value: string) => {
    setWanted(value);
    setNarrowed(undefined);
    setTurn({ at: 0, way: 0, held: 0 });
  };
  const step = (way: number) =>
    setTurn({
      at: at + way,
      way,
      held: Math.max(turn.held, hand.current?.offsetHeight ?? 0),
    });

  return (
    <Section
      action={
        total > SEARCHED ? (
          <SearchBox
            className="w-full @lg:w-(--aside)"
            label="Search the entries"
            onChange={search}
            total={total}
            value={wanted}
          />
        ) : null
      }
      id="entries"
      title="Entries"
    >
      <div className="book" data-divided={divided}>
        {divided ? (
          <Chapters
            chapters={chapters.map((one) => ({
              name: one.name,
              total: count(one.name, one.entries),
            }))}
            here={here}
            onPick={pick}
          />
        ) : null}
        <div className="min-w-0">
          {(divided && list.length) || turns > 1 ? (
            <div className="mb-6 flex min-h-11 items-center gap-4">
              <h3
                aria-live="polite"
                className="min-w-0 flex-1 truncate text-article font-semibold text-ink"
              >
                {divided && !matches ? chapter.name : null}
                {matches
                  ? `${COUNT.format(list.length)} ${list.length === 1 ? "match" : "matches"}`
                  : null}
                {turns > 1 ? (
                  <span
                    className={cn(
                      "text-ui font-normal text-mute tabular-nums",
                      (divided || matches) && "ml-3",
                    )}
                  >
                    {from + 1}–{from + shown.length}
                    {matches ? null : ` of ${COUNT.format(list.length)}`}
                  </span>
                ) : null}
              </h3>
              {turns > 1 ? (
                <div className="flex gap-2">
                  <Button
                    aria-label="Previous entries"
                    className="rounded-full"
                    disabled={at === 0}
                    onClick={() => step(-1)}
                    size="icon"
                  >
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <Button
                    aria-label="More entries"
                    className="rounded-full"
                    disabled={at >= turns - 1}
                    onClick={() => step(1)}
                    size="icon"
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {banner ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="mb-8 block aspect-21/9 w-full rounded-(--corner) object-cover object-[50%_30%]"
              key={banner.id}
              src={source(banner.url)}
            />
          ) : null}
          {names ? (
            <ul className="m-0 list-none columns-[13rem] gap-x-8 p-0">
              {shown.map((one) => (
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
              className="hand"
              data-turned={turn.way !== 0}
              key={`${query}/${here}/${at}`}
              ref={hand}
              style={
                {
                  "--way": turn.way,
                  minHeight: turn.held || undefined,
                } as CSSProperties
              }
            >
              {shown.map((one, place) => (
                <EntryPreview
                  entry={one}
                  key={one.id}
                  note={matches && divided ? one.chapter : undefined}
                  place={place}
                  query={query}
                />
              ))}
            </ul>
          )}
          {list.length ? null : (
            <p className="text-mute">Nothing mentions “{wanted.trim()}”.</p>
          )}
          {matches ? null : (
            <Button className="mt-10 font-semibold" onClick={() => open("")}>
              {total > most
                ? `See all ${COUNT.format(total)} entries`
                : "Open the lorebook"}
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </Section>
  );
}

function Chapters({
  chapters,
  here,
  onPick,
}: {
  chapters: { name: string; total: number }[];
  here?: string;
  onPick: (name: string) => void;
}) {
  const row = useRef<HTMLOListElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: The row moves again whenever another section is picked.
  useEffect(() => {
    const box = row.current;
    const on = box?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!box || !on) return;
    const middle = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
    box.scrollTo({ left: middle, behavior: "smooth" });
  }, [here]);
  return (
    <nav aria-label="Sections of the lorebook" className="chapters">
      <ol ref={row}>
        {chapters.map((one) => (
          <li key={one.name}>
            <button
              aria-pressed={one.name === here}
              className={cn("index-link", focusRing)}
              disabled={!one.total}
              onClick={() => onPick(one.name)}
              type="button"
            >
              {one.name === here ? (
                <motion.span
                  className="index-marker"
                  layoutId="chapter"
                  transition={timing.settle}
                />
              ) : null}
              <span className="min-w-0 truncate">{one.name}</span>
              <span className="text-meta text-mute tabular-nums">
                {COUNT.format(one.total)}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
