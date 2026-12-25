import "server-only";
import { readFile, rename, writeFile } from "node:fs/promises";
import { ownSession } from "./own-session";
import {
  LEAST_WORKS,
  MOST_WORKS,
  SETUP_NAME,
  type SetupChange,
  type SetupPage,
  type SetupPlace,
} from "./setups";

export type KeptSetup = {
  id: string;
  maker: string;
  place: SetupPlace;
  now: SetupPage;
  live?: SetupPage;
  deleted?: boolean;
  // works whose creator keeps this setup off their page
  hiddenOn: string[];
};

// the API has no setups, so they live in this file and nobody can make one without it
type Kept = { off: string[]; setups: KeptSetup[] };

const FILE = process.env.SETUPS_FILE;
export const keepsSetups = Boolean(FILE);
let turn: Promise<unknown> = Promise.resolve();

export async function readSetups(): Promise<Kept> {
  if (!FILE) return { off: [], setups: [] };
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch {
    return { off: [], setups: [] };
  }
}

function inTurn<T>(act: (kept: Kept) => T): Promise<T> {
  const next = turn.then(async () => {
    const kept = await readSetups();
    const answer = act(kept);
    if (FILE) {
      await writeFile(`${FILE}.new`, JSON.stringify(kept, null, 2));
      await rename(`${FILE}.new`, FILE);
    }
    return answer;
  });
  turn = next.catch(() => {});
  return next;
}

export async function whoAsks(): Promise<string | undefined> {
  const account = (await ownSession())?.user;
  return account?.emailVerified ? account.handle : undefined;
}

export const samePage = (one?: SetupPage, other?: SetupPage) =>
  JSON.stringify(one) === JSON.stringify(other);

const tidy = ({ items, name, note }: SetupPage): SetupPage => ({
  items: items.slice(0, MOST_WORKS),
  name: name.slice(0, SETUP_NAME),
  note,
});

export const addSetup = (maker: string, page: SetupPage) =>
  inTurn(({ setups }) => {
    const id = crypto.randomUUID();
    setups.push({ id, maker, place: "draft", now: tidy(page), hiddenOn: [] });
    return id;
  });

export const changeSetup = (id: string, who: string, change: SetupChange) =>
  inTurn(({ setups }) => {
    const setup = setups.find((one) => one.id === id);
    if (!setup) return "missing";
    if (change.act === "hide") {
      setup.hiddenOn = setup.hiddenOn.filter((one) => one !== change.work);
      if (change.hidden) setup.hiddenOn.push(change.work);
      return "done";
    }
    if (setup.maker !== who) return "missing";
    switch (change.act) {
      case "save":
        setup.now = tidy(change.page);
        break;
      case "add":
        if (setup.now.items.length >= MOST_WORKS) return "full";
        if (!setup.now.items.some((one) => one.work === change.item.work))
          setup.now.items.push(change.item);
        break;
      case "publish":
        if (!setup.now.name.trim() || setup.now.items.length < LEAST_WORKS)
          return "short";
        setup.live = setup.now;
        if (setup.place === "draft") setup.place = change.place ?? "listed";
        break;
      case "place":
        if (setup.place !== "draft") setup.place = change.place;
        break;
      case "discard":
        if (setup.live) setup.now = setup.live;
        break;
      case "delete":
        setup.deleted = true;
        break;
      case "restore":
        setup.deleted = false;
        break;
    }
    return "done";
  });

export const showSetupsOn = (work: string, on: boolean) =>
  inTurn((kept) => {
    kept.off = kept.off.filter((one) => one !== work);
    if (!on) kept.off.push(work);
  });
