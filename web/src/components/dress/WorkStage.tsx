"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Eye, MessageCircle } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ImageZoom } from "@/components/ui/image-zoom";
import { cn, focusRing } from "@/lib/cn";
import type { Dress } from "@/lib/dress";
import {
  readSessionPreference,
  readWorkReveal,
  writeWorkReveal,
} from "@/lib/nsfw-preference";
import { tagSearchHref } from "@/lib/tag-search";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { type StageView, shortName } from "@/lib/work-view";

function nameSize(name: string): string {
  if (name.length > 34) return "clamp(1.75rem, 2.6vw, 2.375rem)";
  if (name.length > 20) return "clamp(2rem, 3.4vw, 3rem)";
  return "clamp(2.375rem, 4.6vw, 4rem)";
}

export function WorkStage({
  actions,
  creator,
  dress,
  lead = false,
  view,
}: {
  actions: ReactNode;
  creator: ReactNode;
  dress: Dress;
  lead?: boolean;
  view: StageView;
}) {
  const wideBackdrop =
    view.pictures.find((one) => one.width / one.height > 1.3) ??
    view.pictures[0];
  const Heading = lead ? "h2" : "h1";
  const name = workDisplayName(view.name);
  const bare = view.pictures.length === 0;
  const center = dress.layout === "center";
  const rise = (order: number) => ({
    style: { "--order": order } as CSSProperties,
  });

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden",
        bare && "bg-accent-wash/60",
      )}
    >
      {dress.ground === "picture" && wideBackdrop && !view.adult ? (
        <div aria-hidden="true" className="absolute inset-0 -z-1">
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt=""
            className="size-full object-cover object-[50%_30%] opacity-30"
            src={wideBackdrop.url}
          />
          <span className="absolute inset-0 bg-linear-to-t from-field via-field/55 to-field/40" />
        </div>
      ) : null}
      <span
        aria-hidden="true"
        className={cn(
          "dress-pattern absolute inset-0 -z-1",
          bare && "!bg-(--dress-block)/35",
        )}
        data-pattern={dress.pattern}
        hidden={dress.pattern === "none"}
      />
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 -z-1 h-40 bg-linear-to-t from-field to-transparent"
      />
      <div
        className={cn(
          "mx-auto grid w-full max-w-(--shell) grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-10 px-(--gutter)",
          lead ? "py-10" : bare ? "pt-16 pb-24" : "pt-10 pb-14",
          center
            ? "justify-items-center text-center"
            : dress.layout === "left"
              ? "lg:grid-cols-[auto_minmax(0,1fr)]"
              : "lg:grid-cols-[minmax(0,1fr)_auto]",
        )}
      >
        <div
          className={cn(
            "flex min-w-0 max-w-[38rem] flex-col gap-5 max-lg:order-2",
            center && "order-2 items-center",
            dress.layout === "left" && "lg:order-2",
          )}
        >
          <div className="dress-rise" {...rise(0)}>
            {creator}
          </div>
          <div className="dress-rise" {...rise(1)}>
            <Heading
              className="dress-name leading-[1.04] tracking-[-0.02em] text-balance text-ink [overflow-wrap:anywhere]"
              style={{
                fontSize: `calc(${nameSize(name)} * var(--dress-size))`,
              }}
            >
              {lead ? (
                <Link
                  className={cn("text-ink hover:text-accent", focusRing)}
                  href={workHref(view.id, view.name)}
                >
                  {name}
                </Link>
              ) : (
                name
              )}
            </Heading>
          </div>
          {view.blurb ? (
            <p
              {...rise(2)}
              className={cn(
                "dress-rise max-w-[34rem] text-lede text-pretty text-ink/90",
                view.blurb.length > 320 && "line-clamp-6",
              )}
            >
              {view.blurb}
            </p>
          ) : null}
          <div {...rise(3)} className="dress-rise w-full">
            {actions}
          </div>
          <div
            {...rise(4)}
            className={cn(
              "dress-rise flex flex-wrap gap-x-5 gap-y-1.5 text-ui",
              center && "justify-center",
            )}
          >
            <span className="text-mute">{TYPE_LABELS[view.type]}</span>
            {view.parts.map((part) => (
              <a
                className="font-medium text-ink underline decoration-accent/50 underline-offset-4 hover:text-accent"
                href={
                  lead
                    ? `${workHref(view.id, view.name)}${part.href}`
                    : part.href
                }
                key={part.href}
              >
                {part.label}
              </a>
            ))}
          </div>
          {!lead && view.tags.length ? (
            <p
              {...rise(5)}
              className={cn(
                "dress-rise flex flex-wrap gap-x-3.5 gap-y-1 text-ui text-mute",
                center && "justify-center",
              )}
            >
              {view.tags.map((tag) => (
                <Link
                  className="hover:text-accent"
                  href={tagSearchHref(tag.value)}
                  key={tag.value}
                  prefetch={false}
                >
                  #{tag.label}
                </Link>
              ))}
            </p>
          ) : null}
        </div>
        {bare ? null : (
          <div
            className={cn(
              "dress-settle min-w-0 max-lg:order-1 max-lg:max-w-full max-lg:justify-self-center",
              center && "order-1",
              dress.layout === "left" && "lg:order-1",
            )}
          >
            <StageArt dress={dress} lead={lead} view={view} />
          </div>
        )}
      </div>
    </div>
  );
}

function StageArt({
  dress,
  lead,
  view,
}: {
  dress: Dress;
  lead: boolean;
  view: StageView;
}) {
  const [at, setAt] = useState(0);
  const [revealed, setRevealed] = useState(false);
  useEffect(() => {
    if (view.adult)
      setRevealed(
        readWorkReveal(view.id) || readSessionPreference() === "shown",
      );
  }, [view.adult, view.id]);
  const clear = !view.adult || view.preference === "shown" || revealed;
  const source = (url: string) => (clear ? url.replace("_blurred/", "/") : url);
  const picture = view.pictures[at];
  const ratio = picture ? picture.width / picture.height : 0.75;
  const height = lead ? 400 : 560;
  const shown = view.pictures.slice(0, 7);

  return (
    <div className="flex items-start gap-5 max-sm:flex-col">
      <div className="relative">
        <div className="dress-frame" data-frame={dress.frame}>
          <div
            className="art bg-media"
            style={{
              aspectRatio: ratio,
              width: `min(calc(100vw - 5.5rem), ${Math.round(Math.min(height * ratio, lead ? 560 : 640))}px, calc((100svh - 12rem) * ${ratio.toFixed(3)}))`,
            }}
          >
            {picture ? (
              <ImageZoom
                alt={`${view.name}, picture ${at + 1}`}
                className="size-full"
                detailSrc={source(picture.url)}
                revealOnHover
              >
                {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
                <img
                  alt={view.name}
                  className="block size-full object-cover"
                  height={picture.height}
                  src={source(picture.url)}
                  width={picture.width}
                />
              </ImageZoom>
            ) : null}
            {!clear ? (
              <Button
                className="absolute bottom-4 left-4"
                onClick={() => {
                  setRevealed(true);
                  writeWorkReveal(view.id);
                }}
              >
                <Eye aria-hidden="true" /> Show adult picture
              </Button>
            ) : null}
          </div>
        </div>
        {view.lines.length ? (
          <Voice
            lines={view.lines}
            name={shortName(view.name)}
            side={dress.layout}
          />
        ) : null}
      </div>
      {!lead && shown.length > 1 ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto">
          {shown.map((one, index) => (
            <li key={one.id}>
              <button
                aria-current={index === at}
                aria-label={`Show picture ${index + 1}`}
                className={cn(
                  "block size-14 cursor-pointer overflow-hidden rounded-chip bg-media transition-opacity duration-150",
                  focusRing,
                  index === at
                    ? "ring-2 ring-accent"
                    : "opacity-60 hover:opacity-100",
                )}
                onClick={() => setAt(index)}
                type="button"
              >
                {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
                <img
                  alt=""
                  className="size-full object-cover object-top"
                  src={source(one.thumb)}
                />
              </button>
            </li>
          ))}
          {view.pictures.length > shown.length ? (
            <li>
              <a
                className="grid size-14 place-items-center rounded-chip bg-fill text-meta font-medium text-ink hover:bg-fill-hover"
                href="#pictures"
              >
                +{view.pictures.length - shown.length}
              </a>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

function Voice({
  lines,
  name,
  side,
}: {
  lines: string[];
  name: string;
  side: Dress["layout"];
}) {
  const [at, setAt] = useState(0);
  const line = lines[at % lines.length];
  return (
    <button
      aria-label={`A line from ${name}'s card: ${line}${lines.length > 1 ? " Press for another." : ""}`}
      className={cn(
        "dress-speak absolute bottom-8 z-2 w-max max-w-[17.5rem] max-lg:max-w-[calc(100%-5rem)] cursor-pointer rounded-[18px] bg-accent-wash px-4.5 py-3.5 text-left text-[0.9375rem] leading-snug font-medium text-ink shadow-cover active:scale-[0.97]",
        focusRing,
        side === "left"
          ? "-right-10 rounded-bl-[4px] max-lg:right-3"
          : "-left-14 rounded-br-[4px] max-lg:left-3",
      )}
      onClick={() => setAt(at + 1)}
      style={{ transformOrigin: side === "left" ? "0% 100%" : "100% 100%" }}
      type="button"
    >
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          animate={{ opacity: 1, y: 0 }}
          className="block"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0, y: 8 }}
          key={at}
          transition={{ duration: 0.22 }}
        >
          {line}
        </motion.span>
      </AnimatePresence>
      {lines.length > 1 ? (
        <span
          aria-hidden="true"
          className="mt-2 flex items-center gap-1.5 text-meta font-normal text-accent"
        >
          <MessageCircle className="size-3.5" /> Say something else
        </span>
      ) : null}
    </button>
  );
}
