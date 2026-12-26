import "server-only";
import {
  type BrowseWork,
  fetchWork,
  type Profile,
  type WorkDetail,
} from "@/lib/api/query";
import { readCover } from "./cover-tones";
import { BRAND_TONE, type Tone } from "./dress";
import { premiseOf } from "./page-view";
import type { ShownWork } from "./profile-shown";
import { shortName, spokenLines } from "./work-view";

const SHOWN = 4;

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

export async function dressed(
  work: BrowseWork,
  cookie: string,
): Promise<ShownWork> {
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
