import "server-only";
import {
  type BrowseWork,
  fetchWork,
  type Profile,
  type WorkDetail,
} from "@/lib/api/query";
import { readCover } from "./cover-tones";
import { BRAND_TONE, type Tone } from "./dress";
import type { PageTheme } from "./page-theme";
import { premiseOf } from "./page-view";
import type { ShownWork } from "./profile-shown";
import { type Picture, shortName, spokenLines } from "./work-view";

const SHOWN = 4;
const LOOK_COVERS = 12;
const WORK_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const plainName = (work: BrowseWork) => shortName(work.name).toLowerCase();

// the creator's own choice, or their most downloaded works without two of the same thing
export function chosen(profile: Profile, works: BrowseWork[]): BrowseWork[] {
  if (profile.featured.length) return profile.featured;
  const rank = (one: BrowseWork) => (one.cover ? 2 : 0) + (one.isNsfw ? 0 : 4);
  const best = works
    .filter((one) => !one.ownerState)
    .sort(
      (a, b) => rank(b) - rank(a) || (b.downloadCount ?? 0) - a.downloadCount,
    );
  const kept: BrowseWork[] = [];
  const same: BrowseWork[] = [];
  for (const work of best) {
    const name = plainName(work);
    const twin = kept.some((one) => {
      const other = plainName(one);
      return other.startsWith(name) || name.startsWith(other);
    });
    (twin ? same : kept).push(work);
  }
  return [...kept, ...same].slice(0, SHOWN);
}

async function dressed(work: BrowseWork, cookie: string): Promise<ShownWork> {
  const [cover, detail] = await Promise.all([
    work.cover ? readCover(work.cover.url) : null,
    fetchWork(work.id, cookie).catch((): WorkDetail | null => null),
  ]);
  const name = shortName(work.name);
  return {
    ...work,
    about: detail && !work.isNsfw ? premiseOf(detail, name) : work.blurb,
    focus: cover?.focus,
    line: detail && !work.isNsfw ? spokenLines(detail)[0] : undefined,
    tone: cover?.tones[0] ?? BRAND_TONE,
  };
}

export async function showcaseOf(
  profile: Profile,
  works: BrowseWork[],
  cookie: string,
): Promise<ShownWork[]> {
  if (profile.restricted) return [];
  return Promise.all(
    chosen(profile, works).map((work) => dressed(work, cookie)),
  );
}

// a look can use covers of works that are not shown first
export async function lookCovers(
  look: PageTheme,
  handle: string,
  shown: ShownWork[],
  cookie: string,
): Promise<Picture[]> {
  const used = [
    look.style.backdrop,
    ...Object.values(look.bands),
    ...look.added.map((one) => ("picture" in one ? one.picture : undefined)),
  ].filter((id) => id && WORK_ID.test(id)) as string[];
  const gone = [...new Set(used)]
    .filter((id) => !shown.some((one) => one.id === id))
    .slice(0, LOOK_COVERS);
  const found = await Promise.all(
    gone.map(async (id): Promise<Picture[]> => {
      const work = await fetchWork(id, cookie).catch(() => null);
      const cover = work?.media.find((one) => one.isCover);
      return work?.creator === handle &&
        work.lifecycle === "published" &&
        work.visibility === "listed" &&
        work.isNsfw === false &&
        !work.takedown &&
        cover
        ? [
            {
              expression: false,
              height: cover.height,
              id,
              thumb: cover.thumbUrl,
              url: cover.detailUrl,
              width: cover.width,
            },
          ]
        : [];
    }),
  );
  return found.flat();
}

export async function profileTones(
  profile: Profile,
  shown: ShownWork[],
): Promise<Tone[]> {
  const own = await Promise.all(
    [profile.banner, profile.avatar].flatMap((one) =>
      one ? [readCover(one.url).then((read) => read.tones.slice(0, 3))] : [],
    ),
  );
  const tones = [...own.flat(), ...shown.map((one) => one.tone)];
  return [
    ...new Map(tones.map((one) => [Math.round(one.hue / 24), one])).values(),
  ].slice(0, 5);
}
