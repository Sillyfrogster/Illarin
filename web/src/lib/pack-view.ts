import type { WorkDetail } from "@/lib/api/query";
import type { RecordListContent } from "@/lib/api/shapes/part";
import {
  addedTopics,
  captionsOf,
  gist,
  type LoreChapter,
  type LoreEntry,
  NOTES_SPOT,
  type PageView,
  premiseOf,
  readable,
  scriptEntry,
  type Topic,
  tokenCount,
} from "./page-view";
import type { Spot } from "./text-spot";
import { element, prose, shortName, shownPicture } from "./work-view";

export type Person = {
  id: string;
  name: string;
  picture?: string;
  parts: { name: string; text: string; spot: Spot }[];
};
export type PackView = PageView & {
  people: Person[];
  looms: LoreChapter[];
  results: Record<string, string>;
  topics: Topic[];
};

export const PEOPLE = "Characters";

type Loom = { loomName?: string; loomContent?: string; loomCategory?: string };
type Tool = {
  description?: string;
  displayName?: string;
  prompt?: string;
  resultVariable?: string;
  toolName?: string;
};
type PackScript = {
  disabled?: boolean;
  findRegex?: string;
  flags?: string;
  name?: string;
  replaceString?: string;
};

const LOOMS = ["Narrative styles", "Utilities", "Retrofits", "Tools"] as const;
export type LoomKind = (typeof LOOMS)[number];

const kindOf = (category: string): LoomKind =>
  /style/i.test(category)
    ? "Narrative styles"
    : /retro/i.test(category)
      ? "Retrofits"
      : "Utilities";

export function packView(work: WorkDetail): PackView {
  const name = shortName(work.name);
  const items = element(work, "pack_items")?.content as
    | RecordListContent
    | undefined;
  const people: Person[] = (items?.records ?? []).map((one, at) => ({
    id: one.id ?? `character-${at}`,
    name: one.lumiaName.trim() || "Unnamed",
    picture: shownPicture(work, one.avatarUrl),
    parts: [
      { name: "", key: "lumiaDefinition" as const },
      { name: "Personality", key: "lumiaPersonality" as const },
      { name: "Behavior", key: "lumiaBehavior" as const },
    ].flatMap(({ key, name }) => {
      const text = one[key].trim();
      const spot = { part: "pack_items", path: ["records", at, key] };
      return text ? [{ name, spot, text }] : [];
    }),
  }));
  const loom: LoreEntry[] = ((items?.loomItems ?? []) as Loom[]).map(
    (one, at) => {
      const text = (one.loomContent ?? "").trim();
      return {
        id: `loom-${at}`,
        name: one.loomName?.trim() || "Unnamed",
        chapter: kindOf(one.loomCategory ?? ""),
        keys: [],
        on: true,
        always: false,
        tokens: tokenCount(text.length),
        text,
        gist: gist(text.replace(/<\/?[^<>\n]{1,60}>/g, " ")),
      };
    },
  );
  const asked = (items?.loomTools ?? []) as Tool[];
  const tools: LoreEntry[] = asked.map((one, at) => {
    const text = (one.prompt ?? "").trim();
    return {
      id: `tool-${at}`,
      name: one.displayName?.trim() || one.toolName?.trim() || "Unnamed",
      chapter: "Tools",
      keys: [],
      on: true,
      always: false,
      tokens: tokenCount(text.length),
      text,
      gist: one.description?.trim() || gist(text),
    };
  });
  const code = ((items?.regexScripts ?? []) as PackScript[])
    .map((one) => ({
      enabled: !one.disabled,
      find: one.findRegex ?? "",
      flags: one.flags,
      name: one.name,
      replace: one.replaceString ?? "",
    }))
    .filter((one) => one.find)
    .map(scriptEntry);
  const looms = LOOMS.map((kind) => ({
    name: kind,
    entries: [...loom, ...tools].filter((one) => one.chapter === kind),
  })).filter((one) => one.entries.length);
  const cast = people.map((one) => {
    const text = one.parts.map((part) => part.text).join("\n\n");
    return {
      id: one.id,
      name: one.name,
      chapter: PEOPLE,
      keys: [],
      on: true,
      always: false,
      tokens: tokenCount(text.length),
      text,
      gist: gist(text),
    };
  });
  const notes = readable(prose(work, "creator_notes"));
  return {
    short: name,
    called: { one: "item", many: "items" },
    premise: premiseOf(work, name),
    lines: [],
    lore: [...cast, ...looms.flatMap((one) => one.entries), ...code],
    captions: captionsOf(work),
    notes,
    people,
    looms,
    results: Object.fromEntries(
      asked.flatMap((one, at) =>
        one.resultVariable ? [[`tool-${at}`, one.resultVariable]] : [],
      ),
    ),
    topics: [
      ...(notes ? [{ title: "", text: notes, spot: NOTES_SPOT }] : []),
      ...addedTopics(work, name),
    ],
  };
}
