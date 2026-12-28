"use client";

import { Download, Upload } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Slices } from "@/components/work/Slices";
import { WorkOwnerMenu } from "@/components/work/WorkOwnerMenu";
import { cn, focusRing } from "@/lib/cn";
import type { ShownWork } from "@/lib/profile-shown";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { useProfile } from "./profile-context";

const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function Showcase() {
  const { all, showcase } = useProfile();
  if (!showcase.length) return null;
  return (
    <Slices
      adultShown={all?.nsfwPreference === "shown"}
      words={(work) => <Words work={work} />}
      works={showcase}
    />
  );
}

// the owner's empty places, before anything is published
export function Blank() {
  return (
    <div className="show" style={{ "--n": 4 } as CSSProperties}>
      <div className="slices">
        <Link
          className={cn(
            "slice blank grid place-items-center text-center hover:text-accent",
            focusRing,
          )}
          data-open="true"
          href="/upload"
        >
          <span className="grid justify-items-center gap-4 p-6">
            <Upload aria-hidden="true" className="size-7" />
            <span className="text-section font-semibold">
              Upload your first work
            </span>
          </span>
        </Link>
        <span className="slice blank" />
        <span className="slice blank opacity-65" />
        <span className="slice blank opacity-35" />
      </div>
    </div>
  );
}

function Words({ work }: { work: ShownWork }) {
  const { profile, updated } = useProfile();
  const day = updated[work.id];
  const about = work.about || (work.line ? `“${work.line}”` : "");
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-3 text-meta text-ink/75">
        {TYPE_LABELS[work.type]}
        {work.downloadCount ? (
          <span className="flex items-center gap-1 tabular-nums">
            <Download aria-hidden="true" className="size-3" />
            <span className="sr-only">Downloads: </span>
            {COMPACT.format(work.downloadCount)}
          </span>
        ) : null}
        {day ? (
          <span>
            {new Date(day).toLocaleDateString("en-US", {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            })}
          </span>
        ) : null}
      </span>
      <span className="mt-1 flex items-center justify-between gap-3">
        <Link
          className="line-clamp-1 text-section font-semibold text-ink hover:text-accent"
          href={workHref(work.id, work.name)}
          tabIndex={-1}
        >
          {workDisplayName(work.name)}
        </Link>
        {profile.isOwner ? <WorkOwnerMenu work={work} /> : null}
      </span>
      {about ? (
        <span className="mt-1.5 line-clamp-3 max-w-[40rem] text-ui leading-normal text-pretty text-ink/80">
          {about}
        </span>
      ) : null}
    </>
  );
}
