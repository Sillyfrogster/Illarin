import type { WorkDetail } from "@/lib/api/query";
import {
  entries,
  fill,
  groups,
  openings,
  prose,
  shortName,
  spokenLines,
  type Turn,
  talk,
} from "./work-view";

export type Opening = {
  title: string;
  text: string;
  words: number;
};
export type Chapter = {
  id: string;
  part: string;
  title: string;
  text: string;
  words: number;
  away: boolean;
};
export type LoreEntry = {
  id: string;
  name: string;
  keys: string[];
  always: boolean;
  text: string;
};
export type CharacterView = {
  short: string;
  premise: string;
  openings: Opening[];
  turns: Turn[];
  lines: string[];
  chapters: Chapter[];
  lore: LoreEntry[];
  captions: Record<string, string>;
  notes: string;
};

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

function plain(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const count = (text: string) => text.split(/\s+/).filter(Boolean).length;

// the blurb, or the first paragraph of the card that reads as plain sentences
function premise(work: WorkDetail, name: string): string {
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

const PARTS: [string, string][] = [
  ["description", "Description"],
  ["personality", "Personality"],
  ["scenario", "Scenario"],
  ["system_prompt", "System prompt"],
  ["post_history_instructions", "Post-history instructions"],
];

const FACT = /^[\s\-•*]*([A-Z][A-Za-z /&]{1,24}?)[*]*\s*:[*]*\s*(.{1,110})$/;

export function opened(text: string) {
  const lines = text.split("\n");
  const facts: { name: string; value: string }[] = [];
  let at = 0;
  for (; at < lines.length; at += 1) {
    if (!lines[at].trim()) continue;
    const match = lines[at].match(FACT);
    if (!match) break;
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

export function gist(text: string): string {
  const { rest } = opened(text);
  const lines = (rest || text).split("\n").map(plain).filter(Boolean);
  return lines
    .filter((line, at) => line.length > 24 || at === lines.length - 1)
    .join(" ");
}

const HEADINGS: [RegExp, number][] = [
  [/^(#{1,6})\s+(.{2,70})$/, 0],
  [/^()\*\*([^*:]{2,60}):?\*\*:?$/, 7],
  [/^()\[\s*([^\][:]{2,60}):?\s*\]$/, 8],
  [/^()([A-Z][\w '&/-]{2,40}):$/, 9],
];

const FEWEST = 2;
const MOST = 14;
const LONG = 700;

// descriptions mix several kinds of heading, so the widest kind that gives a short list wins
function split(text: string): { title: string; text: string }[] {
  const lines = text.split("\n");
  const marks = lines.flatMap((line, at) => {
    for (const [pattern, level] of HEADINGS) {
      const match = line.trim().match(pattern);
      if (match)
        return [
          { at, level: level || match[1].length, title: plain(match[2]) },
        ];
    }
    return [];
  });
  let best: { title: string; text: string }[] = [];
  for (const level of [...new Set(marks.map((one) => one.level))].sort()) {
    const kept = marks.filter((one) => one.level <= level);
    const found = [{ at: -1, title: "" }, ...kept]
      .map((one, n) => ({
        title: one.title.replace(/:\s*$/, "").replace(/^\[(.+)\]$/, "$1"),
        text: lines
          .slice(one.at + 1, kept[n]?.at ?? lines.length)
          .join("\n")
          .trim(),
      }))
      .filter((one) => one.text);
    if (found.length <= MOST && found.length > best.length) best = found;
  }
  if (best.length < FEWEST) return [{ title: "", text }];
  return best.flatMap((one) => {
    if (count(one.text) < LONG) return [one];
    const [first, ...rest] = split(one.text);
    return [{ ...first, title: first.title || one.title }, ...rest];
  });
}

function chapters(work: WorkDetail, name: string): Chapter[] {
  return PARTS.flatMap(([role, label]): Chapter[] => {
    const block = work.blocks.find((one) =>
      one.elements.some((e) => e.role === role && !e.isEmpty),
    );
    const one = block?.elements.find((e) => e.role === role);
    if (!block || !one) return [];
    const text = readable(
      fill((one.content as { text?: string })?.text ?? "", name),
    );
    if (!text) return [];
    if (block.hidden)
      return [
        {
          id: role,
          part: label,
          title: label,
          text: "",
          words: count(text),
          away: true,
        },
      ];
    return split(text).map((chapter, at) => ({
      id: `${role}-${at}`,
      part: label,
      title:
        chapter.title && chapter.title.toLowerCase() !== name.toLowerCase()
          ? chapter.title
          : label,
      text: chapter.text,
      words: count(chapter.text),
      away: false,
    }));
  });
}

function captions(work: WorkDetail): Record<string, string> {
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

function notes(work: WorkDetail, name: string): string {
  const text = fill(prose(work, "creator_notes"), name).trim();
  return text === work.blurb.trim() ? "" : text;
}

export function characterView(work: WorkDetail): CharacterView {
  const name = shortName(work.name);
  return {
    short: name,
    premise: premise(work, name),
    openings: openings(work).flatMap((raw) => {
      const text = readable(raw);
      if (!/[\p{L}\p{N}]/u.test(text)) return [];
      return [
        {
          title: plain(text).slice(0, 120),
          text,
          words: count(text),
        },
      ];
    }),
    turns: talk(work)
      .map((turn) => ({ ...turn, text: readable(turn.text) }))
      .filter((turn) => turn.text),
    lines: spokenLines(work),
    captions: captions(work),
    notes: notes(work, name),
    chapters: chapters(work, name),
    lore: groups(entries(work), "").flatMap((group) =>
      group.items.flatMap((item) => {
        const text = readable(fill(item.text, name));
        if (!text) return [];
        return [
          {
            id: item.id,
            name: /[{}<>]/.test(item.name)
              ? plain(text).slice(0, 40)
              : item.name,
            keys: item.keys,
            always: item.always,
            text,
          },
        ];
      }),
    ),
  };
}

// English text averages about four letters to a token
export const tokenCount = (letters: number) => Math.ceil(letters / 4);
