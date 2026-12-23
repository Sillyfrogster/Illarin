"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { BrowseSearch } from "@/components/browse/BrowseSearch";
import { buildBrowseHref, readBrowseFilters } from "@/lib/browse-url";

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
    <div className="px-(--gutter) pt-3 pb-1 md:hidden">
      <Suspense fallback={<div className="h-control" />}>
        <Field id="phone-search" />
      </Suspense>
    </div>
  );
}

function Field({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const type = readBrowseFilters(Object.fromEntries(params)).type;
  return (
    <BrowseSearch
      id={id}
      label="Search Illarin"
      onSearch={(q) =>
        router.push(buildBrowseHref({ q, type: q ? undefined : type }))
      }
      placeholder="Search works, creators and tags"
      suggest
      value={params.get("q") ?? ""}
    />
  );
}
