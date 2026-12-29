"use client";

import { motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { Editable } from "@/components/work-page/Editable";
import { usePage } from "@/components/work-page/page-context";
import { Fold, Section, useArrived } from "@/components/work-page/Section";
import { Told } from "@/components/work-page/Told";
import { cn, focusRing } from "@/lib/cn";
import { type Look, lookCrop } from "@/lib/looks";
import type { Spot } from "@/lib/text-spot";
import { timing } from "@/lib/timing";
import { useCharacter } from "./character-context";

export function Greetings() {
  const { clear, look, looks, picture, setArt, source, theme, view, writing } =
    usePage();
  const character = useCharacter();
  const ways = character.openings;
  const [at, setAt] = useGreeting();
  const lookOf = (id: string) => looks.find((one) => one.greeting === id);
  const shown = picture(theme.greetings[ways[at]?.id]);
  const display = theme.display.greetings;
  const beside = view.pictures.length > 0 && theme.layout === "sidebar";
  const text = useRef<HTMLDivElement>(null);
  const arrived = useArrived(text, 0.15);
  useEffect(() => {
    if (!beside || display === "all") return;
    setArt(shown?.id);
    return () => setArt(undefined);
  }, [display, setArt, shown?.id, beside]);

  const many = useRef(ways.length);
  useEffect(() => {
    if (writing && ways.length > many.current) setAt(ways.length - 1);
    many.current = ways.length;
  }, [setAt, ways.length, writing]);

  if (!ways.length)
    return writing ? (
      <Section id="greetings" title="Greeting">
        <NewGreeting />
      </Section>
    ) : null;
  const title = ways.length > 1 ? "Greetings" : "Greeting";
  if (display === "all" && ways.length > 1)
    return (
      <Section id="greetings" title={title}>
        <ul className="m-0 grid list-none p-0">
          {ways.map((one, index) => (
            <li
              className="border-t border-ink/12 last:border-b"
              key={one.title}
            >
              <details className="group/way" name="greetings">
                <summary
                  className={cn(
                    "flex cursor-pointer list-none items-center gap-5 py-4 [&::-webkit-details-marker]:hidden",
                    focusRing,
                  )}
                >
                  <span className="w-6 shrink-0 text-ui text-mute tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-ink group-open/way:text-accent">
                    {one.title}
                  </span>
                  <LookThumb look={lookOf(one.id)} />
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-mute group-open/way:rotate-180"
                  />
                </summary>
                <div className="max-w-[44rem] pt-1 pb-8 pl-11">
                  <Inline id={theme.greetings[one.id]} />
                  <Written at={one.at}>
                    <Told text={one.text} />
                  </Written>
                </div>
              </details>
            </li>
          ))}
        </ul>
        <NewGreeting />
      </Section>
    );

  const now = ways[Math.min(at, ways.length - 1)];
  const cover = look?.picture ?? view.pictures[0];
  return (
    <Section
      action={
        ways.length > 1 ? (
          <div className={"-mr-2 flex flex-wrap @4xl:hidden"}>
            {ways.map((one, index) => (
              <button
                aria-label={`Greeting ${index + 1}`}
                aria-pressed={index === at}
                className={cn(
                  "relative h-10 min-w-9 cursor-pointer rounded-chip px-2 text-ui font-medium text-mute tabular-nums after:absolute after:inset-x-2.5 after:bottom-1 after:h-0.5 after:rounded-full hover:text-ink aria-pressed:text-ink aria-pressed:after:bg-accent",
                  focusRing,
                )}
                key={one.title}
                onClick={() => setAt(index)}
                type="button"
              >
                {index + 1}
              </button>
            ))}
          </div>
        ) : null
      }
      id="greetings"
      title={title}
    >
      <div
        className={cn(
          ways.length > 1 &&
            "grid items-start gap-x-[7cqw] @4xl:grid-cols-[minmax(0,1fr)_var(--aside)]",
        )}
      >
        <div
          className={cn(
            "max-w-[46rem] @4xl:min-h-60",
            arrived ? "stream" : "motion-safe:opacity-0",
          )}
          ref={text}
        >
          <Fragment key={at}>
            <Inline beside={beside} id={shown?.id} />
            <Written at={now.at}>
              {display === "chat" ? (
                <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                  <span className="grid size-11 place-items-center overflow-hidden rounded-full bg-fill text-mute">
                    {cover && clear ? (
                      // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                      <img
                        alt=""
                        className="size-full object-cover object-[50%_12%]"
                        src={source(cover.thumb)}
                      />
                    ) : (
                      character.short[0]
                    )}
                  </span>
                  <div className="grid justify-items-start gap-2">
                    <p className="text-ui font-semibold text-ink">
                      {character.short}
                    </p>
                    <Fold height={520}>
                      <div className="grid justify-items-start gap-2">
                        {now.text
                          .split(/\n+/)
                          .filter((line) => /[\p{L}\p{N}]/u.test(line))
                          .map((line, index) => (
                            <div
                              className="rounded-[18px] rounded-tl-[6px] bg-fill px-4.5 py-3"
                              // biome-ignore lint/suspicious/noArrayIndexKey: Bubbles follow the writing.
                              key={index}
                            >
                              <Told stream text={line} />
                            </div>
                          ))}
                      </div>
                    </Fold>
                  </div>
                </div>
              ) : (
                <Fold height={420}>
                  <div
                    className={cn(
                      now.words < 90 && "[--reading-size:1.3125rem]",
                    )}
                  >
                    <Told stream text={now.text} />
                  </div>
                </Fold>
              )}
            </Written>
          </Fragment>
        </div>
        {ways.length > 1 ? (
          <ol className="m-0 max-h-[32rem] list-none overflow-y-auto p-0 [scrollbar-width:thin] @max-4xl:hidden">
            {ways.map((one, index) => (
              <li key={one.title}>
                <button
                  aria-pressed={index === at}
                  className={cn(
                    "relative flex w-full cursor-pointer gap-4 border-b border-ink/12 py-3.5 pl-4 text-left text-ink/75 transition-colors hover:text-ink aria-pressed:text-ink",
                    focusRing,
                  )}
                  onClick={() => setAt(index)}
                  type="button"
                >
                  {index === at ? (
                    <motion.span
                      className="absolute inset-y-0 left-0 w-[3px] bg-accent"
                      layoutId="greeting"
                      transition={timing.settle}
                    />
                  ) : null}
                  <span className="w-5 shrink-0 text-ui text-mute tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate leading-snug">
                    {one.title}
                  </span>
                  <LookThumb look={lookOf(one.id)} />
                </button>
              </li>
            ))}
          </ol>
        ) : null}
      </div>
      <NewGreeting />
    </Section>
  );
}

export function useGreeting() {
  const { look, looks } = usePage();
  const { openings } = useCharacter();
  const [at, setAt] = useState(0);
  const [worn, setWorn] = useState(look);
  if (worn !== look) {
    setWorn(look);
    const place = openings.findIndex((one) => one.id === look?.greeting);
    const now = openings[at]?.id;
    if (place >= 0) setAt(place);
    else if (looks.some((one) => one.greeting === now)) setAt(0);
  }
  return [at, setAt] as const;
}

function LookThumb({ look }: { look?: Look }) {
  const { source } = usePage();
  if (!look) return null;
  return (
    <span className="size-6 shrink-0 overflow-hidden rounded-full bg-fill">
      {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
      <img
        alt={look.name}
        className="size-full object-cover"
        loading="lazy"
        src={source(look.picture.thumb)}
        style={lookCrop(look)}
        title={look.name}
      />
    </span>
  );
}

const greeting = (at: number): Spot => ({
  part: "greetings",
  path: ["texts", at, "text"],
});

export function Written({ at, children }: { at: number; children: ReactNode }) {
  const owner = useMaybeOwner();
  return (
    <Editable
      label="greeting"
      onRemove={() => owner?.removeText(greeting(at))}
      spot={greeting(at)}
    >
      {children}
    </Editable>
  );
}

export function NewGreeting() {
  const { held } = useCharacter();
  return (
    <Editable
      add="New greeting"
      className="mt-8 mb-5 max-w-[46rem]"
      label="greeting"
      spot={greeting(held.greetings)}
    />
  );
}

// a picture the page already shows beside the words is only repeated on a phone
function Inline({ beside = false, id }: { beside?: boolean; id?: string }) {
  const { picture, source } = usePage();
  const shown = picture(id);
  if (!shown) return null;
  return (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      className={cn(
        "mb-6 block max-h-[30rem] w-full rounded-(--corner) object-cover object-[50%_20%]",
        beside && "lg:hidden",
      )}
      loading="lazy"
      src={source(shown.url)}
    />
  );
}
