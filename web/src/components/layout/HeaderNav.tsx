"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { buildBrowseHref } from "@/lib/browse-url";
import { cn, focusRing } from "@/lib/cn";
import { TYPE_PLURALS, WORK_TYPES } from "@/lib/work-types";

export function HeaderNav() {
  return (
    <nav aria-label="Browse" className="flex items-center gap-1 max-xl:hidden">
      <Suspense fallback={<Places here={null} />}>
        <Current />
      </Suspense>
    </nav>
  );
}

function Current() {
  const pathname = usePathname();
  const type = useSearchParams().get("type");
  return <Places here={pathname === "/browse" ? (type ?? "all") : null} />;
}

function Places({ here }: { here: string | null }) {
  const places = [
    { href: "/browse", label: "Browse", value: "all" },
    ...WORK_TYPES.filter((type) => type !== "pack").map((type) => ({
      href: buildBrowseHref({ type }),
      label: TYPE_PLURALS[type],
      value: type as string,
    })),
  ];
  return places.map((place) => (
    <Link
      aria-current={here === place.value ? "page" : undefined}
      className={cn(
        "rounded-control px-3 py-1.5 text-ui font-medium text-mute transition-colors duration-100 hover:text-ink aria-[current=page]:text-ink",
        focusRing,
      )}
      href={place.href}
      key={place.value}
    >
      {place.label}
    </Link>
  ));
}
