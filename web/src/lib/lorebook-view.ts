import type { WorkDetail } from "@/lib/api/query";
import {
  captionsOf,
  type LoreEntry,
  loreOf,
  notesOf,
  type PageView,
  plain,
  premiseOf,
} from "./page-view";
import { entries, fill, shortName } from "./work-view";

export type LoreChapter = { name: string; entries: LoreEntry[] };

export type LorebookView = PageView & {
  opening?: string;
  spent: string;
  readme?: string;
};

const SENTENCE = /(?<=[.!?]["”’)]?)\s+(?=["“]?[\p{Lu}\p{N}])/u;
const LONGEST = 700;
const FEWEST = 90;

function sentences(text: string, room: number, enough = room): string {
  let taken = "";
  for (const one of text.split(SENTENCE)) {
    if (taken && taken.length + one.length > room) break;
    taken = taken ? `${taken} ${one}` : one;
    if (taken.length >= enough) break;
  }
  return taken;
}

// the paragraphs an entry starts with, up to its first list or heading
export function lead(text: string, spent = ""): string[] {
  const found: string[] = [];
  let size = 0;
  for (const raw of text.split("\n")) {
    const line = plain(raw).replace(/[[\]]/g, "");
    if (!line) continue;
    const listed = /^\s*[-•*]\s/.test(raw);
    const label = /^[^.]{0,34}:/.test(line);
    if (label && line.length > 140) break;
    const reads = line.length > 60 && /[.!?…]["”’)]*$/.test(line);
    if (listed || label || !reads) {
      if (found.length) break;
      continue;
    }
    const left = line.startsWith(spent)
      ? line.slice(spent.length).trim()
      : line;
    if (found.length && size + left.length > LONGEST) break;
    found.push(sentences(left, LONGEST));
    size += left.length;
  }
  return found.filter(Boolean);
}

const OVERVIEW =
  /\b(setting|overview|summary|introduction|premise)\b|^(the )?world$/i;
const README = /read ?(me|this)/i;

export const always = (one: LoreEntry) => one.always && one.on;

const TELLING = 160;

function openingOf(lore: LoreEntry[], name: string) {
  const told = lore
    .filter(always)
    .map((one) => ({ one, size: lead(one.text).join("").length }))
    .filter(({ size }) => size > 0);
  const about = told.filter(({ one }) => OVERVIEW.test(one.name));
  const same = told.filter(
    ({ one }) => one.name.toLowerCase() === name.toLowerCase(),
  );
  return (about.find(({ size }) => size > TELLING) ?? same[0] ?? about[0])?.one;
}

export function chaptersOf(lore: LoreEntry[], readme?: string): LoreChapter[] {
  const found = new Map<string, LoreEntry[]>();
  for (const one of lore) {
    if (one.id === readme) continue;
    const list = found.get(one.chapter);
    if (list) list.push(one);
    else found.set(one.chapter, [one]);
  }
  return [...found].map(([name, list]) => ({ name, entries: list }));
}

// people look for who is in a book first
export const firstOf = (chapters: LoreChapter[]) =>
  chapters.find((one) => /character|people|cast/i.test(one.name)) ??
  chapters.find(
    (one) =>
      one.entries.filter((entry) => entry.on && !entry.always).length > 3,
  ) ??
  chapters[0];

export function lorebookView(work: WorkDetail): LorebookView {
  const name = shortName(work.name);
  const lore = loreOf(work, "the character").map((one) => ({
    ...one,
    chapter: one.chapter || "Other",
  }));
  const opening = openingOf(lore, name);
  const blurb = premiseOf(work, name);
  const first = opening ? lead(opening.text) : [];
  const spent = blurb ? "" : sentences(first[0] ?? "", 330, FEWEST);
  const readme = lore.find((one) => README.test(one.name));
  const source = first.length
    ? first
    : lore.slice(0, 6).flatMap((one) => lead(one.text).slice(0, 1));
  const written = readme
    ? entries(work).find((one) => one.id === readme.id)?.text
    : undefined;
  return {
    short: name,
    premise: blurb || spent,
    lines: source
      .flatMap((one) => one.split(SENTENCE))
      .filter((one) => one.length > 40 && one.length < 170),
    lore,
    captions: captionsOf(work),
    notes: notesOf(work, name) || fill(written ?? "", name).trim(),
    opening: opening?.id,
    spent,
    readme: readme?.id,
  };
}
