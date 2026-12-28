"use client";

import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { File, X } from "lucide-react";
import Link from "next/link";
import { BareCover } from "@/components/browse/BareCover";
import { Button } from "@/components/ui/button";
import { type BrowseType, fetchWork } from "@/lib/api/query";
import { cn } from "@/lib/cn";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { type Going, said, usePicture } from "./going";

const EASE = [0.22, 1, 0.36, 1] as const;

// several files at once, each one a cover that fills from the bottom as it goes up
export function Covers({
  all,
  onAway,
}: {
  all: Going[];
  onAway: (id: number) => void;
}) {
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-9 p-0 sm:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 xl:grid-cols-5">
      {all.map((one, at) => (
        <motion.li
          animate={{ opacity: 1, y: 0 }}
          className="group/card relative min-w-0"
          initial={{ opacity: 0, y: 28 }}
          key={one.id}
          transition={{
            delay: Math.min(at, 10) * 0.04,
            duration: 0.45,
            ease: EASE,
          }}
        >
          <Cover onAway={() => onAway(one.id)} one={one} />
        </motion.li>
      ))}
    </ul>
  );
}

function Cover({ onAway, one }: { onAway: () => void; one: Going }) {
  const { error, file, sent, work } = one;
  const local = usePicture(file);
  const { data: draft } = useQuery({
    enabled: Boolean(work) && !local,
    queryFn: () => fetchWork(work?.id ?? "", undefined, true),
    queryKey: ["upload", work?.id],
  });
  const picture = local || draft?.media.find((one) => one.isCover)?.mediumUrl;
  const type = work?.type as BrowseType | undefined;
  const risen = {
    clipPath: `inset(${error ? 100 : work ? 0 : 100 - Math.round(sent * 90)}% 0 0 0)`,
  };
  const rise =
    "absolute inset-0 size-full transition-[clip-path] duration-500 ease-(--ease-wipe)";
  return (
    <>
      <div className="relative aspect-3/4 overflow-hidden rounded-control bg-inset">
        {picture ? (
          <>
            {/* biome-ignore lint/performance/noImgElement: The picture is on this device or already sized. */}
            <img
              alt=""
              className="absolute inset-0 size-full object-cover object-top opacity-20"
              src={picture}
            />
            {/* biome-ignore lint/performance/noImgElement: The picture is on this device or already sized. */}
            <img
              alt=""
              className={cn(rise, "object-cover object-top")}
              src={picture}
              style={risen}
            />
          </>
        ) : type ? (
          <BareCover type={type} />
        ) : (
          <>
            <span className={cn(rise, "bg-accent-wash")} style={risen} />
            <span className="absolute inset-0 flex">
              <File
                aria-hidden="true"
                className="m-auto size-1/4 max-w-10 text-mute/70"
                strokeWidth={1.5}
              />
            </span>
          </>
        )}
        {error ? (
          <Button
            aria-label={`Remove ${file.name}`}
            className="absolute top-2 right-2"
            onClick={onAway}
            size="icon"
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <h2 className="mt-3 line-clamp-1 text-article leading-snug font-semibold wrap-anywhere text-ink group-hover/card:text-accent">
        {work ? (
          <Link
            className="text-ink outline-none group-hover/card:text-accent before:absolute before:inset-0 before:rounded-control focus-visible:before:ring-2 focus-visible:before:ring-accent"
            href={`${workHref(work.id, work.name)}?edit`}
            target="_blank"
          >
            {work.name}
          </Link>
        ) : (
          file.name
        )}
      </h2>
      <p
        aria-live="polite"
        className={cn("mt-1 text-ui", error ? "text-stop" : "text-mute")}
      >
        {type ? `${TYPE_LABELS[type]} draft` : said(one)}
      </p>
    </>
  );
}
