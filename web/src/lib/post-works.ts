import {
  type BrowseWork,
  fetchWorks,
  type NsfwPreference,
} from "@/lib/api/query";
import { type RichBlock, readRichText } from "@/lib/rich-text";

export type PostWorks = { preference: NsfwPreference; works: BrowseWork[] };

const ADDRESS =
  /^\/a\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/[^/]*)?$/;
const ASKED = 24;

export function workAt(address: string, site: string) {
  if (!URL.canParse(address)) return;
  const { origin, pathname } = new URL(address);
  if (origin === new URL(site).origin) return ADDRESS.exec(pathname)?.[1];
}

// a paragraph shows works only when it holds nothing but their bare addresses
export function worksOf(block: RichBlock, site: string): string[] {
  if (block.kind !== "paragraph") return [];
  const found: string[] = [];
  for (const node of block.children) {
    if (node.kind === "break") continue;
    if (node.kind === "text" && !node.text.trim()) continue;
    const id = node.kind === "link" && workAt(node.href, site);
    const [only] = node.kind === "link" ? node.children : [];
    if (!id || only?.kind !== "text" || only.text !== node.href) return [];
    found.push(id);
  }
  return found;
}

// the ids in raw text, or none when it holds anything besides work addresses
export function workAddresses(text: string, site: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const ids = words.flatMap((one) => workAt(one, site) ?? []);
  return ids.length === words.length ? ids : [];
}

export const worksIn = (body: string, site: string) => [
  ...new Set(readRichText(body).blocks.flatMap((one) => worksOf(one, site))),
];

// a work that is not public is left out of the answer
export async function readPostWorks(
  ids: string[],
  { cookie = "", nsfw }: { cookie?: string; nsfw?: NsfwPreference } = {},
): Promise<PostWorks> {
  const asked: Promise<Awaited<ReturnType<typeof fetchWorks>>>[] = [];
  for (let at = 0; at < ids.length; at += ASKED)
    asked.push(
      fetchWorks(
        { app: "any", id: ids.slice(at, at + ASKED), limit: ASKED, nsfw },
        cookie,
      ),
    );
  const pages = await Promise.all(asked).catch(() => []);
  return {
    preference: pages[0]?.nsfwPreference ?? "blurred",
    works: pages.flatMap((page) => page.items),
  };
}
