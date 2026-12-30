import { headingId } from "@/lib/heading-id";
import { headingRanks } from "@/lib/heading-ranks";
import { type RichBlock, type RichInline, readRichText } from "@/lib/rich-text";

const CONTENTS_FLOOR = 3;

const CONTENTS_DEPTH = 2;

export type PostContentsEntry = {
  anchor: string;
  label: string;
  // 1 for the biggest headings the post uses
  level: number;
};

const words = (nodes: RichInline[]): string =>
  nodes
    .map((node) => {
      if ("text" in node) return node.text;
      return "children" in node ? words(node.children) : " ";
    })
    .join("");

// keyed by each heading's place among the post's blocks
export function postHeadings(blocks: RichBlock[]) {
  const top = Math.min(
    ...blocks.map((one) => (one.kind === "heading" ? one.depth : 6)),
  );
  const ranks = headingRanks(
    blocks.flatMap((one) => (one.kind === "heading" ? one.depth : [])),
  );
  const used = new Map<string, number>();
  const found = new Map<number, PostContentsEntry & { rank: number }>();
  blocks.forEach((block, index) => {
    if (block.kind !== "heading") return;
    const label = words(block.children).trim();
    const name = headingId(label) || "section";
    const count = (used.get(name) ?? 0) + 1;
    used.set(name, count);
    found.set(index, {
      anchor: count > 1 ? `${name}-${count}` : name,
      label,
      level: Math.min(block.depth - top + 1, 3),
      rank: ranks[found.size],
    });
  });
  return found;
}

// the first words of a post, for when it has no picture to show
export function openingWords(body: string, most = 260): string {
  const said = readRichText(body)
    .blocks.flatMap((one) =>
      one.kind === "paragraph" ? words(one.children).trim() : [],
    )
    .filter((one) => one && !/^https?:\S+$/.test(one))
    .join(" ");
  return said.length > most ? `${said.slice(0, most).trimEnd()}…` : said;
}

export function postContents(body: string): PostContentsEntry[] {
  const entries = [...postHeadings(readRichText(body).blocks).values()].filter(
    ({ label, level }) => label && level <= CONTENTS_DEPTH,
  );
  return entries.length >= CONTENTS_FLOOR ? entries : [];
}
