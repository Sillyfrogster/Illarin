"use client";

import { motion } from "framer-motion";
import {
  Fragment,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Wings } from "@/components/brand/Wings";
import { Button } from "@/components/ui/button";
import { RichText } from "@/components/ui/RichText";
import { usePage } from "@/components/work-page/page-context";
import { Heading, Section } from "@/components/work-page/Section";
import { Told } from "@/components/work-page/Told";
import { useReading } from "@/components/work-page/use-reading";
import type { Chapter } from "@/lib/character-view";
import { cn, focusRing } from "@/lib/cn";
import { opened, tokenCount } from "@/lib/page-view";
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

function useParts(): Part[] {
  const { theme } = usePage();
  const { chapters, notes, short, turns } = useCharacter();
  const list: Part[] = chapters
    .filter((one) => !theme.hidden.includes(one.id.replace(/-\d+$/, "")))
    .map((one) => ({
      id: one.id,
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
              <p className="mb-1 text-ui font-semibold text-mute">
                {turn.mine ? "You" : short}
              </p>
              <Told text={turn.text} />
            </div>
          ))}
        </div>
      ),
    });
  if (notes.length > 20 && !theme.hidden.includes("notes"))
    list.push({
      id: "notes",
      title: "Creator’s notes",
      body: <RichText className="reading text-ink/90" text={notes} />,
    });
  return list;
}

// a rough height in pixels, so the server already sends a long card folded
const guess = (parts: { tokens?: number }[]) =>
  parts.reduce((sum, one) => sum + 90 + (one.tokens ?? 0) * 1.6, 0);

export function Card() {
  const parts = useParts();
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
  }, [ids]);

  if (!parts.length) return null;
  const folded = long && !open;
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
          <div
            className="card-text"
            data-folded={folded}
            ref={text}
            style={{ maxHeight: folded ? FOLDED : room }}
          >
            {parts.map((one, at) => {
              const before = parts[at - 1];
              const first =
                one.under && one.under !== (before?.under ?? before?.title);
              return (
                <Fragment key={one.id}>
                  {first ? (
                    <div className="card-part">
                      <Heading>{one.under}</Heading>
                    </div>
                  ) : null}
                  <div
                    className={cn(one.under ? "card-chapter" : "card-part")}
                    id={`card-${one.id}`}
                  >
                    {one.under ? (
                      <h3 className="text-[1.25em] leading-snug font-semibold text-ink">
                        {one.title}
                      </h3>
                    ) : (
                      <Heading>{one.title}</Heading>
                    )}
                    <div className="card-body">{one.body}</div>
                  </div>
                </Fragment>
              );
            })}
            {folded ? null : <End />}
          </div>
          {long ? (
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
          <nav aria-label="Parts of the card" className="index">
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
