"use client";

import { type CSSProperties, useState } from "react";
import { Thumbs } from "@/components/work-page/Customize";
import { usePage } from "@/components/work-page/page-context";
import { Deal, More, Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import { PEOPLE, type Person } from "@/lib/pack-view";
import type { Picture } from "@/lib/work-view";
import { useFaces, usePack } from "./pack-context";
import { Written } from "./Written";

const FEW = 4;
const SHORT = 900;
const FIRST = 12;

// rows come out full for the smaller packs
const across = (total: number) =>
  total === 5 ? 5 : total === 3 || total === 6 || total === 9 ? 3 : 4;

export function Lineup() {
  const { people } = usePack();
  const faces = useFaces();
  const [all, setAll] = useState(false);
  const pictured = people.some((one) => faces[one.id]);
  const whole =
    people.length <= FEW &&
    people.every(
      (one) =>
        one.parts.reduce((sum, part) => sum + part.text.length, 0) < SHORT,
    );
  if (people.length === 1)
    return <Alone face={faces[people[0].id]} person={people[0]} />;
  const shown =
    all || people.length < FIRST + 4 ? people : people.slice(0, FIRST);
  return (
    <Section id="people" title={PEOPLE}>
      <Deal
        as="ul"
        className="lineup"
        key={String(pictured)}
        style={
          {
            "--most": whole ? people.length : across(people.length),
          } as CSSProperties
        }
      >
        {shown.map((one, at) => (
          <li key={one.id} style={{ "--n": at } as CSSProperties}>
            {whole ? (
              <Whole face={faces[one.id]} person={one} />
            ) : (
              <Glimpse face={faces[one.id]} framed={pictured} person={one} />
            )}
          </li>
        ))}
      </Deal>
      {shown.length < people.length ? (
        <p className="mt-10">
          <More onClick={() => setAll(true)}>Show all {people.length}</More>
        </p>
      ) : null}
    </Section>
  );
}

const NAME =
  "dress-name text-[calc(clamp(1.625rem,2.3cqw,2.125rem)*var(--dress-size))] leading-tight tracking-[-0.015em] text-balance text-ink [overflow-wrap:anywhere]";

function Face({ picture }: { picture: Picture }) {
  const { source } = usePage();
  return (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img alt="" className="face" loading="lazy" src={source(picture.url)} />
  );
}

function Alone({ face, person }: { face?: Picture; person: Person }) {
  const [first, ...rest] = person.parts;
  const split = !face && rest.length > 0;
  return (
    <Section id="people" title={person.name}>
      <div className="alone" data-split={split || Boolean(face)}>
        {face ? <Face picture={face} /> : null}
        <div className="max-w-[46rem] min-w-0 *:first:mt-0">
          <Written parts={split ? [first] : person.parts} />
        </div>
        {split ? (
          <div className="min-w-0 *:first:mt-0">
            <Written parts={rest} />
          </div>
        ) : null}
      </div>
    </Section>
  );
}

function Whole({ face, person }: { face?: Picture; person: Person }) {
  return (
    <article className="person">
      {face ? <Face picture={face} /> : null}
      <div className="min-w-0">
        <h3 className={NAME}>{person.name}</h3>
        <Written parts={person.parts} />
      </div>
    </article>
  );
}

function Glimpse({
  face,
  framed,
  person,
}: {
  face?: Picture;
  framed: boolean;
  person: Person;
}) {
  const { content, open } = usePage();
  const entry = content.lore.find((one) => one.id === person.id);
  return (
    <button
      className={cn(
        "group/person block w-full cursor-pointer rounded-(--corner) text-left",
        focusRing,
      )}
      data-entry={person.id}
      onClick={() => open(person.id)}
      type="button"
    >
      {face ? (
        <Face picture={face} />
      ) : framed ? (
        <span
          aria-hidden="true"
          className="face dress-name text-[4rem] text-ink/35"
        >
          {person.name[0]}
        </span>
      ) : null}
      <span
        className={cn(
          framed
            ? "line-clamp-2 text-[1.125rem] leading-snug font-semibold text-balance text-ink"
            : NAME,
          "group-hover/person:text-accent",
        )}
      >
        {person.name}
      </span>
      <span className="mt-1.5 line-clamp-3 leading-relaxed text-ink/70">
        {entry?.gist}
      </span>
    </button>
  );
}

export function FacePictures() {
  const { change, theme, view } = usePage();
  const { people } = usePack();
  const faces = useFaces();
  const [picked, setPicked] = useState(people[0]?.id);
  if (!view.pictures.length || !picked) return null;
  return (
    <>
      <p className="text-ui text-mute">Picture for each character</p>
      {people.length > 1 ? (
        <div className="flex max-h-44 flex-wrap gap-1 overflow-y-auto [scrollbar-width:thin]">
          {people.map((one) => (
            <button
              aria-pressed={one.id === picked}
              className={cn(
                "h-10 max-w-full cursor-pointer truncate rounded-(--radius-control) px-3 text-ui font-medium text-mute hover:bg-fill hover:text-ink aria-pressed:bg-fill aria-pressed:text-ink",
                faces[one.id] && "text-accent",
                focusRing,
              )}
              key={one.id}
              onClick={() => setPicked(one.id)}
              type="button"
            >
              {one.name}
            </button>
          ))}
        </div>
      ) : null}
      <Thumbs
        none
        onPick={(id) =>
          change({ faces: { ...theme.faces, [picked]: id ?? "none" } })
        }
        picked={faces[picked]?.id}
      />
    </>
  );
}
