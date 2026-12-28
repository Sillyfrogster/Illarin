"use client";

import { Download, EyeOff } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState, ViewTransition } from "react";
import { SupporterName } from "@/components/support/SupporterName";
import type { BrowseWork, NsfwPreference, ThemePhoto } from "@/lib/api/query";
import { appOnly } from "@/lib/apps";
import { useMoving } from "@/lib/moving";
import { workDisplayName } from "@/lib/work-name";
import { workHref } from "@/lib/work-url";
import { fill, shortName } from "@/lib/work-view";
import { BareCover } from "./BareCover";
import { useOpening } from "./use-opening";
import { useResting } from "./use-resting";

const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function Listing({
  eager,
  preference,
  work,
}: {
  eager: boolean;
  preference: NsfwPreference;
  work: BrowseWork;
}) {
  const [failed, setFailed] = useState(false);
  const about = fill(work.blurb, shortName(work.name)).trim();
  const app = appOnly(work);
  const { box, open, opening, travels } = useOpening(work.id);
  const { resting, watch } = useResting();
  const moving = useMoving(work.cover?.movingUrl, resting);
  return (
    <li
      className="group/card relative flex min-w-0 gap-4 has-[[data-returning]]:z-60 sm:gap-5"
      data-opening={opening}
      {...watch}
    >
      <ViewTransition {...travels}>
        <div
          ref={box}
          className="relative size-28 shrink-0 overflow-hidden rounded-control bg-inset sm:size-36"
        >
          {work.cover && !failed ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="size-full object-cover object-top transition-transform duration-500 ease-(--ease-wipe) group-hover/card:scale-[1.04] motion-reduce:transition-none"
              height={work.cover.height}
              loading={eager ? "eager" : "lazy"}
              onError={() => setFailed(true)}
              src={moving ?? work.cover.url}
              width={work.cover.width}
            />
          ) : (
            <BareCover type={work.type} />
          )}
          {work.isNsfw && preference !== "shown" ? <AdultMark /> : null}
        </div>
      </ViewTransition>
      <div className="flex min-w-0 flex-1 flex-col py-0.5">
        <h3 className="line-clamp-2 text-article leading-snug font-semibold text-balance [overflow-wrap:anywhere]">
          <Name open={open} work={work} />
        </h3>
        {about.length > 8 ? (
          <p className="mt-1.5 line-clamp-3 text-ui leading-normal text-ink/75">
            {about}
          </p>
        ) : null}
        <Foot app={app} work={work} />
      </div>
    </li>
  );
}

export function Screen({
  eager,
  photos,
  preference,
  work,
}: {
  eager: boolean;
  photos: ThemePhoto[];
  preference: NsfwPreference;
  work: BrowseWork;
}) {
  const desktop = photos.find((one) => one.device === "desktop");
  const phone = photos.find((one) => one.device === "phone");
  const { open, opening } = useOpening(work.id);
  return (
    <li
      className="group/card relative flex min-w-0 flex-col"
      data-opening={opening}
    >
      <div className="relative">
        {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
        <img
          alt=""
          className="block aspect-[2160/1350] h-auto w-full rounded-control bg-inset object-cover object-top"
          height={1350}
          loading={eager ? "eager" : "lazy"}
          sizes="(min-width: 64rem) 26rem, (min-width: 40rem) 50vw, 90vw"
          src={desktop?.mediumUrl}
          srcSet={
            desktop &&
            `${desktop.smallUrl} 640w, ${desktop.mediumUrl} 1200w, ${desktop.fullUrl} 2160w`
          }
          width={2160}
        />
        {phone ? (
          <span className="screen-phone">
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt=""
              height={phone.height}
              loading="lazy"
              src={phone.smallUrl}
              width={phone.width}
            />
          </span>
        ) : null}
        {work.isNsfw && preference !== "shown" ? <AdultMark /> : null}
      </div>
      <div className="flex min-w-0 flex-1 flex-col pt-3.5">
        <h3 className="line-clamp-1 text-article leading-snug font-semibold [overflow-wrap:anywhere]">
          <Name open={open} work={work} />
        </h3>
        <Foot app={appOnly(work)} work={work} />
      </div>
    </li>
  );
}

function Name({
  open,
  work,
}: {
  open: () => void;
  work: BrowseWork;
}): ReactNode {
  return (
    <Link
      className="text-ink outline-none group-hover/card:text-accent before:absolute before:inset-0 before:z-1 before:rounded-control focus-visible:before:ring-2 focus-visible:before:ring-accent"
      href={workHref(work.id, work.name)}
      onNavigate={open}
      transitionTypes={["nav-forward"]}
    >
      {workDisplayName(work.name)}
    </Link>
  );
}

function Foot({ app, work }: { app?: string; work: BrowseWork }) {
  return (
    <p className="mt-auto flex min-w-0 items-center gap-3 pt-1.5 text-ui text-mute">
      <Link
        className="relative z-2 truncate hover:text-ink hover:underline"
        href={`/@${work.creator}`}
        prefetch={false}
      >
        <SupporterName still style={work.creatorStyle}>
          {work.creator}
        </SupporterName>
      </Link>
      {app ? <span className="shrink-0">{app} only</span> : null}
      {work.downloadCount ? (
        <span className="ml-auto flex shrink-0 items-center gap-1 text-meta tabular-nums">
          <Download aria-hidden="true" className="size-3" />
          <span className="sr-only">Downloads: </span>
          {COMPACT.format(work.downloadCount)}
        </span>
      ) : null}
    </p>
  );
}

function AdultMark() {
  return (
    <span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-chip bg-media/85 px-2 py-1 text-meta font-medium text-on-media">
      <EyeOff aria-hidden="true" className="size-3.5" />
      Adult
    </span>
  );
}
