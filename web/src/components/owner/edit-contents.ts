import type { ElementType, WorkDetail } from "@/lib/api/query";
import type { Owner } from "./owner-context";

export const OWN = "own";

export type Tool = {
  title: string;
  parts: string[];
};

const ENTRIES: Tool = { title: "entries", parts: ["lorebook_entries"] };
const PROMPTS: Tool = { title: "prompts", parts: ["prompt_fragments"] };
const SCRIPTS: Tool = { title: "scripts", parts: ["regex_scripts"] };
const CODE: Tool = { title: "code", parts: ["stylesheets"] };
const NOTES: Tool = { title: "notes", parts: ["creator_notes"] };
const PICTURES: Tool = {
  title: "pictures",
  parts: ["gallery", "expressions"],
};
const SETTINGS: Tool = {
  title: "settings",
  parts: [
    "sampler_settings",
    "completion_settings",
    "advanced_settings",
    "prompt_nudges",
  ],
};
const CHARACTER: Tool = {
  title: "character",
  parts: [
    "description",
    "personality",
    "scenario",
    "system_prompt",
    "post_history_instructions",
    "example_dialogue",
    "creator_notes",
  ],
};

// sections the site or the app fills in are left out
export const TOOLS: Record<string, Tool> = {
  card: CHARACTER,
  chat: ENTRIES,
  code: CODE,
  colors: { title: "colors", parts: ["theme_tokens"] },
  details: { title: "details", parts: ["theme_controls"] },
  entries: ENTRIES,
  gallery: PICTURES,
  greetings: { title: "greetings", parts: ["greetings", "group_greetings"] },
  guide: { title: "guide", parts: ["creator_notes", OWN] },
  lorebook: ENTRIES,
  notes: NOTES,
  options: {
    title: "options",
    parts: ["prompt_variables", "prompt_fragments"],
  },
  people: { title: "characters", parts: ["pack_items"] },
  prompts: PROMPTS,
  reply: SCRIPTS,
  scripts: SCRIPTS,
  settings: SETTINGS,
  what: { title: "introduction", parts: [OWN] },
  world: ENTRIES,
};

// a pack's Loom items are only read here, so they open nothing
export function toolOf(
  type: WorkDetail["type"],
  script: boolean,
): Tool | undefined {
  if (type === "pack") return undefined;
  if (type === "theme") return CODE;
  if (type === "preset") return script ? SCRIPTS : PROMPTS;
  return ENTRIES;
}

export const heldBy = (work: WorkDetail): string[] =>
  work.blocks.flatMap((block) =>
    block.elements.filter((one) => !one.fromFile).map((one) => one.role || OWN),
  );

// options made of prompts to switch on and off are edited as prompts
export function editorOf(owner: Owner | null, tool?: Tool) {
  if (!owner || !tool) return;
  const { addMissing, held, missing, openEditor } = owner;
  const real =
    tool === TOOLS.options && !held.includes("prompt_variables")
      ? PROMPTS
      : tool;
  const { title } = real;
  if (real.parts.some((one) => held.includes(one)))
    return { title, start: (item?: string) => openEditor(real, item) };
  const absent = missing.find((one) => one.parts[0] === real.parts[0]);
  return absent && { title, start: () => addMissing(absent) };
}

type Offer = Tool & { add: string; type: ElementType };
export type Missing = Tool & {
  // set when the work has no place for it yet
  add?: { definition: string; type: ElementType };
};

const OFFERS: Offer[] = [
  { ...ENTRIES, title: "lorebook", add: "lorebook", type: "entry_table" },
  { ...PICTURES, parts: ["gallery"], add: "gallery", type: "image_set" },
  {
    title: "expressions",
    parts: ["expressions"],
    add: "expressions",
    type: "image_set",
  },
  {
    title: "system prompt",
    parts: ["system_prompt", "post_history_instructions"],
    add: "model_instructions",
    type: "prose",
  },
  {
    title: "options",
    parts: ["prompt_variables"],
    add: "variables",
    type: "variable_schema",
  },
  { ...SCRIPTS, add: "scripts", type: "script_list" },
  { ...SETTINGS, add: "settings", type: "setting_group" },
  { ...NOTES, add: "author_notes", type: "prose" },
];

// an extension's page is its README, which has no notes beside it
export function missingFrom(work: WorkDetail): Missing[] {
  const held = work.blocks.flatMap((one) => one.elements);
  const offered = new Set(work.addableBlocks?.map((one) => one.definition));
  return OFFERS.flatMap(({ add, type, ...tool }) => {
    if (work.type === "extension" && add === "author_notes") return [];
    const own = held.filter((one) => one.role && tool.parts.includes(one.role));
    if (own.length) return own.every((one) => one.isEmpty) ? [tool] : [];
    return offered.has(add)
      ? [{ ...tool, add: { definition: add, type } }]
      : [];
  });
}
