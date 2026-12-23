import "server-only";
import { join } from "node:path";
import image from "sharp";
import {
  type BrowseType,
  type BrowseWork,
  fetchWork,
  fetchWorks,
} from "@/lib/api/query";
import { appPictures } from "./app-pictures";
import { readCover } from "./cover-tones";
import type { HomeLook, HomeWork, HomeWorks } from "./home-works";
import { workDisplayName } from "./work-name";
import { TYPE_LABELS } from "./work-types";
import { workHref } from "./work-url";
import { fill, shortName, spokenLines } from "./work-view";

const WALL = 36;
const EXAMPLES = 4;
const LOOKS = 4;
const SHARPEST = 480;
const BROADEST = 1.2;
const PER_CREATOR = 2;
const TRIED = 6;
const ADULT =
  /\b(nsfw|adult|smut|erotic\w*|sex\w*|lewd|porn\w*|hentai|fetish|kink\w*)\b/i;

// Home is the same for everyone, so it never follows the reader's own adult setting
function fitForHome(work: BrowseWork) {
  const said = [work.name, work.blurb, ...work.tags.map((tag) => tag.value)];
  return !work.isNsfw && !ADULT.test(said.join(" "));
}

const popular = (type: BrowseType) =>
  fetchWorks({ limit: 24, nsfw: "hidden", sort: "downloads", type }, "")
    .then((page) => page.items.filter(fitForHome))
    .catch((): BrowseWork[] => []);

function sharp({ cover }: BrowseWork) {
  return (
    cover && cover.width >= SHARPEST && cover.width / cover.height < BROADEST
  );
}

function shown(work: BrowseWork): HomeWork {
  return {
    cover: work.cover?.url ?? "",
    creator: work.creator,
    href: workHref(work.id, work.name),
    id: work.id,
    kind: TYPE_LABELS[work.type],
    name: workDisplayName(work.name),
  };
}

function fromManyCreators(works: BrowseWork[], each: number) {
  const seen = new Map<string, number>();
  return works.filter((work) => {
    const already = seen.get(work.creator) ?? 0;
    seen.set(work.creator, already + 1);
    return already < each;
  });
}

// two characters, then a theme, two more, then a preset, so no kind crowds together
function wallOf(
  characters: BrowseWork[],
  themes: BrowseWork[],
  presets: BrowseWork[],
) {
  const [a, b, c] = [characters, themes, presets].map((works) =>
    fromManyCreators(works.filter(sharp), PER_CREATOR),
  );
  const mixed: BrowseWork[] = [];
  while (a.length || b.length || c.length)
    mixed.push(
      ...a.splice(0, 2),
      ...b.splice(0, 1),
      ...a.splice(0, 2),
      ...c.splice(0, 1),
    );
  return mixed.slice(0, WALL).map(shown);
}

// a plain recolor has little detail, so the busiest pictures change the app the most
async function pictured(work: BrowseWork) {
  const pictures = await appPictures(work.id);
  const of = (device: string) =>
    pictures.find((one) => one.screen === "chat" && one.device === device);
  const [desktop, phone] = [of("desktop"), of("phone")];
  if (!desktop || !phone) return [];
  const [{ tones }, { entropy }] = await Promise.all([
    readCover(desktop.thumb),
    image(join(process.cwd(), "public", desktop.thumb)).stats(),
  ]);
  return [
    {
      busy: entropy,
      desktop: desktop.url,
      phone: phone.url,
      tone: tones[0],
      work,
    },
  ];
}

const apart = (one: number, other: number) => {
  const gap = Math.abs(one - other) % 360;
  return Math.min(gap, 360 - gap);
};

// the busiest theme comes first, then whichever is furthest in color from those picked
async function looksOf(themes: BrowseWork[]): Promise<HomeLook[]> {
  const left = (await Promise.all(themes.map(pictured)))
    .flat()
    .sort((a, b) => b.busy - a.busy)
    .slice(0, LOOKS * 2);
  const picked = left.splice(0, 1);
  while (left.length && picked.length < LOOKS) {
    const far = left.map((one) =>
      Math.min(...picked.map((other) => apart(one.tone.hue, other.tone.hue))),
    );
    picked.push(...left.splice(far.indexOf(Math.max(...far)), 1));
  }
  return picked.map(({ desktop, phone, work }) => ({
    creator: work.creator,
    desktop,
    href: workHref(work.id, work.name),
    name: workDisplayName(work.name),
    phone,
  }));
}

// a character that says something short and clean enough to print beside its picture
async function madeOf(characters: BrowseWork[]): Promise<HomeWorks["made"]> {
  const fit = characters.filter(
    (work) => sharp(work) && work.blurb.length > 40,
  );
  for (const work of fit.slice(0, TRIED)) {
    const detail = await fetchWork(work.id).catch(() => null);
    const line = detail
      ? spokenLines(detail).find((one) => !ADULT.test(one) && one.length < 90)
      : undefined;
    if (line)
      return {
        about: fill(work.blurb, shortName(work.name)),
        line,
        work: shown(work),
      };
  }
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

export async function homeWorks(): Promise<HomeWorks> {
  const [characters, lorebooks, presets, themes, extensions] =
    await Promise.all(
      (["character", "lorebook", "preset", "theme", "extension"] as const).map(
        popular,
      ),
    );
  const few = (works: BrowseWork[]) =>
    fromManyCreators(
      works.filter((one) => one.cover && one.cover.width <= one.cover.height),
      PER_CREATOR,
    )
      .slice(0, EXAMPLES)
      .map(shown);
  return {
    examples: {
      character: few(characters.filter(sharp)),
      extension: few(extensions),
      lorebook: few(lorebooks),
      preset: few(presets),
    },
    looks: await looksOf(themes),
    made: await madeOf(characters),
    wall: wallOf(characters, themes, presets),
  };
}
