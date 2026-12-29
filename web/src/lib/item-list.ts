import type {
  ColorSetContent,
  EntryTableContent,
  ImageSetContent,
  LorebookEntry,
  LumiaRecord,
  PresetVariable,
  PromptFragment,
  PromptListContent,
  RecordListContent,
  RegexScript,
  ScriptListContent,
  StylesheetSetContent,
  TextSetContent,
  ThemeColorMode,
  ThemeStylesheet,
  VariableSchemaContent,
} from "@/lib/api/query";
import { isRuled, itemName, tidy } from "./work-view";

type Text = TextSetContent["texts"][number];
export type LookItem = ImageSetContent["images"][number];
export type LooksContent = { looks: LookItem[] };
type Sectioned = EntryTableContent | PromptListContent;
export type ListContent =
  | Sectioned
  | ColorSetContent
  | LooksContent
  | RecordListContent
  | ScriptListContent
  | StylesheetSetContent
  | TextSetContent
  | VariableSchemaContent;
export type Item =
  | LookItem
  | LorebookEntry
  | LumiaRecord
  | PresetVariable
  | PromptFragment
  | RegexScript
  | Text
  | ThemeColorMode
  | ThemeStylesheet;

// a preset from Lumiverse keeps headings apart from prompts, so those have a group and no item
export type Node = {
  id: string;
  item?: Item;
  group?: { id?: string; name: string };
};

const isEntries = (content: object): content is EntryTableContent =>
  "entries" in content;
const isPrompts = (content: object): content is PromptListContent =>
  "fragments" in content;
const isSheets = (content: object): content is StylesheetSetContent =>
  "stylesheets" in content || "global" in content;

const PLAIN = [
  "texts",
  "scripts",
  "variables",
  "records",
  "modes",
  "looks",
] as const;
const plainKey = (content: object) => PLAIN.find((key) => key in content);

// the stylesheet every theme has, which can't be moved, named or removed
export const MAIN = "main";

export const hasSections = (content: object): content is Sectioned =>
  isEntries(content) || isPrompts(content);
export const isList = (content: object): content is ListContent =>
  hasSections(content) || isSheets(content) || plainKey(content) !== undefined;

// some items have no id in the file, so one is remembered while they are edited
const given = new WeakMap<object, string>();
function idOf(item: Item): string {
  const own = "id" in item ? item.id : undefined;
  const id = own ?? given.get(item) ?? crypto.randomUUID();
  if (!own) given.set(item, id);
  return id;
}

export const isHeading = ({ group, item }: Node) =>
  Boolean(group) ||
  (item !== undefined &&
    ("keys" in item || "enabled" in item) &&
    "text" in item &&
    !item.text.trim() &&
    !("marker" in item && item.marker) &&
    !("private" in item && item.private) &&
    isRuled(item));

function itemsOf(content: Exclude<ListContent, PromptListContent>): Item[] {
  const key = isEntries(content) ? "entries" : plainKey(content);
  return key ? ((content as unknown as Record<string, Item[]>)[key] ?? []) : [];
}

// a group without prompts keeps its place before the next one that has some
export function nodesOf(content: ListContent): Node[] {
  if (isSheets(content))
    return [
      { id: MAIN, item: { css: content.global, enabled: true, name: "" } },
      ...(content.stylesheets ?? []).map((item) => ({ id: idOf(item), item })),
    ];
  if (!isPrompts(content))
    return itemsOf(content).map((item) => ({ id: idOf(item), item }));
  const groups = [...(content.groups ?? [])];
  const nodes: Node[] = [];
  const seen = new Set<string>();
  const start = (group: { id?: string; name: string }, at: number) => {
    const id = group.id ?? "";
    nodes.push({ id: !id || seen.has(id) ? `${id}:${at}` : id, group });
    seen.add(id);
  };
  let now: string | undefined;
  (content.fragments ?? []).forEach((item, at) => {
    if (item.groupId !== now) {
      now = item.groupId;
      while (now && !seen.has(now) && groups.length) {
        const next = groups.shift();
        if (next) start(next, at);
      }
      if (nodes.at(-1)?.group?.id !== now || !now)
        start(
          content.groups?.find((one) => one.id === now) ?? { name: "" },
          at,
        );
    }
    nodes.push({ id: idOf(item), item });
  });
  for (const group of groups)
    if (!seen.has(group.id ?? "")) start(group, nodes.length);
  return nodes;
}

export function contentOf(nodes: Node[], content: ListContent): ListContent {
  if (isSheets(content)) {
    const sheets = nodes.filter((one) => one.id !== MAIN);
    const main = nodes.find((one) => one.id === MAIN)?.item as ThemeStylesheet;
    return {
      ...content,
      global: main?.css ?? content.global,
      stylesheets: sheets.map(({ item }) => item as ThemeStylesheet),
    };
  }
  if (!isPrompts(content)) {
    const key = isEntries(content) ? "entries" : plainKey(content);
    return {
      ...content,
      [key as string]: nodes.flatMap(({ item }) => item ?? []),
    } as ListContent;
  }
  const groups = new Map<string, { id?: string; name: string }>();
  const fragments: PromptFragment[] = [];
  let now: string | undefined;
  for (const { group, item } of nodes) {
    if (group) {
      now = group.id;
      if (group.id && !groups.has(group.id)) groups.set(group.id, group);
    } else if (item) {
      const one = item as PromptFragment;
      fragments.push(one.groupId === now ? one : { ...one, groupId: now });
    }
  }
  return { fragments, groups: [...groups.values()] };
}

const names = new WeakMap<object, string>();

const start = (text: string) =>
  text
    .replace(/[*_#>`]/g, "")
    .trim()
    .split("\n")[0]
    .slice(0, 70);

function named(item: Item): string {
  if ("css" in item) return item.name.trim();
  if ("mediaId" in item) return item.name?.trim() ?? "";
  if ("lumiaName" in item) return item.lumiaName.trim();
  if ("widget" in item) return item.label?.trim() || item.name.trim();
  if ("find" in item) return item.name?.trim() || item.find.trim();
  if ("colors" in item) return item.name?.trim() ?? "";
  if ("keys" in item || "enabled" in item) return itemName(item);
  return item.name?.trim() || start(item.text);
}

export function nameOf({ group, item }: Node): string {
  if (group) return group.name.trim();
  if (!item) return "";
  const known = names.get(item);
  if (known !== undefined) return known;
  const name = named(item);
  names.set(item, name);
  return name;
}

// a heading reaches to the next one, so moving it takes its items along
function reach(nodes: Node[], from: number): number {
  if (!isHeading(nodes[from])) return from + 1;
  const whole = Boolean(nodes[from].group);
  const next = nodes.findIndex(
    (one, at) => at > from && (whole ? one.group : isHeading(one)),
  );
  return next < 0 ? nodes.length : next;
}

export function moved(nodes: Node[], id: string, after?: string): Node[] {
  const from = nodes.findIndex((one) => one.id === id);
  if (from < 0 || id === after) return nodes;
  const end = reach(nodes, from);
  const taken = nodes.slice(from, end);
  if (taken.some((one) => one.id === after)) return nodes;
  const rest = [...nodes.slice(0, from), ...nodes.slice(end)];
  let to = after ? rest.findIndex((one) => one.id === after) + 1 : 0;
  if (taken.length > 1 || isHeading(taken[0]))
    while (
      to < rest.length &&
      !(taken[0].group ? rest[to].group : isHeading(rest[to]))
    )
      to += 1;
  return [...rest.slice(0, to), ...taken, ...rest.slice(to)];
}

export function movedTo<T>(all: T[], from: number, to: number): T[] {
  const rest = all.filter((_, at) => at !== from);
  return [...rest.slice(0, to), all[from], ...rest.slice(to)];
}

export const without = (nodes: Node[], id: string) =>
  nodes.filter((one) => one.id !== id);

export function replaced(nodes: Node[], id: string, next: Partial<Node>) {
  return nodes.map((one) => (one.id === id ? { ...one, ...next } : one));
}

export function changed(node: Node, part: Partial<Item>): Node {
  const item = { ...node.item, ...part } as Item;
  given.set(item, node.id);
  return { ...node, item };
}

export function sectionOf(nodes: Node[], id: string): string | undefined {
  const at = nodes.findIndex((one) => one.id === id);
  for (let back = at - 1; back >= 0; back -= 1)
    if (isHeading(nodes[back])) return nodes[back].id;
  return undefined;
}

export function lastIn(nodes: Node[], section: string): string {
  const from = nodes.findIndex((one) => one.id === section);
  const next = nodes.findIndex((one, at) => at > from && isHeading(one));
  return nodes[(next < 0 ? nodes.length : next) - 1].id;
}

// a new item takes the order and place of the one it follows
export function freshItem(content: ListContent, beside?: Item): Node {
  const id = crypto.randomUUID();
  const item = blank(content, id, beside);
  given.set(item, id);
  return { id, item };
}

export const freshLook = (mediaId: string, name?: string): Node => {
  const id = crypto.randomUUID();
  return { id, item: { id, look: {}, mediaId, name } };
};

// a second set of colors starts with the names and values of the first
function blank(content: ListContent, id: string, beside?: Item): Item {
  if (isEntries(content)) {
    const near = beside as LorebookEntry | undefined;
    return {
      id,
      enabled: true,
      keys: [],
      order: near?.order ?? 100,
      position: near?.position,
      text: "",
    };
  }
  if (isPrompts(content)) {
    const near = beside as PromptFragment | undefined;
    return {
      id,
      enabled: true,
      placement: near?.marker ? undefined : near?.placement,
      role: "system",
      text: "",
    };
  }
  if (isSheets(content)) return { id, css: "", enabled: true, name: "" };
  if ("scripts" in content)
    return {
      id,
      affects: ["display"],
      enabled: true,
      find: "",
      flags: "g",
      replace: "",
      targets: ["model_output"],
    };
  if ("variables" in content) return { id, name: "", widget: "switch" };
  if ("records" in content)
    return {
      id,
      authorName: (beside as LumiaRecord | undefined)?.authorName ?? "",
      genderIdentity: 2,
      lumiaBehavior: "",
      lumiaDefinition: "",
      lumiaName: "",
      lumiaPersonality: "",
      version: 1,
    };
  if ("modes" in content)
    return {
      colors: ((beside as ThemeColorMode | undefined)?.colors ?? []).map(
        (one) => ({ ...one, id: crypto.randomUUID() }),
      ),
      name: "",
    };
  return { id, text: "" };
}

const ruled = (name: string) => `--- ${name} ---`;

export function freshHeading(content: Sectioned, grouped: boolean): Node {
  const id = crypto.randomUUID();
  if (grouped) return { id, group: { id, name: "" } };
  const name = ruled("New section");
  return {
    id,
    item: isEntries(content)
      ? { id, enabled: false, keys: [], name, order: 100, text: "" }
      : { id, enabled: false, name, role: "system", text: "" },
  };
}

export function renamed(node: Node, name: string): Partial<Node> {
  if (node.group) return { group: { ...node.group, name } };
  if (!node.item) return {};
  const raw = ("name" in node.item && node.item.name) || "";
  const now = tidy(raw);
  const next =
    now && raw.includes(now) ? raw.replace(now, () => name) : ruled(name);
  return { item: { ...node.item, name: next } };
}
