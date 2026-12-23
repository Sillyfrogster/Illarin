"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Download, EyeOff } from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { CreatorHover } from "@/components/profile/CreatorCard";
import type { BrowseWork, NsfwPreference, WorkDetail } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { plainLook } from "@/lib/dress";
import { holdScroll, workCoverTransition } from "@/lib/view-transitions";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import {
  entries,
  facts,
  fill,
  fragments,
  groups,
  openings,
  scripts,
  shortName,
  spokenLines,
} from "@/lib/work-view";
import { usePeek, usePrefetchPeek } from "./peek";

const REST = 220;
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const OWN_STATE = {
  draft: "Draft",
  taken_down: "Taken down",
  unlisted: "Unlisted",
};
const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function BrowseCard({
  action,
  byline = true,
  eager = false,
  mixed = false,
  preference,
  updated,
  work,
}: {
  action?: ReactNode;
  byline?: boolean;
  eager?: boolean;
  mixed?: boolean;
  preference: NsfwPreference;
  updated?: string;
  work: BrowseWork;
}) {
  const [resting, setResting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const prefetch = usePrefetchPeek();
  const blurred = work.isNsfw === true && preference !== "shown";
  const name = workDisplayName(work.name);
  const about = fill(work.blurb, shortName(work.name)).trim();
  useEffect(() => () => clearTimeout(timer.current), []);

  function rest() {
    prefetch(work.id);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setResting(true), REST);
  }
  function leave() {
    clearTimeout(timer.current);
    setResting(false);
  }

  return (
    <li
      className="group/card relative flex min-w-0 flex-col"
      onBlur={leave}
      onFocus={rest}
      onPointerEnter={(event) => event.pointerType === "mouse" && rest()}
      onPointerLeave={leave}
    >
      <div className="relative">
        <ViewTransition
          {...(leaving ? workCoverTransition(work.id) : { default: "none" })}
        >
          <div className="relative aspect-3/4 overflow-hidden rounded-control bg-inset">
            {work.cover && !failed ? (
              // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
              <img
                alt=""
                className="size-full object-cover object-top transition-[filter] duration-200 group-hover/card:brightness-110"
                height={work.cover.height}
                loading={eager ? "eager" : "lazy"}
                onError={() => setFailed(true)}
                src={work.cover.url}
                width={work.cover.width}
              />
            ) : (
              <NameCover
                id={work.id}
                name={name}
                type={TYPE_LABELS[work.type]}
              />
            )}
            <span className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 text-meta font-medium text-on-media">
              {blurred ? (
                <span className="flex items-center gap-1.5 rounded-chip bg-media/85 px-2 py-1">
                  <EyeOff aria-hidden="true" className="size-3.5" />
                  Adult
                </span>
              ) : null}
              {work.ownerState ? (
                <span className="rounded-chip bg-media/85 px-2 py-1">
                  {OWN_STATE[work.ownerState]}
                </span>
              ) : null}
            </span>
          </div>
        </ViewTransition>
        <AnimatePresence>
          {resting && !blurred ? <Inside key="inside" work={work} /> : null}
        </AnimatePresence>
        {action ? (
          <div className="absolute top-2 right-2 z-3">{action}</div>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col pt-3">
        <h3 className="line-clamp-1 text-article leading-snug font-semibold text-ink [overflow-wrap:anywhere] group-hover/card:text-accent">
          <Link
            className="text-ink outline-none group-hover/card:text-accent before:absolute before:inset-0 before:z-1 before:rounded-control focus-visible:before:ring-2 focus-visible:before:ring-accent"
            href={workHref(work.id, work.name)}
            onClick={() => {
              holdScroll();
              setLeaving(true);
            }}
            transitionTypes={["nav-forward"]}
          >
            {name}
          </Link>
        </h3>
        {about.length > 8 ? (
          <p className="mt-1 line-clamp-2 text-ui leading-snug text-ink/75">
            {about}
          </p>
        ) : null}
        <p className="mt-1.5 flex min-w-0 items-center gap-2 text-meta text-mute">
          {mixed ? (
            <span className="shrink-0">{TYPE_LABELS[work.type]}</span>
          ) : null}
          {byline ? (
            <CreatorHover handle={work.creator}>
              <Link
                className="relative z-2 truncate hover:text-ink hover:underline"
                href={`/@${work.creator}`}
                prefetch={false}
              >
                {work.creator}
              </Link>
            </CreatorHover>
          ) : null}
          {updated ? (
            <span className="shrink-0">
              <span className="sr-only">Updated </span>
              {DAY.format(new Date(updated))}
            </span>
          ) : null}
          {work.downloadCount ? (
            <span className="ml-auto flex shrink-0 items-center gap-1 tabular-nums">
              <Download aria-hidden="true" className="size-3" />
              <span className="sr-only">Downloads: </span>
              {COMPACT.format(work.downloadCount)}
            </span>
          ) : null}
        </p>
      </div>
    </li>
  );
}

export function NameCover({
  id,
  name,
  type,
}: {
  id: string;
  name: string;
  type: string;
}) {
  const { hue, pattern } = plainLook(id);
  return (
    <span
      aria-hidden="true"
      className="name-cover absolute inset-0 flex flex-col justify-end p-4 [container-type:inline-size]"
      style={{ background: `oklch(0.3 0.075 var(--plain-hue, ${hue}))` }}
    >
      <span
        className="dress-pattern absolute inset-0"
        data-pattern={pattern}
        style={{ background: `oklch(0.39 0.09 var(--plain-hue, ${hue}))` }}
      />
      <span className="relative line-clamp-4 text-[clamp(1.125rem,14cqi,2rem)] leading-[1.05] font-semibold text-balance text-on-media">
        {name}
      </span>
      <span className="relative mt-2 text-meta text-on-media/75">{type}</span>
    </span>
  );
}

function Inside({ work }: { work: BrowseWork }) {
  const { work: detail } = usePeek(work.id, true);
  if (!detail) return null;
  const line = spokenLines(detail)[0];
  if (line)
    return (
      <motion.p
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="pointer-events-none absolute right-3 -bottom-2 left-[-0.75rem] z-2 rounded-[16px] rounded-br-[4px] bg-accent-wash px-4 py-3 text-ui leading-snug font-medium text-ink shadow-popover"
        exit={{ opacity: 0, transition: { duration: 0.1 } }}
        initial={{ opacity: 0, scale: 0.85, y: 6 }}
        style={{ transformOrigin: "100% 100%" }}
        transition={{ type: "spring", duration: 0.35, bounce: 0.25 }}
      >
        <span className="line-clamp-4">{line}</span>
      </motion.p>
    );
  const rows = inside(detail);
  if (!rows.length) return null;
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="pointer-events-none absolute inset-x-0 bottom-0 z-2 rounded-b-control bg-media/92 px-4 py-3.5"
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      initial={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      {rows.map((row, at) => (
        <p
          className={cn(
            "line-clamp-3 text-meta text-on-media/80",
            at === 0 && "text-ui font-medium text-on-media",
            at === 1 && "mt-0.5",
          )}
          key={row}
        >
          {row}
        </p>
      ))}
    </motion.div>
  );
}

const total = (many: number, one: string, more = `${one}s`) =>
  many ? `${many.toLocaleString("en-US")} ${many === 1 ? one : more}` : "";

function inside(work: WorkDetail): string[] {
  if (work.type === "lorebook") {
    const parts = groups(entries(work), "Entries");
    const names = (
      parts.length > 2
        ? parts.slice(1).map((group) => group.name)
        : parts.flatMap((group) => group.items.map((item) => item.name))
    ).slice(0, 7);
    return [
      total(
        parts.reduce((sum, group) => sum + group.items.length, 0),
        "entry",
        "entries",
      ),
      names.join(", "),
    ];
  }
  if (work.type === "preset") {
    const parts = groups(fragments(work), "Prompts");
    return [
      [
        total(
          parts.reduce((sum, group) => sum + group.items.length, 0),
          "prompt",
        ),
        total(scripts(work).length, "regex script"),
      ]
        .filter(Boolean)
        .join(", "),
      parts
        .slice(1, 7)
        .map((group) => group.name)
        .join(", "),
    ].filter(Boolean);
  }
  if (work.type === "character") {
    const known = facts(work)
      .slice(0, 3)
      .map((one) => `${one.name}: ${one.value}`);
    const counts = [
      total(openings(work).length, "opening"),
      total(entries(work).length, "lorebook entry", "lorebook entries"),
    ]
      .filter(Boolean)
      .join(", ");
    return [counts, ...known].filter(Boolean);
  }
  const pictures = work.media.length;
  return pictures > 1 ? [`${pictures} pictures inside`] : [];
}
