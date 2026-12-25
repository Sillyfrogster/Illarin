import type { WorkDetail } from "@/lib/api/query";
import {
  captionsOf,
  ENTRIES,
  loreOf,
  notesOf,
  type PageView,
  plain,
  premiseOf,
  readable,
} from "./page-view";
import {
  element,
  fill,
  openings,
  shortName,
  spokenLines,
  type Turn,
  talk,
} from "./work-view";

export type Opening = {
  title: string;
  text: string;
  words: number;
  // its place in the file, which also counts the ones left empty
  at: number;
};
export type Chapter = {
  id: string;
  role: string;
  part: string;
  title: string;
  text: string;
  words: number;
  away: boolean;
};
export type CharacterView = PageView & {
  openings: Opening[];
  turns: Turn[];
  chapters: Chapter[];
  blank: { role: string; label: string }[];
  // how many greetings and turns the file holds, so a new one goes after them
  held: { greetings: number; turns: number };
};

const count = (text: string) => text.split(/\s+/).filter(Boolean).length;

const PARTS: [string, string][] = [
  ["description", "Description"],
  ["personality", "Personality"],
  ["scenario", "Scenario"],
  ["system_prompt", "System prompt"],
  ["post_history_instructions", "Post-history instructions"],
];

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
          role,
          part: label,
          title: label,
          text: "",
          words: count(text),
          away: true,
        },
      ];
    return split(text).map((chapter, at) => ({
      id: `${role}-${at}`,
      role,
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

const heldIn = (work: WorkDetail, role: string, list: "texts" | "turns") =>
  (
    element(work, role)?.content as
      | Partial<Record<typeof list, unknown[]>>
      | undefined
  )?.[list]?.length ?? 0;

export function characterView(work: WorkDetail): CharacterView {
  const name = shortName(work.name);
  return {
    short: name,
    called: ENTRIES,
    premise: premiseOf(work, name),
    openings: openings(work).flatMap(({ at, text: raw }) => {
      const text = readable(raw);
      if (!/[\p{L}\p{N}]/u.test(text)) return [];
      return [
        {
          title: plain(text).slice(0, 120),
          text,
          words: count(text),
          at,
        },
      ];
    }),
    turns: talk(work)
      .map((turn) => ({ ...turn, text: readable(turn.text) }))
      .filter((turn) => turn.text),
    lines: spokenLines(work),
    captions: captionsOf(work),
    notes: notesOf(work, name),
    chapters: chapters(work, name),
    blank: PARTS.flatMap(([role, label]) =>
      work.blocks.some(
        ({ elements, hidden }) =>
          !hidden && elements.some((e) => e.role === role && e.isEmpty),
      )
        ? [{ role, label }]
        : [],
    ),
    held: {
      greetings: heldIn(work, "greetings", "texts"),
      turns: heldIn(work, "example_dialogue", "turns"),
    },
    lore: loreOf(work, name),
  };
}
