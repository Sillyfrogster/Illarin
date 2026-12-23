import type { Metadata } from "next";
import { cookies } from "next/headers";
import { BrowseSurface } from "@/components/browse/BrowseSurface";
import { PhoneSearch } from "@/components/layout/HeaderSearch";
import { fetchSuggestions, fetchWorks } from "@/lib/api/query";
import { picturedWorks } from "@/lib/app-pictures";
import { readBrowseFilters } from "@/lib/browse-url";
import { pageMetadata } from "@/lib/site-metadata";
import { TYPE_PLURALS } from "@/lib/work-types";

export async function generateMetadata({
  searchParams,
}: PageProps<"/browse">): Promise<Metadata> {
  const { q, tag, type } = readBrowseFilters(await searchParams);
  const subject = type
    ? TYPE_PLURALS[type].toLowerCase()
    : "characters, lorebooks, presets, themes, extensions and packs";
  const wanted = [q, ...(tag ?? [])].filter(Boolean).join(", ");
  if (wanted)
    return pageMetadata(
      `${wanted} · Browse`,
      `Illarin ${subject} matching ${wanted}.`,
    );
  return pageMetadata(
    type ? TYPE_PLURALS[type] : "Browse",
    `Every one of Illarin's ${subject}.`,
  );
}

export default async function BrowsePage({
  searchParams,
}: PageProps<"/browse">) {
  const asked = readBrowseFilters(await searchParams);
  const filters =
    asked.type || asked.q || asked.tag
      ? asked
      : { ...asked, type: "character" as const };
  const { q } = filters;
  const cookie = (await cookies()).toString();
  const [initialPage, found, screens] = await Promise.all([
    fetchWorks({ ...filters, limit: 24 }, cookie).catch(() => null),
    q ? fetchSuggestions(q, { cookie }).catch(() => null) : null,
    picturedWorks(),
  ]);

  return (
    <>
      <PhoneSearch />
      <BrowseSurface
        creators={found?.creators ?? []}
        filters={filters}
        initialPage={initialPage}
        screens={screens}
      />
    </>
  );
}
