"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ArrowLeft, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import {
  Fragment,
  type ReactNode,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { type LoreEntry, opened, readsWell } from "@/lib/character-view";
import { cn, focusRing } from "@/lib/cn";
import { workDisplayName } from "@/lib/work-name";
import { found, Marked, snippet } from "./find";
import { usePage } from "./page-context";
import { linked, TERM } from "./Told";

export function Reader() {
  const { close, dressed, entry } = usePage();
  const [last, setLast] = useState(entry);
  useEffect(() => {
    if (entry !== undefined) setLast(entry);
  }, [entry]);
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root
      onOpenChange={(on) => {
        if (!on) close();
      }}
      open={entry !== undefined}
    >
      <Dialog.Portal>
        <Dialog.Popup
          initialFocus={popup}
          ref={popup}
          className="page reader fixed inset-0 z-90 flex flex-col bg-field outline-none transition-[opacity,translate] duration-300 ease-(--ease-wipe) data-ending-style:translate-y-6 data-ending-style:opacity-0 data-starting-style:translate-y-6 data-starting-style:opacity-0 motion-reduce:transition-none"
          style={dressed}
        >
          {last === undefined ? null : <Inside wantedEntry={entry ?? last} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Inside({ wantedEntry }: { wantedEntry: string }) {
  const { character, open, source, view } = usePage();
  const { lore } = character;
  const [cover] = view.pictures;
  const [wanted, setWanted] = useState("");
  const [listed, setListed] = useState(!wantedEntry);
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const list = useRef<HTMLUListElement>(null);
  const page = useRef<HTMLElement>(null);
  const shown = useMemo(
    () => (query ? found(lore, query) : lore),
    [lore, query],
  );
  const entry =
    lore.find((one) => one.id === wantedEntry) ??
    lore.find(readsWell) ??
    lore[0];
  const id = entry?.id;
  const at = shown.findIndex((one) => one.id === id);
  const go = (next: string) => {
    open(next);
    setListed(false);
  };

  useEffect(() => {
    page.current?.scrollTo(0, 0);
    const box = list.current;
    const row = box?.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!box || !row) return;
    const above = row.offsetTop < box.scrollTop;
    const below =
      row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight;
    if (above || below) box.scrollTop = row.offsetTop - box.clientHeight / 3;
  }, [id]);

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3.5 border-b border-rule px-5 lg:px-7">
        {cover ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="size-9 rounded-chip object-cover object-top"
            src={source(cover.thumb)}
          />
        ) : null}
        <Dialog.Title className="min-w-0 truncate text-article leading-normal font-semibold text-ink">
          Lorebook
          <span className="ml-2.5 font-normal text-mute max-sm:hidden">
            {workDisplayName(view.name)}
          </span>
        </Dialog.Title>
        <Dialog.Close
          aria-label="Close"
          className={cn(
            "ml-auto grid size-11 cursor-pointer place-items-center rounded-full text-mute hover:bg-fill hover:text-ink",
            focusRing,
          )}
        >
          <X aria-hidden="true" className="size-5" />
        </Dialog.Close>
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div
          className={cn(
            "flex min-h-0 flex-col lg:border-r lg:border-rule",
            !listed && "max-lg:hidden",
          )}
        >
          {lore.length > 12 ? (
            <label className="mx-4 mt-4 flex h-11 shrink-0 items-center gap-3 rounded-(--radius-control) bg-fill px-3.5 text-mute focus-within:text-ink focus-within:ring-2 focus-within:ring-accent">
              <Search aria-hidden="true" className="size-4 shrink-0" />
              <input
                aria-label="Search"
                className="min-w-0 flex-1 bg-transparent text-ui text-ink outline-none! placeholder:text-mute"
                onChange={(event) => setWanted(event.target.value)}
                placeholder={`Search ${lore.length.toLocaleString("en-US")} entries`}
                type="search"
                value={wanted}
              />
            </label>
          ) : null}
          <ul
            className="relative m-0 min-h-0 flex-1 list-none overflow-y-auto p-4 [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]"
            ref={list}
          >
            {shown.map((one) => (
              <li data-id={one.id} key={one.id}>
                <button
                  aria-current={one.id === id || undefined}
                  className={cn(
                    "block w-full cursor-pointer rounded-(--radius-control) px-3 py-2 text-left text-ink/80 hover:bg-fill hover:text-ink aria-[current]:bg-fill aria-[current]:font-medium aria-[current]:text-accent",
                    focusRing,
                  )}
                  onClick={() => go(one.id)}
                  type="button"
                >
                  <span className="block truncate text-ui">
                    <Marked query={query} text={one.name} />
                  </span>
                  {query && !one.name.toLowerCase().includes(query) ? (
                    <span className="mt-0.5 line-clamp-2 text-meta font-normal text-mute">
                      <Marked query={query} text={snippet(one.text, query)} />
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
            {shown.length ? null : (
              <li className="px-3 py-6 text-ui text-mute">
                Nothing mentions “{wanted.trim()}”.
              </li>
            )}
          </ul>
        </div>
        <section
          className={cn(
            "min-h-0 overflow-y-auto [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]",
            listed && "max-lg:hidden",
          )}
          ref={page}
        >
          <div className="mx-auto flex min-h-full w-full max-w-[52rem] flex-col px-(--gutter) py-8 lg:px-12 lg:py-14">
            <button
              className="mb-6 flex cursor-pointer items-center gap-2 self-start text-ui font-semibold text-accent lg:hidden"
              onClick={() => setListed(true)}
              type="button"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              All entries
            </button>
            <div className="opened swap flex-1" key={id}>
              {entry ? <Entry entry={entry} /> : null}
            </div>
            <nav
              aria-label="Next and previous"
              className="mt-14 flex justify-between gap-4"
            >
              <Step
                entry={at > 0 ? shown[at - 1] : undefined}
                onOpen={go}
                way={-1}
              />
              <Step entry={shown[at + 1]} onOpen={go} way={1} />
            </nav>
          </div>
        </section>
      </div>
    </>
  );
}

function Step({
  entry,
  onOpen,
  way,
}: {
  entry?: LoreEntry;
  onOpen: (id: string) => void;
  way: 1 | -1;
}) {
  if (!entry) return <span />;
  const Icon = way > 0 ? ChevronRight : ChevronLeft;
  return (
    <Button
      aria-label={`${way > 0 ? "Next" : "Previous"}: ${entry.name}`}
      className={cn("min-w-0 shrink", way > 0 && "flex-row-reverse")}
      onClick={() => onOpen(entry.id)}
    >
      <Icon aria-hidden="true" />
      <span className="max-w-52 truncate">{entry.name}</span>
    </Button>
  );
}

function Title({ children }: { children: ReactNode }) {
  return (
    <h2 className="dress-name text-[calc(clamp(1.75rem,3vw,2.5rem)*var(--dress-size))] leading-[1.1] tracking-[-0.02em] text-balance text-ink [overflow-wrap:anywhere]">
      {children}
    </h2>
  );
}

function Values({ facts }: { facts: { name: string; value: string }[] }) {
  return (
    <dl className="mt-7 grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-8 gap-y-3 text-article leading-relaxed">
      {facts.map((fact, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: Creators repeat the same label.
        <Fragment key={at}>
          <dt className="max-w-44 text-mute">{fact.name}</dt>
          <dd className="m-0 text-ink/90">{fact.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

const trigger = (key: string) =>
  key.replace(/^\/(.+)\/[a-z]*$/, "$1").replace(/\\b|[\\()?:]/g, "");
const letters = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

function Entry({ entry }: { entry: LoreEntry }) {
  const { lore, open } = usePage();
  const { facts, rest } = opened(entry.text);
  const told = facts.filter(
    (one) => letters(one.value) !== letters(entry.name),
  );
  const seen = new Set([entry.id]);
  const lines = rest.split(/\n+/).filter((line) => line.trim());
  const blocks = lines
    .filter((line, at) => !lines[at + 1]?.startsWith(`${line.trim()}:`))
    .map((line, at, all) => {
      const text = line.trim();
      const next = all[at + 1]?.trim() ?? "";
      const titled =
        text.length < 42 &&
        /^[\p{Lu}\p{N}]/u.test(text) &&
        !/[.!?,;:"”]$/.test(text) &&
        (next.length > 60 || /^[-*•]\s+/.test(next));
      if (titled) return { kind: "heading", text: text.replace(/[*#]+/g, "") };
      const bold = /^\*\*([^*]+)\*\*:?$/.exec(text) ?? /^#+\s+(.+)$/.exec(text);
      return bold
        ? { kind: "heading", text: bold[1].replace(/[*#]+/g, "") }
        : /^[-*•]\s+/.test(text)
          ? { kind: "item", text: text.replace(/^[-*•]\s+/, "") }
          : { kind: "line", text };
    });
  const draw = (text: string) =>
    text.split(/\*\*([^*]+)\*\*/).map((part, at) => {
      const inside = linked(
        part.replace(/[*#]+/g, ""),
        lore,
        seen,
        (other, words) => (
          <button className={TERM} onClick={() => open(other.id)} type="button">
            {words}
          </button>
        ),
      );
      return at % 2 ? (
        // biome-ignore lint/suspicious/noArrayIndexKey: Pieces follow the writing.
        <strong className="font-semibold text-ink" key={at}>
          {inside}
        </strong>
      ) : (
        // biome-ignore lint/suspicious/noArrayIndexKey: Pieces follow the writing.
        <Fragment key={at}>{inside}</Fragment>
      );
    });
  return (
    <>
      <Title>{entry.name}</Title>
      <p className="mt-3 text-ui text-mute">
        {entry.always || !entry.keys.length ? (
          "Always active"
        ) : (
          <>
            Triggered by{" "}
            <span className="text-ink/85">
              {entry.keys.slice(0, 12).map(trigger).join(", ")}
            </span>
          </>
        )}
      </p>
      {told.length ? <Values facts={told} /> : null}
      <div className="reading mt-7 text-ink/90">
        {blocks.map((block, at) =>
          block.kind === "heading" ? (
            <h3
              className="mt-[1.9em] mb-[0.5em] text-[1.125em] font-semibold text-ink first:mt-0"
              // biome-ignore lint/suspicious/noArrayIndexKey: Lines follow the writing.
              key={at}
            >
              {block.text}
            </h3>
          ) : (
            <p
              className={
                block.kind === "item"
                  ? "relative mt-[0.55em] pl-[1.4em] before:absolute before:top-[0.75em] before:left-[0.3em] before:size-[5px] before:rounded-full before:bg-accent"
                  : "mt-[1.1em] first:mt-0"
              }
              // biome-ignore lint/suspicious/noArrayIndexKey: Lines follow the writing.
              key={at}
            >
              {draw(block.text)}
            </p>
          ),
        )}
      </div>
    </>
  );
}
