import type { MetadataRoute } from "next";
import {
  type BrowsePage,
  fetchWorks,
  type WorkListParams,
} from "@/lib/api/query";
import type { SetupName } from "@/lib/api/shapes";
import { profilePath } from "@/lib/profile-address";
import { listedSetups } from "@/lib/setup-view";
import { setupHref } from "@/lib/setups";
import { siteUrl } from "@/lib/site-metadata";
import { workHref } from "@/lib/work-url";
import { DOCS } from "@/lib/written-pages";

export const dynamic = "force-dynamic";

type ListSitemapWorks = (
  params: WorkListParams,
) => Promise<Pick<BrowsePage, "items" | "nextCursor">>;

export async function buildSitemap(
  listWorks: ListSitemapWorks,
  setups: SetupName[] = [],
): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = [
    { url: new URL("/", siteUrl).href },
    { url: new URL("/browse", siteUrl).href },
    { url: new URL("/docs", siteUrl).href },
    ...DOCS.map(({ slug }) => ({
      url: new URL(`/docs/${slug}`, siteUrl).href,
    })),
  ];
  const creators = new Set<string>();
  let cursor: BrowsePage["nextCursor"];

  do {
    const page = await listWorks({
      app: "any",
      limit: 24,
      nsfw: "shown",
      before: cursor?.before,
      beforeId: cursor?.beforeId,
    });
    for (const work of page.items) {
      creators.add(work.creator);
      entries.push({
        url: new URL(workHref(work.id, work.name), siteUrl).href,
      });
    }
    cursor = page.nextCursor;
  } while (cursor);

  for (const { id, name } of setups) {
    entries.push({ url: new URL(setupHref(id, name), siteUrl).href });
  }
  for (const creator of creators) {
    entries.push({ url: new URL(profilePath(creator), siteUrl).href });
  }
  return entries;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(fetchWorks, await listedSetups());
}
