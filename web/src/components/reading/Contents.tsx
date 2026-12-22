"use client";

import { Search } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn, focusRing } from "@/lib/cn";
import type { Group, Item } from "@/lib/work-view";
import { Clamp } from "./Clamp";
import { Story } from "./Story";

const FIRST = 12;

// lorebook keywords can be patterns, so /gates?/ becomes the words gates and gate
function spoken(key: string): string[] {
  const pattern = key.match(/^\/(.+)\/[a-z]*$/)?.[1];
  if (!pattern) return [key];
  const plain = pattern.replace(/\\b/g, "").replace(/\\s[+*?]?/g, " ");
  const one = (text: string) =>
    text.replace(/\((?:\?:)?([^()|]*)[^()]*\)/g, "$1");
  const long = one(plain).replace(/\?/g, "");
  const short = one(plain.replace(/\([^()]*\)\?/g, "").replace(/\w\?/g, ""));
  return [...new Set([long.trim(), short.trim()])].filter((word) =>
    /^[\p{L}\p{N}' -]{2,}$/u.test(word),
  );
}

function telling(groups: Group[]): Item {
  const items = groups.flatMap((group) => group.items);
  const reads = (item: Item) =>
    item.on &&
    item.text.length > 160 &&
    item.text.replace(/[^a-z ]/gi, "").length / item.text.length > 0.86;
  return items.find(reads) ?? items[0];
}

export function Contents({
  groups,
  kind,
}: {
  groups: Group[];
  kind: "entry" | "prompt";
}) {
  const [section, setSection] = useState(-1);
  const [open, setOpen] = useState<Item>(() => telling(groups));
  const [all, setAll] = useState(false);
  const [wanted, setWanted] = useState("");
  const query = useDeferredValue(wanted.trim().toLowerCase());
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const listed = useMemo(() => {
    const pool =
      section < 0
        ? groups.flatMap((group) => group.items)
        : groups[section].items;
    return query
      ? pool.filter(
          (item) =>
            item.name.toLowerCase().includes(query) ||
            item.keys.some((key) => key.toLowerCase().includes(query)),
        )
      : pool;
  }, [groups, query, section]);
  const shown = all ? listed : listed.slice(0, FIRST);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {total > 20 ? (
          <label className="mr-2 flex h-control w-56 items-center gap-2 rounded-control bg-fill px-3 text-ui text-mute focus-within:ring-2 focus-within:ring-accent">
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <input
              className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-mute"
              onChange={(event) => {
                setWanted(event.target.value);
                setAll(false);
              }}
              placeholder={`Find in ${total}`}
              type="search"
              value={wanted}
            />
          </label>
        ) : null}
        <div className="flex min-w-0 flex-wrap gap-2 max-lg:w-full max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:p-0.5">
          {groups.length > 1
            ? [{ name: "All", items: { length: total } }, ...groups]
                .slice(0, all ? undefined : 13)
                .map((group, at) => (
                  <button
                    aria-pressed={section === at - 1}
                    className={cn(
                      "h-control shrink-0 cursor-pointer rounded-control px-3 text-ui whitespace-nowrap text-mute hover:bg-fill hover:text-ink aria-pressed:bg-accent-wash aria-pressed:text-ink",
                      focusRing,
                    )}
                    key={`${group.name}-${at}`}
                    onClick={() => {
                      setSection(at - 1);
                      setAll(false);
                      if (at) setOpen(groups[at - 1].items[0]);
                    }}
                    type="button"
                  >
                    {group.name}{" "}
                    <span className="text-meta text-mute tabular-nums">
                      {group.items.length}
                    </span>
                  </button>
                ))
            : null}
        </div>
      </div>
      <div className="grid items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          {shown.length ? null : (
            <p className="text-ui text-mute">
              Nothing in here is called “{wanted}”.
            </p>
          )}
          <ul className="m-0 grid list-none gap-1.5 p-0 lg:grid-cols-2">
            {shown.map((item) => (
              <li key={item.id}>
                <button
                  aria-pressed={item.id === open.id}
                  className={cn(
                    "flex w-full cursor-pointer lg:h-full flex-col gap-0.5 rounded-control bg-plane px-4 py-3 text-left transition-colors duration-100 hover:bg-fill aria-pressed:bg-accent-wash",
                    focusRing,
                  )}
                  onClick={() => setOpen(item)}
                  type="button"
                >
                  <span
                    className={cn(
                      "line-clamp-1 text-ui font-medium text-ink",
                      !item.on && "text-mute",
                    )}
                  >
                    {item.name}
                  </span>
                  <span className="line-clamp-1 text-meta text-mute">
                    {kind === "prompt"
                      ? item.on
                        ? "On"
                        : "Off until you turn it on"
                      : item.always
                        ? "Always active"
                        : item.keys.length
                          ? `Wakes on ${item.keys
                              .flatMap((key) => spoken(key).slice(0, 1))
                              .slice(0, 3)
                              .join(", ")}`
                          : "No keywords"}
                  </span>
                </button>
                {item.id === open.id ? (
                  <div className="rounded-control px-4 pt-3 pb-4 text-prose text-ink/85 lg:hidden">
                    <Words item={item} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {listed.length > shown.length ? (
            <Button className="mt-4" onClick={() => setAll(true)}>
              Show all {listed.length.toLocaleString("en-US")}
            </Button>
          ) : null}
        </div>
        <article
          aria-live="polite"
          className="min-w-0 rounded-art bg-plane p-6 max-lg:hidden lg:sticky lg:top-24"
        >
          <h3 className="dress-name text-section text-ink">{open.name}</h3>
          <div
            className="mt-3 max-h-[60svh] overflow-y-auto text-prose text-ink/85"
            key={open.id}
          >
            <Words item={open} />
          </div>
        </article>
      </div>
    </div>
  );
}

function Words({ item }: { item: Item }) {
  return item.text ? (
    <Clamp height={360}>
      <Story text={item.text} />
    </Clamp>
  ) : (
    <p className="text-mute">Its creator keeps this prompt private.</p>
  );
}

export function Tryout({ groups }: { groups: Group[] }) {
  const items = useMemo(
    () =>
      groups
        .flatMap((group) => group.items)
        .map((item) => ({ ...item, keys: item.keys.flatMap(spoken) }))
        .filter((item) => item.on && item.keys.length),
    [groups],
  );
  const examples = useMemo(() => {
    const cast = new Set(
      groups
        .find((group) => /character|people|cast/i.test(group.name))
        ?.items.map((item) => item.id),
    );
    const people = items.filter((item) => cast.has(item.id));
    const pick = (list: Item[], at: number) =>
      list[Math.floor(list.length * at)];
    const a = pick(people.length > 2 ? people : items, 0.1);
    const b = pick(items, 0.55);
    const c = pick(items, 0.85);
    return a && b && c
      ? [
          `I ask ${a.keys[0]} about ${b.keys[0]}.`,
          `Someone mentions ${c.keys[0]}, and the room goes quiet.`,
        ]
      : [];
  }, [groups, items]);
  const [message, setMessage] = useState(examples[0] ?? "");
  const written = useDeferredValue(message);
  const woken = useMemo(() => {
    const text = written.toLowerCase();
    return items.flatMap((item) => {
      const key = item.keys
        .filter((one) => one.length > 1 && wakes(text, one.toLowerCase()))
        .sort((a, b) => b.length - a.length)[0];
      return key ? [{ item, key }] : [];
    });
  }, [items, written]);
  if (items.length < 3) return null;

  return (
    <div className="grid items-start gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="flex flex-col items-start gap-3">
        <label className="w-full">
          <span className="sr-only">Your message</span>
          <textarea
            className="block min-h-32 w-full resize-none rounded-[18px] rounded-br-[4px] bg-accent-wash px-5 py-4 text-lede text-ink outline-none placeholder:text-mute focus:ring-2 focus:ring-accent"
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Write a message"
            value={message}
          />
        </label>
        <div className="flex flex-col items-start gap-1">
          {examples
            .filter((one) => one !== message)
            .map((one) => (
              <button
                className={cn(
                  "cursor-pointer rounded-control px-2 py-1 text-left text-ui text-mute hover:text-ink",
                  focusRing,
                )}
                key={one}
                onClick={() => setMessage(one)}
                type="button"
              >
                Try “{one}”
              </button>
            ))}
        </div>
      </div>
      <div aria-live="polite">
        <p className="mb-3 text-ui text-mute">
          {woken.length
            ? `The AI also gets ${woken.length === 1 ? "this entry" : `these ${woken.length} entries`}`
            : "No entry wakes up. Mention someone or somewhere in this world."}
        </p>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {woken.slice(0, 4).map(({ item, key }) => (
            <li className="rounded-art bg-plane px-5 py-4" key={item.id}>
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="dress-name text-[1.125rem] text-ink">
                  {item.name}
                </span>
                <span className="text-meta text-accent">
                  because you wrote “{key}”
                </span>
              </p>
              <p className="mt-1.5 line-clamp-3 text-ui text-ink/80">
                {item.text
                  .replace(/<[^>]+>|[*#]/g, "")
                  .replace(/^\s*Definition\s*/i, "")
                  .replace(/\s+/g, " ")
                  .trim()}
              </p>
            </li>
          ))}
        </ul>
        {woken.length > 4 ? (
          <p className="mt-3 text-ui text-mute">and {woken.length - 4} more</p>
        ) : null}
      </div>
    </div>
  );
}

function wakes(text: string, key: string): boolean {
  const at = text.indexOf(key);
  if (at < 0) return false;
  if (!/^[\w' -]+$/.test(key)) return true;
  return (
    !/\w/.test(text[at - 1] ?? "") && !/\w/.test(text[at + key.length] ?? "")
  );
}
