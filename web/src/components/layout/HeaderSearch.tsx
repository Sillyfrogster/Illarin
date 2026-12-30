"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { BrowseSearch } from "@/components/browse/BrowseSearch";
import { Button } from "@/components/ui/button";
import { buildBrowseHref, readBrowseFilters } from "@/lib/browse-url";
import { goTo } from "@/lib/use-leave-warning";

export function HeaderSearch() {
  return (
    <div className="min-w-0 max-w-[30rem] flex-1 max-md:hidden">
      <Suspense fallback={null}>
        <Field id="site-search" />
      </Suspense>
    </div>
  );
}

export function PhoneSearch() {
  return (
    <div className="relative z-70 px-(--gutter) pt-3 pb-1 md:hidden">
      <Suspense fallback={<div className="h-control" />}>
        <Field id="phone-search" />
      </Suspense>
    </div>
  );
}

export function SearchBar({ onClose }: { onClose: () => void }) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the bar from anywhere in it.
    <div
      className="flex h-[var(--header-height)] animate-fade items-center gap-1 pr-2 pl-(--gutter) md:hidden"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) onClose();
      }}
    >
      <div className="min-w-0 flex-1">
        <Suspense fallback={null}>
          <Field autoFocus id="header-search" onDone={onClose} />
        </Suspense>
      </div>
      <Button className="px-3" onClick={onClose} variant="ghost">
        Cancel
      </Button>
    </div>
  );
}

function Field({
  autoFocus,
  id,
  onDone,
}: {
  autoFocus?: boolean;
  id: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const type = readBrowseFilters(Object.fromEntries(params)).type;
  return (
    <BrowseSearch
      autoFocus={autoFocus}
      id={id}
      label="Search Illarin"
      onSearch={(q) => {
        goTo(router, buildBrowseHref({ q, type: q ? undefined : type }));
        onDone?.();
      }}
      placeholder="Search works, creators and tags"
      suggest
      value={params.get("q") ?? ""}
    />
  );
}
