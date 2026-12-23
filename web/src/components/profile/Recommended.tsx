"use client";

import Link from "next/link";
import { NameCover } from "@/components/browse/BrowseCard";
import { usePage } from "@/components/work-page/page-context";
import { Section } from "@/components/work-page/Section";
import type { BrowseWork } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { CreatorHover } from "./CreatorCard";
import { useProfile } from "./profile-context";

export function Recommendations({ className }: { className?: string }) {
  const { profile } = useProfile();
  return (
    <ul className={cn("m-0 grid list-none grid-cols-1 gap-5 p-0", className)}>
      {profile.recommendations.map((work) => (
        <Row key={work.id} work={work} />
      ))}
    </ul>
  );
}

// someone else's work, with who made it and this creator's review
function Row({ work }: { work: BrowseWork }) {
  const { profile } = useProfile();
  const review = profile.reviews[work.id]?.trim();
  const name = workDisplayName(work.name);
  return (
    <li className="group/rec relative flex items-start gap-4">
      <span className="relative block aspect-3/4 w-19 shrink-0 overflow-hidden rounded-(--radius-control) bg-inset">
        {work.cover ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="size-full object-cover object-top transition-[scale] duration-300 group-hover/rec:scale-105"
            loading="lazy"
            src={work.cover.url}
          />
        ) : (
          <NameCover id={work.id} name="" type="" />
        )}
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <Link
          className={cn(
            "line-clamp-2 rounded-chip text-ui leading-snug font-semibold text-ink after:absolute after:inset-0 group-hover/rec:text-accent",
            focusRing,
          )}
          href={workHref(work.id, work.name)}
        >
          {name}
        </Link>
        <p className="mt-0.5 truncate text-meta text-mute">
          {TYPE_LABELS[work.type]} by{" "}
          <CreatorHover handle={work.creator}>
            <Link
              className={cn(
                "relative z-1 rounded-chip text-ink/85 hover:text-accent",
                focusRing,
              )}
              href={`/@${work.creator}`}
            >
              {work.creator}
            </Link>
          </CreatorHover>
        </p>
        {review ? <p className="review mt-2.5">{review}</p> : null}
      </div>
    </li>
  );
}

// under the works when the page has no column beside them
export function Recommended() {
  const { theme } = usePage();
  if (theme.layout === "sidebar" || theme.layout === "side") return null;
  return (
    <Section id="recommended" title="Recommends">
      <Recommendations className="gap-x-10 gap-y-7 @2xl:grid-cols-2 @5xl:grid-cols-3" />
    </Section>
  );
}
