import "server-only";
import { api } from "@/lib/api/client";
import type { BrowseWork } from "@/lib/api/query";
import type {
  DeletedSetup,
  DeletedSetups,
  Setup,
  SetupCard,
  SetupList,
  SetupNames,
  SetupsWithWork,
} from "@/lib/api/shapes";
import { readCover } from "./cover-tones";
import type {
  SetupCardView,
  SetupsWith,
  SetupWork,
  ShownSetup,
} from "./setups";
import { isWorkId } from "./work-url";

async function read<T>(path: string, cookie?: string): Promise<T | null> {
  const { data, response } = await api<T>("GET", `/v1${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
  if (response.status === 404) return null;
  if (!data) throw new Error("The setups didn’t load. Try again.");
  return data;
}

async function withFocus(work: BrowseWork): Promise<SetupWork> {
  if (!work.cover) return work;
  return { ...work, focus: (await readCover(work.cover.url)).focus };
}

const cards = (setups: SetupCard[]): Promise<SetupCardView[]> =>
  Promise.all(
    setups.map(async (setup) => ({
      ...setup,
      works: await Promise.all(setup.works.map(withFocus)),
    })),
  );

export async function showSetup(
  id: string,
  cookie?: string,
): Promise<ShownSetup | null> {
  const setup = isWorkId(id)
    ? await read<Setup>(`/setups/${id}`, cookie)
    : null;
  if (!setup) return null;
  const items = await Promise.all(
    setup.items.map(async (item) => ({
      ...item,
      shown: item.shown && (await withFocus(item.shown)),
    })),
  );
  return { ...setup, items };
}

export async function setupsBy(
  maker: string,
  cookie: string,
): Promise<SetupCardView[]> {
  const path = `/profiles/${encodeURIComponent(maker)}/setups`;
  return cards((await read<SetupList>(path, cookie))?.setups ?? []);
}

export async function setupsWith(
  work: string,
  cookie: string,
): Promise<SetupsWith> {
  const found = await read<SetupsWithWork>(`/works/${work}/setups`, cookie);
  return { off: found?.off ?? false, setups: await cards(found?.setups ?? []) };
}

export const deletedSetups = async (cookie: string): Promise<DeletedSetup[]> =>
  (await read<DeletedSetups>("/setups/deleted", cookie))?.setups ?? [];

export const listedSetups = async () =>
  (await read<SetupNames>("/setups"))?.setups ?? [];
