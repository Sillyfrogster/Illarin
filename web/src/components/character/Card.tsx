"use client";

import { motion } from "framer-motion";
import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Wings } from "@/components/brand/Wings";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { Button } from "@/components/ui/button";
import { RichText } from "@/components/ui/RichText";
import { Editable } from "@/components/work-page/Editable";
import { usePage } from "@/components/work-page/page-context";
import { Heading, Section, showFocused } from "@/components/work-page/Section";
import { Told } from "@/components/work-page/Told";
import { useReading } from "@/components/work-page/use-reading";
import type { Chapter } from "@/lib/character-view";
import { cn, focusRing } from "@/lib/cn";
import { NOTES_SPOT, opened, tokenCount } from "@/lib/page-view";
import type { Spot } from "@/lib/text-spot";
import { timing } from "@/lib/timing";
import { useCharacter } from "./character-context";

const FOLDED = 900;
const SPARE = 260;
const COUNT = new Intl.NumberFormat("en-US");

type Part = {
  id: string;
  title: string;
  under?: string;
  tokens?: number;
  body: ReactNode;
  role?: string;
};

function Chaptered({ chapter }: { chapter: Chapter }) {
  const { facts, rest } = opened(chapter.text);
  return (
    <>
      {facts.length ? (
        <dl className="card-facts">
          {facts.map((fact, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Creators repeat the same label.
            <div key={at}>
              <dt className="text-ui text-mute">{fact.name}</dt>
              <dd className="m-0 text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      <RichText className="reading text-ink/90" text={rest} />
    </>
  );
}

const line = (at: number): Spot => ({
  part: "example_dialogue",
  path: ["turns", at, "text"],
});

function useParts(): Part[] {
  const owner = useMaybeOwner();
  const { theme } = usePage();
  const { chapters, notes, short, turns } = useCharacter();
  const list: Part[] = chapters
    .filter((one) => !theme.hidden.includes(one.id.replace(/-\d+$/, "")))
    .map((one) => ({
      id: one.id,
      role: one.away ? undefined : one.role,
      title: one.title,
      under: one.title === one.part ? undefined : one.part,
      tokens: tokenCount(one.text.length) || undefined,
      body: one.away ? (
        <p className="text-mute">
          Hidden by the creator. It’s included in the download.
        </p>
      ) : (
        <Chaptered chapter={one} />
      ),
    }));
  if (turns.length && !theme.hidden.includes("example_dialogue"))
    list.push({
      id: "example",
      title: "Example dialogue",
      tokens: tokenCount(turns.map((turn) => turn.text).join("").length),
      body: (
        <div className="grid gap-6">
          {turns.map((turn, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Turns follow the writing.
            <div className="turn" data-mine={turn.mine} key={at}>
              {turn.opens ? (
                <p className="mb-6 flex items-center gap-4 text-ui text-mute after:h-px after:flex-1 after:bg-rule">
                  New chat
                </p>
              ) : null}
              <p className="mb-1 text-ui font-semibold text-mute">
                {turn.mine ? "You" : short}
              </p>
              <Editable
                label="line"
                onRemove={() => owner?.removeText(line(turn.at))}
                spot={line(turn.at)}
              >
                <Told text={turn.text} />
              </Editable>
            </div>
          ))}
        </div>
      ),
    });
  if (notes.length > 20 && !theme.hidden.includes("notes"))
    list.push({
      id: "notes",
      title: "Creator’s notes",
      body: (
        <Editable label="notes" spot={NOTES_SPOT}>
          <RichText className="reading text-ink/90" text={notes} />
        </Editable>
      ),
    });
  return list;
}

function shelved(parts: Part[]) {
  const shelves: { list: Part[]; name: string; role?: string }[] = [];
  for (const one of parts) {
    const before = shelves.at(-1);
    if (one.role && before?.role === one.role) before.list.push(one);
    else
      shelves.push({
        list: [one],
        name: one.under ?? one.title,
        role: one.role,
      });
  }
  return shelves;
}

// a rough height in pixels, so the server already sends a long card folded
const guess = (parts: { tokens?: number }[]) =>
  parts.reduce((sum, one) => sum + 90 + (one.tokens ?? 0) * 1.6, 0);

export function Card() {
  const { look, writing } = usePage();
  const { blank } = useCharacter();
  const parts = useParts();
  const shelves = shelved(parts);
  const text = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(() => guess(parts) > FOLDED + SPARE);
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState<number>();
  const ids = parts.map((one) => `card-${one.id}`).join(" ");
  const here = useReading(ids, 0.35) || `card-${parts[0]?.id}`;

  // biome-ignore lint/correctness/useExhaustiveDependencies: The height is read again when the parts change.
  useLayoutEffect(() => {
    const box = text.current;
    if (box) setLong(box.scrollHeight > FOLDED + SPARE);
  }, [ids, look]);

  if (!parts.length && !writing) return null;
  const folded = long && !open && !writing;
  const unfold = () => {
    setRoom((text.current?.clientHeight ?? 0) + innerHeight);
    setOpen(true);
    setTimeout(() => setRoom(undefined), 700);
  };
  const jump = (id: string) => {
    if (folded) unfold();
    requestAnimationFrame(() =>
      document
        .getElementById(`card-${id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  };
  return (
    <Section id="card">
      <div className="card-grid" data-parts={parts.length > 1}>
        <div className="sheet min-w-0">
          {/* biome-ignore lint/a11y/noStaticElementInteractions: Focus inside the text opens it. */}
          <div
            className="card-text"
            data-folded={folded}
            onFocus={(event) => {
              if (folded && event.target.matches(":focus-visible"))
                showFocused(event.target, () => setOpen(true));
            }}
            ref={text}
            style={{ maxHeight: folded ? FOLDED : room }}
          >
            {shelves.map(({ list, name, role }) => {
              const own = look?.roles.includes(role ?? "") ? look : undefined;
              return (
                <div
                  className="card-shelf"
                  key={`${list[0].id} ${own?.id}`}
                  data-own={Boolean(own)}
                >
                  <div
                    className="flex flex-wrap items-baseline gap-x-4"
                    id={list[0].under ? undefined : `card-${list[0].id}`}
                  >
                    <Heading>{name}</Heading>
                    {own ? (
                      <p className="text-ui text-accent">{own.name}</p>
                    ) : null}
                  </div>
                  <div className="mt-4">
                    <Editable
                      label={name.toLowerCase()}
                      spot={role ? { part: role, path: ["text"] } : undefined}
                    >
                      {list.map((one) => (
                        <div
                          className="card-chapter"
                          id={one.under ? `card-${one.id}` : undefined}
                          key={one.id}
                        >
                          {one.under ? (
                            <h3 className="mb-2.5 text-[1.25em] leading-snug font-semibold text-ink">
                              {one.title}
                            </h3>
                          ) : null}
                          {one.body}
                        </div>
                      ))}
                    </Editable>
                  </div>
                </div>
              );
            })}
            {writing && blank.length ? (
              <div className="mt-10 flex flex-wrap gap-2">
                {blank.map(({ label, role }) => (
                  <Editable
                    add={label}
                    key={role}
                    label={label.toLowerCase()}
                    spot={{ part: role, path: ["text"] }}
                  />
                ))}
              </div>
            ) : null}
            {folded ? null : <End />}
          </div>
          {long && !writing ? (
            <div className="card-more" data-folded={folded}>
              <Button
                className="font-semibold"
                onClick={() => {
                  if (folded) return unfold();
                  setOpen(false);
                  document
                    .getElementById("card")
                    ?.scrollIntoView({ block: "start" });
                }}
              >
                {folded ? "Read more" : "Show less"}
              </Button>
            </div>
          ) : null}
        </div>
        {parts.length > 1 ? (
          <nav aria-label="Parts of the character" className="index">
            <p className="index-count">Tokens</p>
            <ol className="m-0 list-none p-0">
              {parts.map((one) => (
                <li key={one.id}>
                  <button
                    aria-current={
                      `card-${one.id}` === here ? "location" : undefined
                    }
                    className={cn("index-link", focusRing)}
                    data-under={Boolean(one.under)}
                    onClick={() => jump(one.id)}
                    type="button"
                  >
                    {`card-${one.id}` === here ? (
                      <motion.span
                        className="index-marker"
                        layoutId="card-part"
                        transition={timing.settle}
                      />
                    ) : null}
                    <span className="min-w-0 truncate">{one.title}</span>
                    <span className="text-meta text-mute tabular-nums">
                      {one.tokens ? COUNT.format(one.tokens) : null}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
      </div>
    </Section>
  );
}

function End() {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const watch = new IntersectionObserver(
      ([one]) => {
        if (!one.isIntersecting) return;
        setSeen(true);
        watch.disconnect();
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div className="card-end" ref={box}>
      <Wings className="size-7 text-accent" motion={seen ? "open" : "shut"} />
    </div>
  );
}
