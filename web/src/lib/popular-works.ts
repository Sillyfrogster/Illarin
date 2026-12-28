import { type BrowseType, type BrowseWork, fetchWorks } from "@/lib/api/query";
import type { HomeWork } from "./home-works";
import { workDisplayName } from "./work-name";
import { TYPE_LABELS } from "./work-types";
import { workHref } from "./work-url";

const SHARPEST = 480;
const BROADEST = 1.2;
export const ADULT =
  /\b(nsfw|adult|smut|erotic\w*|sex\w*|lewd|porn\w*|hentai|fetish|kink\w*)\b/i;

// Home is the same for everyone, so it never follows the reader's own adult setting
function fitForHome(work: BrowseWork) {
  const said = [work.name, work.blurb, ...work.tags.map((tag) => tag.value)];
  return !work.isNsfw && !ADULT.test(said.join(" "));
}

export const popular = (type: BrowseType) =>
  fetchWorks({ limit: 24, nsfw: "hidden", sort: "downloads", type }, "")
    .then((page) => page.items.filter(fitForHome))
    .catch((): BrowseWork[] => []);

// a display cover is paid for and never changes what is picked
export function sharp({ cover }: BrowseWork) {
  const own = cover?.own;
  return own && own.width >= SHARPEST && own.width / own.height < BROADEST;
}

export function shown(work: BrowseWork): HomeWork {
  return {
    cover: work.cover?.url ?? "",
    creator: work.creator,
    href: workHref(work.id, work.name),
    id: work.id,
    kind: TYPE_LABELS[work.type],
    name: workDisplayName(work.name),
  };
}

export function fromManyCreators(works: BrowseWork[], each: number) {
  const seen = new Map<string, number>();
  return works.filter((work) => {
    const already = seen.get(work.creator) ?? 0;
    seen.set(work.creator, already + 1);
    return already < each;
  });
}

// the creator's own covers, or popular characters until they have a sharp one of their own
export async function uploadCovers(handle?: string): Promise<HomeWork[]> {
  const own = handle
    ? await fetchWorks({ creator: handle, limit: 12, nsfw: "hidden" }, "")
        .then((page) =>
          page.items.filter((one) => fitForHome(one) && sharp(one)),
        )
        .catch((): BrowseWork[] => [])
    : [];
  if (own.length) return own.map(shown);
  const characters = (await popular("character")).filter(sharp);
  return fromManyCreators(characters, 1).slice(0, 8).map(shown);
}
