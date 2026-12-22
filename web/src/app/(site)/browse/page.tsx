import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BrowseFront } from "@/components/browse/BrowseFront";
import { BrowseSurface } from "@/components/browse/BrowseSurface";
import { PhoneSearch } from "@/components/layout/HeaderSearch";
import { fetchWorks } from "@/lib/api/query";
import { readBrowseFilters } from "@/lib/browse-url";
import { pageMetadata } from "@/lib/site-metadata";
import { TYPE_PLURALS } from "@/lib/work-types";

export async function generateMetadata({
  searchParams,
}: PageProps<"/browse">): Promise<Metadata> {
  const filters = readBrowseFilters(await searchParams);
  const subject = filters.type
    ? TYPE_PLURALS[filters.type].toLowerCase()
    : "characters, lorebooks, presets, themes and extensions";

  if (filters.q) {
    return pageMetadata(
      `${filters.q} · Browse`,
      `Illarin ${subject} matching ${filters.q}.`,
    );
  }
  return pageMetadata("Browse", `Every one of Illarin's ${subject}.`);
}

export default async function BrowsePage({
  searchParams,
}: PageProps<"/browse">) {
  const filters = readBrowseFilters(await searchParams);
  const cookie = (await cookies()).toString();
  const narrowed =
    filters.type || filters.q || filters.sort || filters.facet?.length;
  if (!narrowed)
    return (
      <>
        <PhoneSearch />
        <BrowseFront cookie={cookie} />
      </>
    );
  const initialPage = await fetchWorks({ ...filters, limit: 24 }, cookie).catch(
    () => null,
  );

  return (
    <>
      <PhoneSearch />
      <BrowseSurface
        filters={filters}
        heading={
          filters.q
            ? `Results for ${filters.q}`
            : filters.type
              ? TYPE_PLURALS[filters.type]
              : "Everything"
        }
        initialPage={initialPage}
        showHeading
      />
    </>
  );
}
