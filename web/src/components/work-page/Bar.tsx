"use client";

import { motion } from "framer-motion";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import { shellClasses } from "@/components/layout/Shell";
import { cn } from "@/lib/cn";
import { timing } from "@/lib/timing";
import { workDisplayName } from "@/lib/work-name";
import { usePage } from "./page-context";
import { useReading } from "./use-reading";

export function Bar({
  children,
  face,
  info,
  links,
}: {
  children: ReactNode;
  face?: string | null;
  info: RefObject<HTMLDivElement | null>;
  links: { id: string; label: string }[];
}) {
  const { look, source, theme, view } = usePage();
  const [shown, setShown] = useState(false);
  const cover = look?.picture ?? view.pictures[0];
  const thumb = face === undefined ? cover && source(cover.thumb) : face;
  const beside =
    (Boolean(cover) || face !== undefined) && theme.layout === "sidebar";
  const docks = Boolean(cover) && face === undefined && theme.layout === "side";
  const slot = docks ? (
    <span className="bar-rest h-10 w-8 shrink-0" data-dock="" />
  ) : null;
  const here = useReading(links.map((one) => one.id).join(" "), 0.4);

  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const top = info.current;
      const stays = beside && (top?.clientWidth ?? 0) >= 832;
      const past =
        top
          ?.querySelector(stays ? ".top-words" : ".top-acts")
          ?.getBoundingClientRect().bottom ?? 0;
      setShown(past < 56);
    };
    const wait = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    addEventListener("scroll", wait, { passive: true });
    addEventListener("resize", wait);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", wait);
      removeEventListener("resize", wait);
    };
  }, [beside, info]);

  return (
    <div
      className="bar bar-fade bg-field"
      data-shown={shown}
      data-under-header={shown || undefined}
      inert={!shown}
    >
      <div className={cn(shellClasses, "flex h-14 items-center gap-5")}>
        {theme.flip ? slot : null}
        <button
          className="bar-rise flex min-w-0 shrink cursor-pointer items-center gap-3 text-ui font-semibold text-ink"
          onClick={() => scrollTo({ top: 0, behavior: "smooth" })}
          type="button"
        >
          {thumb ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="bar-cover size-9 shrink-0 rounded-chip object-cover object-top"
              src={thumb}
            />
          ) : null}
          <span className="bar-name max-w-56 truncate">
            {workDisplayName(view.name)}
          </span>
        </button>
        <nav
          aria-label="Sections"
          className="bar-rise ml-2 flex h-full min-w-0 flex-1 gap-6 overflow-x-auto [scrollbar-width:none] max-md:hidden"
        >
          {links.map((one) => (
            <a
              aria-current={one.id === here ? "location" : undefined}
              className="relative flex shrink-0 items-center text-ui font-medium text-mute hover:text-ink aria-[current]:text-ink"
              href={`#${one.id}`}
              key={one.id}
            >
              {one.label}
              {one.id === here ? (
                <motion.span
                  className="absolute inset-x-0 bottom-2.5 h-0.5 rounded-full bg-accent"
                  layoutId="here"
                  transition={timing.settle}
                />
              ) : null}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-4">
          {theme.flip ? null : slot}
          <div className={cn(beside && "lg:hidden")}>{children}</div>
        </div>
      </div>
    </div>
  );
}
