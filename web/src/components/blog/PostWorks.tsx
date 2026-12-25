"use client";

import Link from "next/link";
import { BareCover } from "@/components/browse/BareCover";
import { BrowseCard } from "@/components/browse/BrowseCard";
import { useOpening } from "@/components/browse/use-opening";
import { SupporterName } from "@/components/support/SupporterName";
import type { BrowseWork } from "@/lib/api/query";
import type { PostWorks as Held } from "@/lib/post-works";
import { supporter } from "@/lib/support";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { fill, shortName } from "@/lib/work-view";

export function PostWorks({ ids, held }: { held: Held; ids: string[] }) {
  const works = ids.flatMap(
    (id) => held.works.find((one) => one.id === id) ?? [],
  );
  const [only] = works;
  if (!only) return null;
  if (works.length === 1) return <Single work={only} />;
  return (
    <ul
      className="post-works m-0 list-none p-0 font-ui"
      data-many={Math.min(works.length, 4)}
    >
      {works.map((work) => (
        <BrowseCard
          key={work.id}
          mixed
          preference={held.preference}
          work={work}
        />
      ))}
    </ul>
  );
}

function Single({ work }: { work: BrowseWork }) {
  const { open } = useOpening(work.id);
  const about = fill(work.blurb, shortName(work.name)).trim();
  return (
    <div className="post-work group/work relative flex items-center gap-5 rounded-card bg-plane p-4 font-ui transition-colors duration-160 hover:bg-fill sm:gap-6">
      <div className="w-28 shrink-0 overflow-hidden rounded-control bg-inset sm:w-36">
        {work.cover ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="aspect-3/4 h-auto w-full object-cover object-top"
            height={work.cover.height}
            loading="lazy"
            src={work.cover.url}
            width={work.cover.width}
          />
        ) : (
          <div className="relative aspect-3/4">
            <BareCover type={work.type} />
          </div>
        )}
      </div>
      <div className="min-w-0">
        <p className="text-meta text-mute">{TYPE_LABELS[work.type]}</p>
        <p className="mt-0.5 text-name-m font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">
          <Link
            className="text-ink outline-none! group-hover/work:text-accent before:absolute before:inset-0 before:rounded-card focus-visible:before:ring-2 focus-visible:before:ring-accent"
            href={workHref(work.id, work.name)}
            onNavigate={open}
            transitionTypes={["nav-forward"]}
          >
            {workDisplayName(work.name)}
          </Link>
        </p>
        {about ? (
          <p className="mt-1.5 line-clamp-3 text-ui leading-snug text-ink/75">
            {about}
          </p>
        ) : null}
        <p className="mt-2.5 text-ui text-mute">
          <Link
            className="relative z-1 hover:text-ink hover:underline"
            href={`/@${work.creator}`}
            prefetch={false}
          >
            <SupporterName still style={supporter(work.creator)?.name}>
              {work.creator}
            </SupporterName>
          </Link>
        </p>
      </div>
    </div>
  );
}
