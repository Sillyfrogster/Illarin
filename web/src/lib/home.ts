import "server-only";
import { join } from "node:path";
import image from "sharp";
import { type BrowseWork, fetchWork } from "@/lib/api/query";
import { appPictures } from "./app-pictures";
import { readCover } from "./cover-tones";
import type { HomeLook, HomeWorks } from "./home-works";
import {
  ADULT,
  fromManyCreators,
  popular,
  sharp,
  shown,
} from "./popular-works";
import { workDisplayName } from "./work-name";
import { workHref } from "./work-url";
import { fill, shortName, spokenLines } from "./work-view";

const WALL = 36;
const EXAMPLES = 4;
const LOOKS = 4;
const PER_CREATOR = 2;
const TRIED = 6;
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

const detail = new Map<string, Promise<number>>();

// measured once for each picture, since that takes far longer than the rest of the page
function detailIn(file: string): Promise<number> {
  const known = detail.get(file);
  if (known) return known;
  const measuring = image(join(process.cwd(), "public", file))
    .stats()
    .then(({ entropy }) => entropy);
  detail.set(file, measuring);
  measuring.catch(() => detail.delete(file));
  return measuring;
}

// a plain recolor has little detail, so the busiest pictures change the app the most
async function pictured(work: BrowseWork) {
  const pictures = await appPictures(work.id);
  const of = (device: string) =>
    pictures.find((one) => one.screen === "chat" && one.device === device);
  const [desktop, phone] = [of("desktop"), of("phone")];
  if (!desktop || !phone) return [];
  const [{ tones }, busy] = await Promise.all([
    readCover(desktop.thumb),
    detailIn(desktop.thumb),
  ]);
  return [
    {
      busy,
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

export async function homeWorks(): Promise<HomeWorks> {
  const [characters, lorebooks, presets, themes, extensions] =
    await Promise.all(
      (["character", "lorebook", "preset", "theme", "extension"] as const).map(
        popular,
      ),
    );
  const few = (works: BrowseWork[]) =>
    fromManyCreators(
      works.filter(
        ({ cover }) => cover?.own && cover.own.width <= cover.own.height,
      ),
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
