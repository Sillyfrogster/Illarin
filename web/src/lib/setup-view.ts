import "server-only";
import {
  type BrowseWork,
  fetchWork,
  fetchWorkConnectedApps,
} from "@/lib/api/query";
import { readCover } from "./cover-tones";
import { readPostWorks } from "./post-works";
import { type KeptSetup, readSetups, samePage } from "./setup-store";
import type {
  Getting,
  SetupCardView,
  SetupHead,
  SetupPage,
  SetupsWith,
  SetupWork,
  ShownSetup,
} from "./setups";

const ON_WINGS = 4;

const headOf = (
  setup: KeptSetup,
  page: SetupPage,
  who?: string,
): SetupHead => ({
  id: setup.id,
  isOwner: setup.maker === who,
  maker: setup.maker,
  name: page.name,
  place: setup.place,
  waiting: Boolean(setup.live && !samePage(setup.live, setup.now)),
});

// someone who hides adult works still sees that the setup has one
async function listed(ids: string[], cookie: string) {
  const found = await readPostWorks(ids, { cookie });
  if (found.preference !== "hidden") return found;
  return {
    preference: found.preference,
    works: (await readPostWorks(ids, { cookie, nsfw: "blurred" })).works,
  };
}

async function withFocus(work: BrowseWork): Promise<SetupWork> {
  if (!work.cover) return work;
  return { ...work, focus: (await readCover(work.cover.url)).focus };
}

async function getting(id: string, cookie: string) {
  const [work, apps] = await Promise.all([
    fetchWork(id, cookie).catch(() => null),
    cookie ? fetchWorkConnectedApps(id, cookie).catch(() => []) : [],
  ]);
  if (!work) return undefined;
  const get: Getting = {
    allowedApps: work.allowedApps,
    appFormats: work.appFormats,
    apps,
    downloads: work.downloads,
    hasPrivatePrompts: work.hasPrivatePrompts,
    id: work.id,
    latestVersion: work.latestVersion,
    name: work.name,
    readerApp: work.readerApp,
    type: work.type,
  };
  return get;
}

export async function showSetup(
  id: string,
  cookie: string,
  who?: string,
): Promise<ShownSetup | null> {
  const setup = (await readSetups()).setups.find((one) => one.id === id);
  if (!setup || setup.deleted) return null;
  const isOwner = setup.maker === who;
  const page = isOwner ? setup.now : setup.live;
  if (!page) return null;
  const ids = [...new Set(page.items.map((one) => one.work))];
  const [{ preference, works }, gets] = await Promise.all([
    listed(ids, cookie),
    Promise.all(ids.map((one) => getting(one, cookie))),
  ]);
  const shown = await Promise.all(works.map(withFocus));
  return {
    ...headOf(setup, page, who),
    items: page.items.map((item) => {
      const work = shown.find((one) => one.id === item.work);
      if (work)
        return {
          ...item,
          shown: work,
          get: gets.find((one) => one?.id === item.work),
        };
      return isOwner ? item : { id: item.id, work: "", words: "" };
    }),
    note: page.note,
    preference,
  };
}

async function cards(
  setups: KeptSetup[],
  cookie: string,
  who?: string,
  beside?: string,
  adding?: string,
): Promise<SetupCardView[]> {
  return Promise.all(
    setups.map(async (setup) => {
      const own = setup.maker === who && !beside;
      const page = (own ? setup.now : setup.live) ?? setup.now;
      const { works } = await listed(
        page.items.map((one) => one.work),
        cookie,
      );
      const inOrder = page.items.flatMap(
        ({ work }) => works.find((one) => one.id === work) ?? [],
      );
      return {
        ...headOf(setup, page, who),
        count: page.items.length,
        has: page.items.some((one) => one.work === adding),
        hidden: beside ? setup.hiddenOn.includes(beside) : undefined,
        note: page.note,
        words: page.items.find((one) => one.work === beside)?.words,
        works: await Promise.all(
          [
            ...inOrder.filter((one) => one.cover),
            ...inOrder.filter((one) => !one.cover),
          ]
            .slice(0, ON_WINGS)
            .map(withFocus),
        ),
      };
    }),
  );
}

export async function setupsBy(
  maker: string,
  cookie: string,
  who?: string,
  adding?: string,
) {
  const all = (await readSetups()).setups.filter(
    (one) =>
      !one.deleted &&
      one.maker === maker &&
      (one.maker === who || one.place === "listed"),
  );
  return cards(all.reverse(), cookie, who, undefined, adding);
}

export const listedSetups = async () =>
  (await readSetups()).setups.flatMap(({ deleted, id, live, place }) =>
    live && !deleted && place === "listed" ? [{ id, name: live.name }] : [],
  );

export async function setupsWith(
  work: string,
  cookie: string,
  { creator, who }: { creator: string; who?: string },
): Promise<SetupsWith> {
  const kept = await readSetups();
  const off = kept.off.includes(work);
  if (off && creator !== who) return { off, setups: [] };
  const all = kept.setups.filter(
    (one) =>
      !one.deleted &&
      one.place === "listed" &&
      one.live?.items.some((item) => item.work === work) &&
      (creator === who || !one.hiddenOn.includes(work)),
  );
  return { off, setups: await cards(all.reverse(), cookie, who, work) };
}

export const ownsWork = async (id: string, cookie: string) =>
  Boolean((await fetchWork(id, cookie).catch(() => null))?.isOwner);
