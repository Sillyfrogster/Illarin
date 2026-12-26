"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { cn, focusRing } from "@/lib/cn";

type SubtleTab<T extends string> = {
  value: T;
  label: ReactNode;
  href: string;
};

/** SubtleTabs moves between sections of a page: the section shown is violet on the violet wash, the rest grey until hovered. */
export function SubtleTabs<T extends string>({
  tabs,
  chosen,
  onChoose,
}: {
  tabs: readonly SubtleTab<T>[];
  chosen: T;
  onChoose: (value: T) => void;
}) {
  return (
    <div className="flex w-max gap-1 p-1 select-none">
      {tabs.map((tab) => {
        const here = tab.value === chosen;
        return (
          <Link
            aria-current={here ? "page" : undefined}
            className={cn(
              "flex h-control shrink-0 cursor-pointer items-center gap-2 rounded-control px-3 text-ui font-medium whitespace-nowrap transition-colors duration-80",
              focusRing,
              here
                ? "bg-accent-wash text-accent hover:text-accent"
                : "text-mute hover:bg-fill hover:text-ink",
            )}
            href={tab.href}
            key={tab.value}
            onClick={(event: MouseEvent) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              onChoose(tab.value);
            }}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
