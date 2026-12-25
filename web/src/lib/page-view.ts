import type { WorkDetail } from "@/lib/api/query";
import type { Spot } from "./text-spot";
import { entries, fill, groups, prose, type Script, tidy } from "./work-view";

export type LoreEntry = {
  id: string;
  name: string;
  chapter: string;
  keys: string[];
  on: boolean;
  always: boolean;
  tokens: number;
  text: string;
  gist?: string;
  hidden?: boolean;
  note?: string;
  script?: Script;
};
export type LoreChapter = { name: string; entries: LoreEntry[] };

export type Option = {
  id: string;
  name: string;
  on: boolean;
  about: string;
  entry?: string;
};
export type Choice = {
  id: string;
  name: string;
  one: boolean;
  about: string;
  options: Option[];
};

export type Topic = {
  title: string;
  text: string;
  links?: boolean;
  // where the text is written, when all of it is in one place
  spot?: Spot;
  // the prompt it was read from, for a preset that explains itself in one
  entry?: string;
};

export const NOTES_SPOT: Spot = { part: "creator_notes", path: ["text"] };

export const ENTRIES = { one: "entry", many: "entries" };

export type PageView = {
  short: string;
  called: { one: string; many: string };
  premise: string;
  lines: string[];
  lore: LoreEntry[];
  captions: Record<string, string>;
  notes: string;
};

// English text averages about four letters to a token
export const tokenCount = (letters: number) => Math.ceil(letters / 4);

// cards also carry macros, comments and tag lists meant for the app, not for a reader
export function readable(text: string): string {
  return text
    .replace(/\{\{\/\/[\s\S]*?\}\}/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(\w*tags)>[\s\S]*?<\/\1>/gi, "")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/<\/?[^>\n]{1,200}>/g, "")
    .replace(/^[\s═━─=*_~-]{3,}$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function plain(text: string): string {
  return text
    .replace(/^\s*(#{1,6}|[-•*]|\d{1,2}[.)])\s+/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// the blurb, or the first paragraph of the card that reads as plain sentences
export function premiseOf(work: WorkDetail, name: string): string {
  const blurb = readable(fill(work.blurb, name));
  if (blurb.length > 8) return blurb;
  for (const role of ["creator_notes", "scenario", "description"]) {
    for (const line of prose(work, role).split(/\n+/)) {
      if (/\{\{user\}\}|<user>/i.test(line)) continue;
      const text = plain(readable(fill(line, name)));
      if (text.length < 40 || text.length > 420) continue;
      if (!/[.!?]$/.test(text) || /^(you are|\[|\W)/i.test(text)) continue;
      if (/^.{0,34}:/.test(text)) continue;
      return text;
    }
  }
  return "";
}

const FACT = /^[\s\-•*]*([A-Z][A-Za-z /&]{1,24}?)[*]*\s*:[*]*\s*(.{1,110})$/;
const BRACKETED = /^\s*\[[^\][:]{2,40}\]\s*$/;

// the list of short facts many entries start with, and the writing after it
export function opened(text: string) {
  const lines = text.split("\n");
  const facts: { name: string; value: string }[] = [];
  let at = 0;
  for (; at < lines.length; at += 1) {
    if (!lines[at].trim()) continue;
    if (!facts.length && BRACKETED.test(lines[at])) continue;
    const match = lines[at].match(FACT);
    const wrapped = /^\p{Ll}/u.test(lines[at + 1]?.trim() ?? "");
    if (!match || wrapped) break;
    facts.push({
      name: match[1].trim(),
      value: match[2].replace(/\*/g, "").trim(),
    });
  }
  return facts.length > 1
    ? { facts, rest: lines.slice(at).join("\n").trim() }
    : { facts: [], rest: text };
}

export const readsWell = (one: LoreEntry) =>
  !one.always &&
  one.name.length < 40 &&
  one.text.length > 90 &&
  one.text.replace(/[^a-z ]/gi, "").length / one.text.length > 0.85;

const LABEL = /^(description|overview|summary|appearance)\s*:\s*/i;

// some entries are written as code, like [ type(Dragon); role(Guard) ]
const CODED = /^\W*(?:[^:(\n]{2,40}:\s*)?\w+\(/;
const CALL = /\w+\(((?:[^()]|\([^()]*\))*)\)[;\s]*/g;

function decoded(text: string): string {
  if (!CODED.test(text)) return text;
  return text
    .replace(CALL, (_, said: string) => `${said.trim().replace(/\.$/, "")}. `)
    .replace(/[[\]]/g, "");
}

// the sentences of an entry, without its titles and labels
export function gist(entry: string): string {
  const text = decoded(entry);
  const { rest } = opened(text);
  const lines = (rest || text).split("\n").map(plain).filter(Boolean);
  const told = lines.filter(
    (line) => line.length > 60 || (line.length > 24 && /[.!?…"”]$/.test(line)),
  );
  return (told.length ? told : lines).join(" ").replace(LABEL, "");
}

export function captionsOf(work: WorkDetail): Record<string, string> {
  const named: Record<string, string> = {};
  for (const block of work.blocks)
    for (const one of block.elements) {
      const { images } = (one.content ?? {}) as {
        images?: { mediaId: string; name?: string }[];
      };
      for (const image of images ?? [])
        if (image.name) named[image.mediaId] = image.name;
    }
  return named;
}

export function notesOf(work: WorkDetail, name: string): string {
  const text = fill(prose(work, "creator_notes"), name).trim();
  return text === work.blurb.trim() ? "" : text;
}

export function loreOf(work: WorkDetail, name: string): LoreEntry[] {
  return groups(entries(work), "").flatMap((group) =>
    group.items.flatMap((item) => {
      const text = readable(fill(item.text, name));
      if (!text) return [];
      return [
        {
          id: item.id,
          name: /[{}<>]/.test(item.name) ? plain(text).slice(0, 40) : item.name,
          chapter: group.name,
          keys: item.keys,
          on: item.on,
          always: item.always,
          tokens: tokenCount(item.text.length),
          text,
        },
      ];
    }),
  );
}

const titled = (one: { name?: string; text: string }) =>
  one.name ? `### ${one.name}\n${one.text}` : one.text;

// elements without a role are the ones a creator added to the page themselves
export function addedTopics(work: WorkDetail, name: string): Topic[] {
  return work.blocks.flatMap((block) =>
    block.hidden
      ? []
      : block.elements.flatMap((one): Topic[] => {
          if (one.role || one.isEmpty) return [];
          const {
            links = [],
            text = "",
            texts = [],
          } = one.content as {
            links?: { label: string; note?: string; url: string }[];
            text?: string;
            texts?: { name?: string; text: string }[];
          };
          const title = tidy(block.title);
          const written = [text, ...texts.map(titled)].filter(Boolean);
          if (written.length)
            return [
              {
                title,
                text: fill(written.join("\n\n"), name),
                spot:
                  written.length > 1
                    ? undefined
                    : {
                        part: one.id,
                        path: text ? ["text"] : ["texts", 0, "text"],
                      },
              },
            ];
          const listed = links.map(({ label, note, url }) =>
            [`- [${label || url}](${url})`, note].filter(Boolean).join("  \n"),
          );
          return listed.length
            ? [{ title, text: listed.join("\n"), links: true }]
            : [];
        }),
  );
}
