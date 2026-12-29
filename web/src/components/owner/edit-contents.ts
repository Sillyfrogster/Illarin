import type { WorkDetail } from "@/lib/api/query";
import { drawsGuide } from "@/lib/page-theme";
import { guideOf } from "@/lib/page-view";
import type { Owner } from "./owner-context";

export const OWN = "own";

export type Tool = {
  title: string;
  parts: string[];
  beside?: string[];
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
const LOOKS: Tool = {
  title: "looks",
  parts: ["looks"],
  beside: ["greetings", "description", "personality", "scenario"],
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
  looks: LOOKS,
  notes: NOTES,
  options: {
    title: "options",
    parts: ["prompt_variables", "prompt_fragments"],
  },
  people: { title: "characters", parts: ["pack_items"] },
  prompts: PROMPTS,
  regex: SCRIPTS,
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

export const partNames = (work: WorkDetail) =>
  Object.fromEntries(
    Object.entries(work.parts).map(([role, { label }]) => [role, label]),
  );

export const heldBy = (work: WorkDetail): string[] => [
  ...Object.keys(work.parts).filter((role) => !work.parts[role].fromFile),
  ...(drawsGuide(work.type) && guideOf(work).length ? [OWN] : []),
];

type PartEditor = { title: string; start: (item?: string) => void };

// options made of prompts to switch on and off are edited as prompts
export function editorOf(
  owner: Owner | null,
  tool?: Tool,
): PartEditor | undefined {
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

export type Missing = Tool & {
  // the parts the work has no place for yet
  add: string[];
};

const OFFERS: Tool[] = [
  { ...ENTRIES, title: "lorebook" },
  { ...PICTURES, parts: ["gallery"] },
  { title: "expressions", parts: ["expressions"] },
  LOOKS,
  {
    title: "system prompt",
    parts: ["system_prompt", "post_history_instructions"],
  },
  { title: "options", parts: ["prompt_variables"] },
  SCRIPTS,
  SETTINGS,
  NOTES,
];

// an extension's page is its README, which has no notes beside it
export function missingFrom(work: WorkDetail): Missing[] {
  return OFFERS.flatMap((tool) => {
    if (work.type === "extension" && tool === NOTES) return [];
    if (tool === LOOKS && !work.media.some((one) => one.isCover)) return [];
    const own = tool.parts.flatMap((role) => work.parts[role] ?? []);
    if (own.length)
      return own.every((one) => one.isEmpty) ? [{ ...tool, add: [] }] : [];
    const add = tool.parts.filter((role) => work.missingParts?.includes(role));
    return add.length ? [{ ...tool, add }] : [];
  });
}
