"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { ImageZoom } from "@/components/ui/image-zoom";
import { RichText } from "@/components/ui/RichText";
import { cn, focusRing } from "@/lib/cn";
import type { Added } from "@/lib/page-theme";
import { fill, type Picture } from "@/lib/work-view";
import { usePage } from "./page-context";
import { Deal, Section } from "./Section";

export function AddedSection({ section }: { section: Added }) {
  const { content, editing, open, picture, source } = usePage();
  if (section.kind === "quote")
    return section.line || editing ? (
      <Said
        behind={picture(section.picture)}
        id={section.id}
        line={section.line || "Your quote"}
      />
    ) : null;
  if (section.kind === "picture") {
    const shown = picture(section.picture);
    if (!shown) return null;
    return (
      <Section id={section.id}>
        <figure className="m-0">
          <ImageZoom
            alt={section.caption}
            className="overflow-hidden rounded-(--corner) bg-media"
            detailSrc={source(shown.url)}
            plain
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt={section.caption}
              className="block max-h-[80svh] w-full object-cover object-[50%_25%]"
              loading="lazy"
              src={source(shown.url)}
              style={{ aspectRatio: shown.width / shown.height }}
            />
          </ImageZoom>
          {section.caption ? (
            <figcaption className="mt-3 text-mute">
              {section.caption}
            </figcaption>
          ) : null}
        </figure>
      </Section>
    );
  }
  if (section.kind === "text") {
    if (!section.title && !section.text && !editing) return null;
    const shown = picture(section.picture);
    const title = section.title || (section.text ? "" : "Your title");
    return (
      <Section id={section.id} title={title}>
        <div
          className={cn(
            "grid grid-cols-1 items-start gap-10",
            shown && "@3xl:grid-cols-2 @3xl:gap-14",
          )}
        >
          <RichText
            className="reading max-w-[46rem] text-ink/90"
            text={
              (section.guide
                ? fill(section.text, content.short)
                : section.text) || (editing ? "Your text" : "")
            }
          />
          {shown ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="block max-h-[34rem] w-full rounded-(--corner) object-cover object-[50%_20%]"
              loading="lazy"
              src={source(shown.url)}
            />
          ) : null}
        </div>
      </Section>
    );
  }
  const people = section.people.flatMap((one) => {
    const entry = content.lore.find((other) => other.id === one.entry);
    return entry ? [{ entry, face: picture(one.picture) }] : [];
  });
  if (!people.length && !editing) return null;
  return (
    <Section id={section.id} title={section.title}>
      {people.length ? null : (
        <p className="text-mute">Pick lorebook entries in the panel.</p>
      )}
      <Deal
        as="ul"
        className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-8 p-0 @2xl:grid-cols-3 @4xl:grid-cols-4"
      >
        {people.map(({ entry, face }, index) => (
          <li key={entry.id} style={{ "--n": index } as CSSProperties}>
            <button
              className={cn(
                "group/person block w-full cursor-pointer rounded-(--corner) text-left",
                focusRing,
              )}
              data-entry={entry.id}
              onClick={() => open(entry.id)}
              type="button"
            >
              <span className="grid aspect-4/5 place-items-center overflow-hidden rounded-(--corner) bg-fill">
                {face ? (
                  // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                  <img
                    alt=""
                    className="size-full object-cover object-[50%_20%] transition-transform duration-500 ease-(--ease-wipe) group-hover/person:scale-[1.04] motion-reduce:transition-none"
                    loading="lazy"
                    src={source(face.url)}
                  />
                ) : (
                  <span className="dress-name text-[4rem] text-mute">
                    {[...entry.name][0]}
                  </span>
                )}
              </span>
              <span className="mt-3 block truncate text-article leading-snug font-semibold text-ink group-hover/person:text-accent">
                {entry.name}
              </span>
            </button>
          </li>
        ))}
      </Deal>
    </Section>
  );
}

function Said({
  behind,
  id,
  line,
}: {
  behind?: Picture;
  id: string;
  line: string;
}) {
  const { source } = usePage();
  const box = useRef<HTMLElement>(null);
  const words = `“${line}”`.split(/\s+/);
  useEffect(() => {
    const here = box.current;
    if (!here || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const draw = () => {
      frame = 0;
      const { height, top } = here.getBoundingClientRect();
      const part = (innerHeight - top) / (innerHeight * 0.55 + height * 0.5);
      here.style.setProperty(
        "--lit",
        Math.min(1.1, Math.max(0, part)).toFixed(3),
      );
      const drift = (top + height / 2 - innerHeight / 2) / innerHeight;
      here.style.setProperty(
        "--drift",
        Math.min(1, Math.max(-1, drift)).toFixed(3),
      );
    };
    const wait = () => {
      frame ||= requestAnimationFrame(draw);
    };
    draw();
    addEventListener("scroll", wait, { passive: true });
    addEventListener("resize", wait);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", wait);
      removeEventListener("resize", wait);
    };
  }, []);
  return (
    <section
      className={cn(
        "said relative isolate mt-(--gap) scroll-mt-32 overflow-hidden px-(--edge)",
        behind &&
          "flex min-h-[clamp(20rem,42cqw,36rem)] items-end py-[clamp(2.5rem,5cqw,4.5rem)]",
      )}
      data-behind={Boolean(behind)}
      id={id}
      ref={box}
    >
      {behind ? (
        <span aria-hidden="true" className="absolute inset-0 -z-1 bg-media">
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt=""
            className="said-picture size-full object-cover object-[50%_25%]"
            loading="lazy"
            src={source(behind.url)}
          />
          <span className="absolute inset-0 bg-linear-to-t from-media/90 via-media/45 to-transparent" />
        </span>
      ) : null}
      <blockquote
        className={cn(
          "dress-name m-0 max-w-[24em] text-[calc(clamp(1.625rem,3.6cqw,3.25rem)*var(--dress-size))] leading-[1.18] tracking-[-0.02em] text-balance",
          behind ? "text-on-media" : "text-ink",
        )}
      >
        {words.map((word, at) => (
          <span
            className="said-word"
            // biome-ignore lint/suspicious/noArrayIndexKey: Words follow the line.
            key={at}
            style={{ "--w": at / words.length } as CSSProperties}
          >
            {word}{" "}
          </span>
        ))}
      </blockquote>
    </section>
  );
}
