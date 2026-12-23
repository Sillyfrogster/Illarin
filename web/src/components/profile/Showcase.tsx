"use client";

import { Download, EyeOff, Upload } from "lucide-react";
import Link from "next/link";
import {
  type CSSProperties,
  useEffect,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { NameCover } from "@/components/browse/BrowseCard";
import { cn, focusRing } from "@/lib/cn";
import type { ShownWork } from "@/lib/profile-shown";
import { holdScroll, workCoverTransition } from "@/lib/view-transitions";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { useProfile } from "./profile-context";

const REST = 90;
const COMPACT = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function Showcase() {
  const { all, showcase } = useProfile();
  const [wanted, setWanted] = useState<string>();
  const [leaving, setLeaving] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!showcase.length) return null;
  const open = showcase.find((one) => one.id === wanted) ?? showcase[0];
  const hides = all?.nsfwPreference !== "shown";
  return (
    <div className="show" style={{ "--n": showcase.length } as CSSProperties}>
      <ul className="slices m-0 list-none p-0">
        {showcase.map((work) => {
          const on = work === open;
          return (
            <li
              className="slice"
              data-open={on}
              key={work.id}
              onPointerEnter={(event) => {
                if (event.pointerType !== "mouse") return;
                clearTimeout(timer.current);
                timer.current = setTimeout(() => setWanted(work.id), REST);
              }}
              onPointerLeave={() => clearTimeout(timer.current)}
              style={
                {
                  "--face": (work.focus?.x ?? 50) / 100,
                } as CSSProperties
              }
            >
              <Link
                className="absolute inset-0 rounded-(--corner) outline-none"
                href={workHref(work.id, work.name)}
                onClick={(event) => {
                  if (!on) {
                    event.preventDefault();
                    setWanted(work.id);
                    return;
                  }
                  holdScroll();
                  setLeaving(work.id);
                }}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible"))
                    setWanted(work.id);
                }}
                transitionTypes={["nav-forward"]}
              >
                <span className="sr-only">{workDisplayName(work.name)}</span>
                <ViewTransition
                  {...(leaving === work.id
                    ? workCoverTransition(work.id)
                    : { default: "none" })}
                >
                  <span className="slice-picture">
                    <Cover work={work} />
                  </span>
                </ViewTransition>
                {hides && work.isNsfw && on ? (
                  <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-chip bg-media/85 px-2 py-1 text-meta font-medium text-on-media">
                    <EyeOff aria-hidden="true" className="size-3.5" /> Adult
                  </span>
                ) : null}
                {work.cover ? null : (
                  <span aria-hidden="true" className="slice-name">
                    {workDisplayName(work.name)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="show-captions">
        {showcase.map((work) => (
          <div
            className={cn("show-caption", work === open && "swap")}
            data-open={work === open}
            key={work.id}
          >
            <Words work={work} />
          </div>
        ))}
      </div>
    </div>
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

function Cover({ work }: { work: ShownWork }) {
  const [failed, setFailed] = useState(false);
  if (!work.cover || failed)
    return (
      <NameCover
        id={work.id}
        name={workDisplayName(work.name)}
        type={TYPE_LABELS[work.type]}
      />
    );
  return (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img
      alt=""
      className="size-full object-cover"
      height={work.cover.height}
      onError={() => setFailed(true)}
      src={work.cover.url}
      style={{
        objectPosition: `${work.focus?.x ?? 50}% ${Math.min(work.focus?.y ?? 0, 30)}%`,
      }}
      width={work.cover.width}
    />
  );
}

function Words({ work }: { work: ShownWork }) {
  const { updated } = useProfile();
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
      <Link
        className="mt-1 line-clamp-1 w-fit text-section font-semibold text-ink hover:text-accent"
        href={workHref(work.id, work.name)}
        tabIndex={-1}
      >
        {workDisplayName(work.name)}
      </Link>
      {about ? (
        <span className="mt-1.5 line-clamp-3 max-w-[40rem] text-ui leading-normal text-pretty text-ink/80">
          {about}
        </span>
      ) : null}
    </>
  );
}
