import type {
  PresetSetting,
  PresetVariable,
  WorkDetail,
} from "@/lib/api/query";
import {
  captionsOf,
  type LoreEntry,
  notesOf,
  type PageView,
  plain,
  premiseOf,
  readable,
  tokenCount,
} from "./page-view";
import { nameSlot } from "./preset-slots";
import { mightDraw } from "./replies";
import {
  element,
  fill,
  type Script,
  scripts,
  shortName,
  tidy,
} from "./work-view";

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
export type Guide = { title: string; text: string; links?: boolean };
export type PresetView = PageView & {
  guide: Guide[];
  choices: Choice[];
  steady: { name: string; ids: string[] }[];
  settings: { name: string; value: string }[];
  prompts: number;
  drawable: boolean;
  tokens: number;
};

type Fragment = {
  id?: string;
  name?: string;
  enabled: boolean;
  marker?: string;
  private?: boolean;
  groupId?: string;
  role?: string;
  placement?: string;
  depth?: number;
  text: string;
};

// places where the app puts its own text, except the ones that hold a prompt of the preset
const WRITTEN = /^(main|nsfw|jailbreak|enhanceDefinitions)$/;
const RULED = /[═─━╒╘]|-{3}|^\s*[✏📍]/u;
const CLOSES = /^\s*╘/;
const COMMENT = /\{\{\/\/([\s\S]*?)\}\}/g;
const README = /read\s?me/i;
const NOTICE =
  /keep off|build only|unused|don.?t touch|leave this|change ?log|release notes/i;
// SillyTavern puts these in every preset, so one that is off says nothing about this one
const STOCK =
  /^(main prompt|auxiliary prompt|enhance definitions|post-history instructions)$/i;
const TAGGED = /^(\s*\[[^\]]{1,12}\])+\s*(?=\S)/;
const PICK = /\bpick\s*(one|1)\b/i;
const MANY = /\b(optional|opt|toggles?|options?|choose|features)\b/i;
const TAG =
  /[[(][^[\])(]*\b(pick|opt|optional|default|core|regex|toggle|important|keep|leave|read ?me|experimental)\b[^\])]*[\])]/gi;
const SMALL =
  /^(and|the|of|for|to|in|on|a|an|or|vs|with|my|all|is|not|by|at|as|do|no|get|new|old)$/i;

const uncommented = (text: string) =>
  text.replace(COMMENT, "").replace(/\{\{\s*trim\s*\}\}/gi, "");

// headings are often shouted, so only short words that look like initials stay in capitals
function spoken(name: string): string {
  if (!/\p{Lu}{4}/u.test(name) || /\p{Ll}/u.test(name)) return name;
  const words = name.split(" ").map((word, at) => {
    const initials =
      /^[^\p{L}]*\p{L}{1,3}[^\p{L}]*$/u.test(word) || !/[AEIOUY]/.test(word);
    if (initials && !SMALL.test(word)) return word;
    const low = word.toLowerCase();
    return at && !name.split(" ")[at - 1].endsWith(":")
      ? low
      : low.replace(/\p{L}/u, (one) => one.toUpperCase());
  });
  return words.join(" ");
}

function clean(name = ""): string {
  const bare = tidy(name.replace(TAG, " ").replace(PICK, " "))
    .replace(/^[\s:.,)\]!—–-]+|[\s:([—–-]+$/g, "")
    .replace(/^\d{1,2}[a-z]?\.\s+/, "")
    .replace(/\b(\p{L}+) \1\b/giu, "$1");
  return spoken(bare);
}

const GLUE = /^\s*(<\/?[^<>]{1,40}>\s*)*$/;
const macroless = (text: string) =>
  uncommented(text).replace(/\{\{[^{}]*\}\}/g, "");

// a prompt that only opens a tag or sets a variable has nothing for a reader
const reads = (text: string) => !GLUE.test(macroless(text));

// prompts refer to each other by tag, as in "the style in <guidelines>"
const NAMED_TAG = /(?<=[\p{L},] )<([a-z][\w -]{1,30})>(?!.*<\/\1>)/giu;

function told(text: string, name: string): string {
  const all = plain(
    readable(
      macroless(fill(text, "the character"))
        .slice(0, 1600)
        .replace(NAMED_TAG, "$1"),
    ),
  )
    .replace(/^\W*(rule\s*[:-]|pick (1|one)\b[^.]*\.)\s*/i, "")
    .replace(/^[\s"“”:;,.)\]}|/-]+(?=\S)/, "");
  const start = all.toLowerCase().startsWith(name.toLowerCase())
    ? all.slice(name.length).replace(/^[\s"”:;,.)\]&-]+/, "") || all
    : all;
  return start.length > 320 ? `${start.slice(0, 320)}…` : start;
}

const manualName = (raw: string) =>
  clean(raw.replace(/read\s?me|keep off|[()!]/gi, " "));

type Listed = { raw: string; name: string; entry: LoreEntry };
type Shelf = { raw: string; name: string; spare: boolean; items: Listed[] };

const WHERE: Record<string, string> = {
  pre_history: "before the chat",
  post_history: "after the chat",
};
const ROLES: Record<string, string> = {
  user: "Sent as you",
  user_append: "Sent as you",
  assistant: "Sent as the character",
  assistant_append: "Sent as the character",
};

function noteOf(one: Fragment): string {
  const place =
    one.placement === "in_history" && one.depth
      ? `${one.depth} ${one.depth === 1 ? "message" : "messages"} from the end`
      : one.placement === "in_history"
        ? "at the end of the chat"
        : (WHERE[one.placement ?? ""] ?? "");
  const said = ROLES[one.role ?? ""] ?? (place ? "Sent" : "");
  return [said, place].filter(Boolean).join(" ");
}

function shelvesOf(work: WorkDetail): Shelf[] {
  const content = element(work, "prompt_fragments")?.content as
    | { fragments?: Fragment[]; groups?: { id: string; name: string }[] }
    | undefined;
  const named = new Map(content?.groups?.map((one) => [one.id, one.name]));
  const fragments = content?.fragments ?? [];
  const prefixed = fragments.filter((one) => TAGGED.test(one.name ?? ""));
  const same = prefixed.length > fragments.length * 0.4;
  const shelves: Shelf[] = [{ raw: "", name: "", spare: false, items: [] }];
  const start = (raw: string, spare = false) =>
    shelves.push({ raw, name: clean(raw), spare, items: [] });
  let group: string | undefined;
  fragments.forEach((one, at) => {
    if (one.marker && !WRITTEN.test(one.marker)) {
      if (one.groupId === group) start(named.get(group ?? "") ?? "");
      return;
    }
    if (one.groupId !== group) {
      group = one.groupId;
      start(named.get(group ?? "") ?? "");
    }
    const raw = same ? (one.name ?? "").replace(TAGGED, "") : (one.name ?? "");
    const own = uncommented(one.text).trim();
    if (CLOSES.test(raw)) {
      start(named.get(group ?? "") ?? "");
      return;
    }
    if (RULED.test(raw)) {
      const nameless = !clean(raw);
      start(raw, !one.enabled && !one.text.trim());
      if (nameless)
        shelves[shelves.length - 1].name = clean(named.get(group ?? ""));
      if (!own) return;
    }
    if (!one.text.trim() && !one.private) return;
    const name =
      (README.test(raw) ? manualName(raw) || "Read me" : clean(raw)) ||
      (one.private ? "Private prompt" : "Untitled");
    shelves[shelves.length - 1].items.push({
      raw,
      name,
      entry: {
        id: one.id ?? String(at),
        name,
        chapter: "",
        keys: [],
        on: one.enabled,
        always: false,
        tokens: tokenCount(own.length),
        text: one.private ? "" : one.text.replace(/\r/g, "").trim(),
        hidden: one.private,
        note: noteOf(one),
        gist: one.private ? "" : told(one.text, name),
      },
    });
  });
  return shelves.filter((one) => one.items.length);
}

const FAMILY = /^([\p{L}][\p{L} /]{1,18}):\s*(.+)$/u;
const PICKED = /[[(]\s*pick\s*1\s*:?\s*([^\])(]*)/i;

// "POV: First person" and "POV: Third person" are two answers to one question
function families(items: Listed[]): Map<string, Listed[]> {
  const found = new Map<string, Listed[]>();
  for (const one of items) {
    const said = one.name.match(FAMILY)?.[1];
    if (said) found.set(said, [...(found.get(said) ?? []), one]);
  }
  for (const [name, list] of found)
    if (
      list.length < 2 ||
      /^(option|rule)$/i.test(name) ||
      !list.some((one) => !one.entry.on) ||
      list.filter((one) => one.entry.on).length > 1
    )
      found.delete(name);
  return found;
}

const shorter = (name: string, label: string) => {
  const said = name.match(FAMILY);
  return said &&
    label.toLowerCase().includes(said[1].toLowerCase().split(" ")[0])
    ? said[2].replace(/^\p{Ll}/u, (one) => one.toUpperCase())
    : name;
};

// a long remark in brackets explains a name rather than belonging to it
function parted(name: string, room: number): { name: string; about: string } {
  const [, short, about] = name.match(/^(.{3,}?)\s*\(([^()]+)\)?\s*$/) ?? [];
  return short && name.length > room
    ? { name: short, about: `${about[0].toUpperCase()}${about.slice(1)}` }
    : { name, about: "" };
}

function choiceOf(name: string, one: boolean, items: Listed[]): Choice {
  const first = items[0].entry.name.match(FAMILY)?.[1];
  const shared =
    first && items.every(({ entry }) => entry.name.startsWith(`${first}:`));
  const tag = items[0].entry.name.match(TAGGED)?.[0] ?? "";
  return {
    id: items[0].entry.id,
    one,
    ...parted(name, 30),
    options: items.map(({ entry }) => ({
      id: entry.id,
      entry: entry.id,
      on: entry.on,
      ...parted(
        shared
          ? (entry.name.match(FAMILY)?.[2] ?? entry.name)
          : shorter(entry.name.replace(tag, ""), name),
        26,
      ),
    })),
  };
}

function split(shelf: Shelf): { choices: Choice[]; rest: Listed[] } {
  const choices: Choice[] = [];
  if (shelf.spare) return { choices, rest: [] };
  let left = shelf.items.filter(
    (one) =>
      !README.test(one.raw) &&
      !NOTICE.test(one.raw) &&
      (one.entry.on || !STOCK.test(one.name)),
  );
  const take = (name: string, one: boolean, items: Listed[]) => {
    if (!items.length) return;
    choices.push(choiceOf(name, one && items.length > 1, items));
    left = left.filter((other) => !items.includes(other));
  };
  const flagged = PICK.test(shelf.raw);
  const tagged = new Map<string, Listed[]>();
  for (const one of left) {
    const said = one.raw.match(PICKED);
    if (!said) continue;
    const key = clean(said[1]).replace(/\s*default$/i, "");
    tagged.set(key, [...(tagged.get(key) ?? []), one]);
  }
  for (const [name, items] of tagged)
    take(
      tagged.size === 1 && flagged ? shelf.name || name : spoken(name),
      true,
      items,
    );
  if (flagged && !tagged.size) take(shelf.name || "Pick one", true, left);
  for (const [name, items] of families(left)) take(name, true, items);
  const off = left.filter((one) => !one.entry.on);
  const whole =
    MANY.test(shelf.raw) ||
    left.filter((one) => /^\W*option\s*:/i.test(one.raw)).length > 1 ||
    (Boolean(shelf.name) && off.length > 0 && off.length >= left.length / 2);
  const loose = whole
    ? left
    : left.filter(
        (one) => !one.entry.on || /[[(]\s*opt(ional)?\b/i.test(one.raw),
      );
  take(whole ? shelf.name : "", false, loose);
  return { choices, rest: left };
}

const said = (value: string | number | boolean | null | undefined) =>
  typeof value === "number"
    ? value.toLocaleString("en-US")
    : typeof value === "boolean"
      ? value
        ? "On"
        : "Off"
      : (value ?? "");

function askedOf(one: PresetVariable): Choice {
  const start = one.value ?? one.default;
  const set = start?.text ?? start?.number ?? start?.boolean;
  const options = (one.options ?? []).map((option, at) => ({
    id: `${one.name}-${at}`,
    name: option.label || option.value,
    about: "",
    on:
      option.value === set ||
      option.key === set ||
      Boolean(start?.strings?.includes(option.value)),
  }));
  const range = one.range
    ? `${said(one.range.min)} to ${said(one.range.max)}, starts at ${said(set as number)}.`
    : "";
  const free =
    /^text/.test(one.widget) && !one.description ? "Your own words." : "";
  return {
    id: one.id ?? one.name,
    name: one.label?.trim() || one.name,
    one: one.widget === "select",
    about: [one.description?.trim(), range || free].filter(Boolean).join(" "),
    options:
      one.widget === "switch"
        ? [
            {
              id: `${one.name}-on`,
              name: set ? "On" : "Off",
              on: Boolean(set),
              about: "",
            },
          ]
        : options,
  };
}

const NEUTRAL: Record<string, number> = {
  "Top K": 0,
  "Top A": 0,
  "Min P": 0,
  "Repetition penalty": 1,
  "Frequency penalty": 0,
  "Presence penalty": 0,
};

function settingsOf(work: WorkDetail): PresetView["settings"] {
  const content = element(work, "sampler_settings")?.content as
    | { settings?: PresetSetting[] }
    | undefined;
  const listed = (content?.settings ?? []).flatMap((one) => {
    const value = one.value?.number;
    const slot = nameSlot(one.name);
    if (value === undefined || value === null) return [];
    if (NEUTRAL[slot.name] === value || slot.rank === "unrecognised") return [];
    return [{ name: slot.name, value: said(value) }];
  });
  const effort = (
    element(work, "completion_settings")?.content as
      | { settings?: PresetSetting[] }
      | undefined
  )?.settings?.find((one) => /^reasoning_?effort$/i.test(one.name))?.value
    ?.text;
  if (effort && effort !== "auto")
    listed.push({
      name: "Reasoning effort",
      value: `${effort[0].toUpperCase()}${effort.slice(1)}`,
    });
  return listed;
}

const DRAWS = /<(div|details|table|section|span|font|style)\b/i;

function scriptEntry(one: Script, at: number): LoreEntry {
  const name = tidy(one.name) || `Script ${at + 1}`;
  return {
    id: one.id ?? `script-${at}`,
    name,
    chapter: "Regex scripts",
    keys: [],
    on: one.enabled,
    always: false,
    tokens: 0,
    text: "",
    script: one,
    gist: !one.replace.trim()
      ? "Removes the text it finds."
      : DRAWS.test(one.replace)
        ? "Turns the text it finds into a styled panel."
        : "Replaces the text it finds.",
  };
}

const manual = (text: string) =>
  text
    .replace(COMMENT, "$1")
    .replace(/\{\{\s*trim\s*\}\}/gi, "")
    .replace(/^\s*[═─━=]{5,}\s*$/gm, "")
    .trim();

// an option that only sets a variable says nothing itself, but the instructions often do
function explain(choices: Choice[], guide: Guide[]) {
  const lines = guide.flatMap((one) => one.text.split("\n"));
  for (const choice of choices)
    for (const option of choice.options) {
      if (option.about) continue;
      const at = lines.findIndex((line) => {
        const said = plain(tidy(line)).replace(/^>?\s*(option\s*:)?\s*/i, "");
        return said.toLowerCase() === option.name.toLowerCase();
      });
      if (at < 0) continue;
      const after = lines.slice(at + 1, at + 7);
      const end = after.findIndex((line) => !line.trim());
      option.about = after
        .slice(0, end < 0 ? undefined : end)
        .filter((line) => !/^\s*(default|requires)\s*:/i.test(line))
        .map(plain)
        .join(" ");
    }
}

// elements without a role are the ones a creator added to the page themselves
function addedTo(work: WorkDetail, name: string): Guide[] {
  return work.blocks.flatMap((block) =>
    block.hidden
      ? []
      : block.elements.flatMap((one) => {
          if (one.role || one.isEmpty) return [];
          const { links = [], text = "" } = one.content as {
            links?: { label: string; note?: string; url: string }[];
            text?: string;
          };
          const title = tidy(block.title);
          if (text.trim()) return [{ title, text: fill(text, name) }];
          const listed = links.map(({ label, note, url }) =>
            [`- [${label || url}](${url})`, note].filter(Boolean).join("  \n"),
          );
          return listed.length
            ? [{ title, text: listed.join("\n"), links: true }]
            : [];
        }),
  );
}

export function presetView(work: WorkDetail): PresetView {
  const name = shortName(work.name);
  const shelves = shelvesOf(work);
  const written = notesOf(work, name);
  const lore: LoreEntry[] = [];
  const choices: Choice[] = [];
  const steady: PresetView["steady"] = [];
  const loose: Option[] = [];
  const guide: Guide[] =
    written.length > 20 ? [{ title: "", text: written }] : [];
  for (const shelf of shelves) {
    for (const one of shelf.items) {
      lore.push({ ...one.entry, chapter: shelf.name });
      if (README.test(one.raw) && one.entry.text)
        guide.push({
          title: manualName(one.raw),
          text: manual(one.entry.text),
        });
    }
    const { choices: found, rest } = split(shelf);
    for (const one of found)
      if (!one.name) loose.push(...one.options);
      else if (choices.some((other) => other.name === one.name))
        choices.push({ ...one, name: `${one.name} extras` });
      else choices.push(one);
    const kept = rest.filter(
      ({ entry }) =>
        entry.on && (entry.hidden || (entry.gist && reads(entry.text))),
    );
    if (!kept.length) continue;
    const chapter = found.some((one) => one.one) ? "" : shelf.name;
    const ids = kept.map((one) => one.entry.id);
    const same = steady.find((one) => one.name === chapter);
    if (same) same.ids.push(...ids);
    else steady.push({ name: chapter, ids });
  }
  guide.push(...addedTo(work, name));
  explain(choices, guide);
  if (loose.length)
    choices.push({
      id: "extras",
      name: choices.length ? "Extras" : "Optional",
      one: false,
      about: "",
      options: loose,
    });
  const asked = element(work, "prompt_variables")?.content as
    | { variables?: PresetVariable[] }
    | undefined;
  const unnamed = steady.findIndex((one) => !one.name);
  const most = Math.max(...steady.map((one) => one.ids.length));
  const rest =
    unnamed === 0 || steady[unnamed]?.ids.length === most ? "Main" : "Other";
  const code = scripts(work).filter((one) => one.find);
  const listed = [
    ...lore.map((one) => ({ ...one, chapter: one.chapter || rest })),
    ...code.map(scriptEntry),
  ];
  return {
    short: name,
    called: code.length
      ? { one: "prompt", many: "prompts and scripts" }
      : { one: "prompt", many: "prompts" },
    premise: premiseOf(work, name),
    lines: [],
    lore: listed,
    prompts: lore.length,
    drawable: mightDraw(
      lore.map((one) => one.text),
      code,
    ),
    captions: captionsOf(work),
    notes: written,
    guide,
    choices: [...(asked?.variables ?? []).map(askedOf), ...choices],
    steady: steady.map((one) => ({ ...one, name: one.name || rest })),
    settings: settingsOf(work),
    tokens: lore.reduce((sum, one) => sum + (one.on ? one.tokens : 0), 0),
  };
}
