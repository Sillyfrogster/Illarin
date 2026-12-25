"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useId, useState } from "react";
import { BareCover } from "@/components/browse/BareCover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type BrowseWork, fetchWorks } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { useLate } from "@/lib/use-late";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";

const SHOWN = 12;

export function FindWork({
  label,
  maker,
  onClose,
  onPick,
  taken,
}: {
  label: string;
  maker?: string;
  onClose?: () => void;
  onPick: (work: BrowseWork) => void;
  taken: string[];
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const q = useLate(typed);
  const { data, isError } = useQuery({
    enabled: Boolean(q || maker),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      fetchWorks(
        q
          ? { app: "any", limit: SHOWN * 2, q, sort: "match" }
          : { app: "any", creator: maker, limit: SHOWN * 2 },
        undefined,
        signal,
      ),
    queryKey: ["setup", "find", q, q ? "" : maker],
  });
  const works = (q || maker ? (data?.items ?? []) : [])
    .filter((one) => !one.ownerState && !taken.includes(one.id))
    .slice(0, SHOWN);
  return (
    <div>
      <label className="text-section font-semibold text-ink" htmlFor={id}>
        {label}
      </label>
      <div className="mt-3 flex max-w-xl items-center gap-2">
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-mute"
          />
          <Input
            autoComplete="off"
            className="pl-10"
            id={id}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="A name, creator or tag"
            type="search"
            value={typed}
          />
        </div>
        {onClose ? (
          <Button onClick={onClose} variant="ghost">
            Cancel
          </Button>
        ) : null}
      </div>
      {works.length ? (
        <ul
          aria-label={q ? "Found" : "Your works"}
          className="m-0 mt-6 grid list-none grid-cols-3 gap-x-3 gap-y-5 p-0 sm:grid-cols-4 lg:grid-cols-6"
        >
          {works.map((work) => (
            <li key={work.id}>
              <button
                className={cn(
                  "group/find block w-full cursor-pointer rounded-control text-left",
                  focusRing,
                )}
                onClick={() => {
                  onPick(work);
                  setTyped("");
                }}
                type="button"
              >
                <span className="relative block aspect-3/4 overflow-hidden rounded-control bg-inset">
                  {work.cover ? (
                    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                    <img
                      alt=""
                      className="size-full object-cover object-top transition-[filter] duration-150 group-hover/find:brightness-110"
                      loading="lazy"
                      src={work.cover.url}
                    />
                  ) : (
                    <BareCover type={work.type} />
                  )}
                </span>
                <span className="mt-2 line-clamp-1 text-ui font-semibold text-ink group-hover/find:text-accent">
                  {workDisplayName(work.name)}
                </span>
                <span className="block truncate text-meta text-mute">
                  {TYPE_LABELS[work.type]} by {work.creator}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : isError ? (
        <p className="mt-6 text-ui text-mute">
          The works didn’t load. Try again.
        </p>
      ) : q && data ? (
        <p className="mt-6 text-ui text-mute">
          {data.items.some((one) => taken.includes(one.id))
            ? "It’s already in this setup."
            : "Nothing matches."}
        </p>
      ) : null}
    </div>
  );
}
