import "server-only";
import {
  fetchProfile,
  fetchPublishedPost,
  fetchWork,
  fetchWorks,
  type WorkDetail,
} from "./api/query";
import { appsNamed } from "./apps";
import { bylineName, bylineProfilePath } from "./byline";
import { coverTones } from "./cover-tones";
import { type CardWords, discordCard } from "./discord-card";
import { stamp } from "./link-address";
import { drawLink, type LinkPicture, shortened } from "./link-picture";
import { hexOf } from "./oklab";
import { readKept } from "./page-theme";
import { plain, premiseOf } from "./page-view";
import { ADULT, fromManyCreators, popular, sharp } from "./popular-works";
import { profilePath, readProfileAddress } from "./profile-address";
import { chosen } from "./profile-view";
import { showSetup } from "./setup-view";
import { isAdult, setupHref, setupName } from "./setups";
import { siteAddress } from "./site-address";
import { shotPart } from "./theme-view";
import { TYPE_LABELS } from "./work-types";
import { isWorkId, workHref } from "./work-url";
import { shortName, spokenLines } from "./work-view";

// read without the visitor's cookie, so a link never holds more than a stranger may see
type SharedLink = {
  card: Omit<CardWords, "color" | "picture">;
  page: string;
  picture: LinkPicture;
};

const ABOUT = 240;
const WORTH_SAYING = 100;
const COUNT = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
  notation: "compact",
});
const LIST = new Intl.ListFormat("en-US");
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

const many = (count: number, one: string) =>
  `${COUNT.format(count)} ${one}${count === 1 ? "" : "s"}`;

const downloads = (count: number) =>
  count < WORTH_SAYING ? [] : [many(count, "download")];

const flat = (text: string) => plain(text).replace(/\s+/g, " ").trim();

const more = (name: string, handle: string) => ({
  label: `More by ${name}`,
  url: siteAddress(profilePath(handle)),
});

async function makerOf(handle: string) {
  const profile = await fetchProfile(handle).catch(() => null);
  return {
    name: profile?.displayName || handle,
    portrait: profile?.avatar?.url,
    works: profile?.works ?? 0,
  };
}

const lineOf = (work: WorkDetail) =>
  spokenLines(work).find(
    (line) => line.length > 17 && line.length < 120 && !ADULT.test(line),
  );

function viewsOf(work: WorkDetail): string[] {
  const { hidden } = readKept(work.look);
  const photos = work.photos ?? [];
  const mode = photos.some((one) => one.mode === "dark") ? "dark" : "light";
  return photos
    .filter((one) => one.device === "desktop" && one.mode === mode)
    .filter((one) => !hidden.includes(shotPart(one)))
    .map((one) => siteAddress(one.fullUrl));
}

export async function workLink(id: string): Promise<SharedLink | null> {
  const work = isWorkId(id) ? await fetchWork(id) : null;
  if (!work || work.lifecycle !== "published" || work.takedown) return null;
  const maker = await makerOf(work.creator);
  const name = shortName(work.name);
  const about = flat(work.isNsfw ? work.blurb : premiseOf(work, name));
  const cover = work.media.find((one) => one.isCover);
  const apps = appsNamed(work.appFormats.map((app) => app.id));
  return {
    page: workHref(work.id, work.name),
    picture: {
      about,
      adult: work.isNsfw ?? false,
      art: cover ? [cover.detailUrl] : [],
      facts: [TYPE_LABELS[work.type], ...(work.isNsfw ? ["18+"] : [])],
      maker,
      name,
    },
    card: {
      about: shortened(about, ABOUT),
      buttons: [
        { label: `Open ${work.type}`, url: "" },
        ...(maker.works > 1 ? [more(maker.name, work.creator)] : []),
      ],
      facts: [
        ...(apps.length ? [`Works in ${LIST.format(apps)}`] : []),
        ...downloads(work.downloadCount),
      ],
      line:
        work.type === "character" && !work.isNsfw ? lineOf(work) : undefined,
      views: work.isNsfw ? [] : viewsOf(work),
    },
  };
}

export async function profileLink(at: string): Promise<SharedLink | null> {
  const handle = readProfileAddress(decodeURIComponent(at));
  const profile = handle ? await fetchProfile(handle) : null;
  if (!profile || profile.restricted) return null;
  const { items } = await fetchWorks({ creator: profile.handle, limit: 24 });
  const best = chosen(profile, items).filter((one) => !one.isNsfw);
  const about = flat(profile.biography);
  return {
    page: profilePath(profile.handle),
    picture: {
      about,
      art: best.flatMap((one) => one.cover?.own?.url || []),
      facts: [`@${profile.handle}`, many(profile.works, "work")],
      name: profile.displayName || profile.handle,
      portrait: profile.avatar?.url,
    },
    card: {
      about: shortened(about, ABOUT),
      buttons: [{ label: "Open profile", url: "" }],
      links: best.map((one) => ({
        label: shortName(one.name),
        url: siteAddress(workHref(one.id, one.name)),
      })),
    },
  };
}

export async function setupLink(id: string): Promise<SharedLink | null> {
  const setup = await showSetup(id);
  if (!setup) return null;
  const maker = await makerOf(setup.maker);
  const works = setup.items.flatMap((one) => one.shown ?? []);
  const about = flat(setup.note);
  return {
    page: setupHref(setup.id, setup.name),
    picture: {
      about,
      art: works.flatMap((one) =>
        one.isNsfw ? [] : one.cover?.own?.url || [],
      ),
      facts: ["Setup", ...(isAdult(setup) ? ["18+"] : [])],
      maker,
      name: setupName(setup.name),
    },
    card: {
      about: shortened(about, ABOUT),
      buttons: [
        { label: "Open setup", url: "" },
        ...(maker.works ? [more(maker.name, setup.maker)] : []),
      ],
      links: works.slice(0, 8).map((one) => ({
        label: shortName(one.name),
        url: siteAddress(workHref(one.id, one.name)),
      })),
    },
  };
}

export async function postLink(slug: string): Promise<SharedLink | null> {
  const post = await fetchPublishedPost(decodeURIComponent(slug));
  if (!post) return null;
  const header =
    post.linkCardImage ??
    post.media.find((image) => image.id === post.header?.mediaId);
  const writer = bylineProfilePath(post.byline);
  return {
    page: `/blog/${encodeURI(post.slug)}`,
    picture: {
      about: post.summary,
      art: header ? [header.url] : [],
      facts: ["Blog"],
      maker: {
        name: bylineName(post.byline),
        portrait: writer ? post.byline.avatar?.url : undefined,
      },
      name: post.title,
    },
    card: {
      about: shortened(flat(post.summary), ABOUT),
      buttons: [{ label: "Read post", url: "" }],
      facts: [DAY.format(new Date(post.publishedAt))],
    },
  };
}

export async function siteLink(): Promise<SharedLink> {
  const best = (await popular("character")).filter(sharp);
  return {
    page: "",
    picture: {
      about: "Free to download, for SillyTavern and Lumiverse.",
      art: fromManyCreators(best, 1).flatMap(
        (one) => one.cover?.own?.url || [],
      ),
      name: "Characters for AI roleplay",
    },
    card: {
      about:
        "Lorebooks, presets, themes and extensions too. All free to download, for SillyTavern and Lumiverse.",
      buttons: [
        { label: "Browse", url: siteAddress("/browse") },
        { label: "Upload", url: siteAddress("/upload") },
      ],
    },
  };
}

const missing = () => new Response("Not found", { status: 404 });

export async function answerPicture(
  request: Request,
  link: SharedLink | null,
): Promise<Response> {
  if (!link) return missing();
  const near = new URL(request.url).searchParams.has("near");
  const file = await drawLink(link.picture, near);
  return new Response(new Uint8Array(file), {
    headers: {
      "cache-control": "public, max-age=300",
      "content-type": "image/jpeg",
    },
  });
}

export async function answerDiscord(
  link: SharedLink | null,
): Promise<Response> {
  if (!link) return missing();
  const { card, page, picture } = link;
  const lit = picture.art[0] ?? picture.portrait ?? picture.maker?.portrait;
  const [{ chroma, hue }] = await coverTones(lit);
  const short = page.split("/").slice(0, 3).join("/");
  const by = picture.maker ? `, by ${picture.maker.name}` : "";
  return Response.json(
    discordCard({
      ...card,
      buttons: card.buttons.map((one) => ({
        ...one,
        url: one.url || siteAddress(page),
      })),
      color: hexOf([0.68, Math.min(chroma, 0.16), (hue * Math.PI) / 180]),
      picture: {
        alt: `${picture.name}${by}`,
        url: `${siteAddress(`${short}/card.jpg`)}?near&v=${stamp(picture)}`,
      },
    }),
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
