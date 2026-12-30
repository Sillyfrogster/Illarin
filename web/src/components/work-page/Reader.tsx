"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ArrowLeft, ChevronLeft, ChevronRight, Lock, X } from "lucide-react";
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
import { cn, focusRing } from "@/lib/cn";
import { type LoreEntry, opened, readsWell } from "@/lib/page-view";
import { workDisplayName } from "@/lib/work-name";
import { found, Marked, snippet } from "./find";
import { usePage, wordPattern } from "./page-context";
import { SearchBox } from "./SearchBox";
import { More } from "./Section";
import { linked, TERM } from "./Told";

export function Reader() {
  const { close, entry } = usePage();
  const [last, setLast] = useState(entry);
  useEffect(() => {
    if (entry !== undefined) setLast(entry);
  }, [entry]);
  return (
    <FullPage onClose={close} open={entry !== undefined}>
      {last === undefined ? null : <Inside wantedEntry={entry ?? last} />}
    </FullPage>
  );
}

// an Escape already used by the writing inside leaves the page open
export function FullPage({
  children,
  onClose,
  open,
}: {
  children: ReactNode;
  onClose: () => void;
  open: boolean;
}) {
  const { dressed, wears } = usePage();
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root
      disablePointerDismissal
      onOpenChange={(on, { event }) => {
        if (!on && !event.defaultPrevented) onClose();
      }}
      open={open}
    >
      <Dialog.Portal>
        <Dialog.Popup
          initialFocus={popup}
          ref={popup}
          className="page reader fixed inset-0 z-90 flex flex-col bg-field outline-none transition-[opacity,translate] duration-300 ease-(--ease-wipe) data-ending-style:translate-y-6 data-ending-style:opacity-0 data-starting-style:translate-y-6 data-starting-style:opacity-0 motion-reduce:transition-none"
          data-worn={wears === "none" ? undefined : wears}
          style={dressed}
        >
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function FullPageHeader({
  children,
  part,
}: {
  children: ReactNode;
  part?: string;
}) {
  const { source, view } = usePage();
  const [cover] = view.pictures;
  return (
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
        {part ?? workDisplayName(view.name)}
        {part ? (
          <>
            {" "}
            <span className="ml-1.5 font-normal text-mute max-sm:hidden">
              {workDisplayName(view.name)}
            </span>
          </>
        ) : null}
      </Dialog.Title>
      {children}
    </header>
  );
}

// a phone shows the list or the entry, so the list only follows along when both are on screen
function Inside({ wantedEntry }: { wantedEntry: string }) {
  const { content, open, Reading, view } = usePage();
  const { lore } = content;
  const [wanted, setWanted] = useState("");
  const [listed, setListed] = useState(!wantedEntry);
  const [trail, setTrail] = useState<string[]>([]);
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const list = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);
  const shown = useMemo(
    () => (query ? found(lore, query) : lore),
    [lore, query],
  );
  const entry =
    lore.find((one) => one.id === wantedEntry) ??
    (Reading ? undefined : lore.find(readsWell)) ??
    lore[0];
  const id = entry?.id;
  const at = shown.findIndex((one) => one.id === id);
  const chapters = useMemo(() => {
    const names = query ? [""] : [...new Set(lore.map((one) => one.chapter))];
    return names.map((name) => ({
      name: names.length > 1 ? name || "Other" : "",
      entries: query ? shown : lore.filter((one) => one.chapter === name),
    }));
  }, [lore, query, shown]);
  const go = (next: string) => {
    open(next);
    setListed(false);
    setTrail([]);
  };
  const follow = (next: string) => {
    open(next);
    setTrail([...trail, id]);
  };
  const before = lore.find((one) => one.id === trail.at(-1));

  useEffect(() => {
    if (!page.current?.offsetParent) return;
    page.current.scrollTo(0, 0);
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
      <FullPageHeader part={view.type === "character" ? "Lorebook" : undefined}>
        <Dialog.Close
          aria-label="Close"
          className={cn(
            "ml-auto grid size-11 cursor-pointer place-items-center rounded-full text-mute hover:bg-fill hover:text-ink",
            focusRing,
          )}
        >
          <X aria-hidden="true" className="size-5" />
        </Dialog.Close>
      </FullPageHeader>
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[21rem_minmax(0,1fr)]">
        <div
          className={cn(
            "flex min-h-0 flex-col lg:border-r lg:border-rule",
            !listed && "max-lg:hidden",
          )}
        >
          {lore.length > 12 ? (
            <SearchBox
              className="mx-4 mt-4 shrink-0 px-3.5"
              label="Search"
              onChange={setWanted}
              total={lore.length}
              value={wanted}
            />
          ) : null}
          <div
            className="relative min-h-0 flex-1 overflow-y-auto px-4 pb-4 [scrollbar-color:var(--v-edge)_transparent] [scrollbar-width:thin]"
            ref={list}
          >
            {chapters.map((chapter) => (
              <section key={chapter.name}>
                {chapter.name ? (
                  <h3 className="reader-chapter truncate">{chapter.name}</h3>
                ) : null}
                <ul
                  className={cn("m-0 list-none p-0", !chapter.name && "pt-4")}
                >
                  {chapter.entries.map((one) => (
                    <Row
                      entry={one}
                      key={one.id}
                      on={one.id === id}
                      onOpen={go}
                      query={query}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {shown.length ? null : (
              <p className="px-3 py-2 text-ui text-mute">
                Nothing mentions “{wanted.trim()}”.
              </p>
            )}
          </div>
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
              className={cn(
                "mb-4 flex min-h-control cursor-pointer items-center gap-2 self-start rounded-chip text-ui font-semibold text-accent lg:hidden",
                focusRing,
              )}
              onClick={() => setListed(true)}
              type="button"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              All {content.called.many}
            </button>
            {before ? (
              <button
                className={cn(
                  "mb-6 flex max-w-full cursor-pointer items-center gap-2 self-start rounded-chip text-ui font-medium text-mute hover:text-ink",
                  focusRing,
                )}
                onClick={() => {
                  open(before.id);
                  setTrail(trail.slice(0, -1));
                }}
                type="button"
              >
                <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">Back to {before.name}</span>
              </button>
            ) : null}
            <div className="opened swap flex-1" key={id}>
              {!entry ? null : Reading ? (
                <>
                  <Title>{entry.name}</Title>
                  <Reading entry={entry} />
                </>
              ) : (
                <Entry entry={entry} onFollow={follow} />
              )}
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

function Row({
  entry,
  on,
  onOpen,
  query,
}: {
  entry: LoreEntry;
  on: boolean;
  onOpen: (id: string) => void;
  query: string;
}) {
  return (
    <li data-id={entry.id}>
      <button
        aria-current={on || undefined}
        className={cn(
          "block w-full cursor-pointer rounded-(--radius-control) px-3 py-2 text-left text-ink/80 hover:bg-fill hover:text-ink aria-[current]:bg-fill aria-[current]:font-medium aria-[current]:text-accent",
          focusRing,
        )}
        onClick={() => onOpen(entry.id)}
        type="button"
      >
        <span className="flex items-baseline justify-between gap-3 text-ui">
          <span className="truncate">
            <Marked query={query} text={entry.name} />
          </span>
          {entry.hidden ? (
            <Lock
              aria-label="Private"
              className="size-3.5 shrink-0 self-center text-mute"
            />
          ) : entry.on ? null : (
            <span className="shrink-0 text-meta font-normal text-mute">
              Off
            </span>
          )}
        </span>
        {query && !entry.name.toLowerCase().includes(query) ? (
          <span className="mt-0.5 line-clamp-2 text-meta font-normal text-mute">
            <Marked query={query} text={snippet(entry.text, query)} />
          </span>
        ) : null}
      </button>
    </li>
  );
}

export function Step({
  entry,
  onOpen,
  way,
}: {
  entry?: { id: string; name: string };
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

const NAMED = 10;

function Entry({
  entry,
  onFollow,
}: {
  entry: LoreEntry;
  onFollow: (id: string) => void;
}) {
  const { content, lore } = usePage();
  const [all, setAll] = useState(false);
  const mentions = useMemo(() => {
    const pattern = wordPattern(lore.words(entry.id));
    if (!pattern) return [];
    return content.lore.filter(
      (one) => one.id !== entry.id && one.text.search(pattern) >= 0,
    );
  }, [content, entry, lore]);
  const { facts, rest } = opened(entry.text);
  const told = facts.filter(
    (one) => letters(one.value) !== letters(entry.name),
  );
  const seen = new Set([entry.id]);
  const lines = rest.split(/\n+/).filter((line) => line.trim());
  const blocks = lines
    .filter(
      (line, at) =>
        !lines[at + 1]?.startsWith(`${line.trim()}:`) &&
        (at > 0 || letters(line) !== letters(entry.name)),
    )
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
          <button
            className={TERM}
            onClick={() => onFollow(other.id)}
            type="button"
          >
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
        {!entry.on
          ? "Off"
          : entry.always
            ? "Always on"
            : entry.keys.length
              ? null
              : "No keywords"}
        {entry.keys.length && !entry.always ? (
          <>
            {entry.on ? "Keywords: " : " · Keywords: "}
            <span className="text-ink/85">
              {entry.keys.slice(0, 12).map(trigger).join(", ")}
            </span>
          </>
        ) : null}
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
      {mentions.length ? (
        <div className="mt-12">
          <h3 className="text-article font-semibold text-ink">Mentioned in</h3>
          <ul className="m-0 mt-3 flex list-none flex-wrap gap-x-5 gap-y-2 p-0">
            {mentions.slice(0, all ? undefined : NAMED).map((one) => (
              <li className="min-w-0" key={one.id}>
                <button
                  className={cn(TERM, "max-w-full truncate")}
                  onClick={() => onFollow(one.id)}
                  type="button"
                >
                  {one.name}
                </button>
              </li>
            ))}
            {!all && mentions.length > NAMED ? (
              <li>
                <More onClick={() => setAll(true)}>
                  {mentions.length - NAMED} more
                </More>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  );
}
