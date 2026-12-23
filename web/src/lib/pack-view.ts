import type { WorkDetail } from "@/lib/api/query";
import type { RecordListContent } from "@/lib/api/shapes/block";
import {
  addedTopics,
  captionsOf,
  gist,
  type LoreChapter,
  type LoreEntry,
  type PageView,
  premiseOf,
  readable,
  type Topic,
  tokenCount,
} from "./page-view";
import { element, prose, shortName, shownPicture } from "./work-view";

export type Person = {
  id: string;
  name: string;
  picture?: string;
  parts: { name: string; text: string }[];
};
export type PackView = PageView & {
  people: Person[];
  looms: LoreChapter[];
  topics: Topic[];
};

export const PEOPLE = "Characters";

type Loom = { loomName?: string; loomContent?: string; loomCategory?: string };

const LOOMS = ["Narrative styles", "Utilities", "Retrofits"] as const;
export type LoomKind = (typeof LOOMS)[number];

const kindOf = (category = ""): LoomKind =>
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
      { name: "", text: one.lumiaDefinition },
      { name: "Personality", text: one.lumiaPersonality },
      { name: "Behavior", text: one.lumiaBehavior },
    ].flatMap((part) => {
      const text = part.text.trim();
      return text ? [{ ...part, text }] : [];
    }),
  }));
  const loom: LoreEntry[] = ((items?.loomItems ?? []) as Loom[]).map(
    (one, at) => {
      const text = (one.loomContent ?? "").trim();
      return {
        id: `loom-${at}`,
        name: one.loomName?.trim() || "Unnamed",
        chapter: kindOf(one.loomCategory),
        keys: [],
        on: true,
        always: false,
        tokens: tokenCount(text.length),
        text,
        gist: gist(text.replace(/<\/?[^<>\n]{1,60}>/g, " ")),
      };
    },
  );
  const looms = LOOMS.map((kind) => ({
    name: kind,
    entries: loom.filter((one) => one.chapter === kind),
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
    lore: [...cast, ...looms.flatMap((one) => one.entries)],
    captions: captionsOf(work),
    notes,
    people,
    looms,
    topics: [
      ...(notes ? [{ title: "", text: notes }] : []),
      ...addedTopics(work, name),
    ],
  };
}
