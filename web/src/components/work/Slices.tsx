"use client";

import { EyeOff } from "lucide-react";
import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { BareCover } from "@/components/browse/BareCover";
import { cn } from "@/lib/cn";
import type { ShownWork } from "@/lib/profile-shown";
import { holdScroll, workCoverTransition } from "@/lib/view-transitions";
import { workDisplayName } from "@/lib/work-name";
import { workHref } from "@/lib/work-url";

const REST = 90;

export function Slices({
  adultShown,
  words,
  works,
}: {
  adultShown: boolean;
  words: (work: ShownWork) => ReactNode;
  works: ShownWork[];
}) {
  const [wanted, setWanted] = useState<string>();
  const [leaving, setLeaving] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const open = works.find((one) => one.id === wanted) ?? works[0];
  return (
    <div className="show" style={{ "--n": works.length } as CSSProperties}>
      <ul className="slices m-0 list-none p-0">
        {works.map((work) => {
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
              style={{ "--face": (work.focus?.x ?? 50) / 100 } as CSSProperties}
            >
              <Link
                className="absolute inset-0 rounded-(--corner) outline-none"
                href={workHref(work.id, work.name)}
                onClick={(event) => {
                  if (!on) {
                    event.preventDefault();
                    setWanted(work.id);
                  }
                }}
                onNavigate={() => {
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
                    <Cover open={on} work={work} />
                  </span>
                </ViewTransition>
                {!adultShown && work.isNsfw && on ? (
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
        {works.map((work) => (
          <div
            className={cn("show-caption", work === open && "swap")}
            data-open={work === open}
            key={work.id}
          >
            {words(work)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Cover({ open, work }: { open: boolean; work: ShownWork }) {
  const [failed, setFailed] = useState(false);
  if (!work.cover || failed)
    return <BareCover type={work.type} words={open ? work.about : undefined} />;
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
