"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { BrowseFilters, BrowsePage, BrowseType } from "@/lib/api/query";
import { buildBrowseHref } from "@/lib/browse-url";
import { cn, focusRing } from "@/lib/cn";
import { TYPE_PLURALS, WORK_TYPES } from "@/lib/work-types";
import { TypeMark } from "./TypeMark";

// a tag belongs to the kind it was picked in, but a search looks through all of them
export function Kinds({
  filters,
  navigate,
  overview,
}: {
  filters: BrowseFilters;
  navigate: (next: BrowseFilters) => void;
  overview: BrowsePage | undefined;
}) {
  const [chosen, setChosen] = useState(filters.type);
  const still = useReducedMotion();
  useEffect(() => setChosen(filters.type), [filters.type]);

  const only = (type: BrowseType): BrowseFilters =>
    filters.q ? { q: filters.q, type } : { type };

  return (
    <nav aria-label="Kinds of work" className="kinds min-w-0">
      <ul className="m-0 grid list-none grid-cols-[repeat(6,auto)] p-0 max-[21rem]:grid-cols-3 bigtext:grid-cols-2 sm:flex sm:gap-1">
        {WORK_TYPES.map((type) => {
          const here = chosen === type;
          const none =
            overview?.types.find((one) => one.value === type)?.count === 0;
          return (
            <li className="min-w-0" key={type}>
              <Link
                aria-current={here ? "page" : undefined}
                className={cn(
                  "group/kind relative isolate flex min-h-control flex-col items-center justify-center gap-1 rounded-control py-2 text-[0.6875rem] font-medium whitespace-nowrap transition-colors duration-160 sm:flex-row sm:gap-2 sm:px-3.5 sm:py-0 sm:text-ui",
                  focusRing,
                  here ? "text-ink" : "text-mute hover:text-ink",
                )}
                href={buildBrowseHref(only(type))}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  setChosen(type);
                  navigate(only(type));
                }}
              >
                {here ? (
                  <motion.span
                    aria-hidden="true"
                    className="absolute inset-0 -z-1 rounded-control bg-fill"
                    layoutId="kind-here"
                    transition={
                      still
                        ? { duration: 0 }
                        : { type: "spring", duration: 0.42, bounce: 0.18 }
                    }
                  />
                ) : null}
                <TypeMark
                  className={cn(
                    "size-5 transition-colors duration-160 sm:size-4.5",
                    here ? "text-accent" : none && "opacity-50",
                  )}
                  type={type}
                />
                {TYPE_PLURALS[type]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
