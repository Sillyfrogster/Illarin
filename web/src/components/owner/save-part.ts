import {
  fetchWork,
  saveWorkBlock,
  type WorkDetail,
  type WorkElement,
} from "@/lib/api/query";
import type { Candidate } from "@/lib/drafted-changes";
import { tidy } from "@/lib/work-view";
import { OWN, type Tool } from "./edit-contents";

export type PartContent = WorkElement["content"];

export const NOTES = "creator_notes";

// a part the creator added has no role, so it goes by its id
const isPart = (one: WorkElement, part: string) =>
  one.role === part || one.id === part;

export function partIn(work: WorkDetail, role: string): PartContent | null {
  for (const block of work.blocks)
    for (const one of block.elements) if (isPart(one, role)) return one.content;
  return null;
}

const NAMES: Record<string, string> = {
  advanced_settings: "More settings",
  completion_settings: "Replies",
  creator_notes: "Notes",
  description: "Description",
  example_dialogue: "Example dialogue",
  expressions: "Expressions",
  gallery: "Pictures",
  greetings: "Greetings",
  group_greetings: "Group greetings",
  personality: "Personality",
  prompt_variables: "Options",
  post_history_instructions: "Post-history instructions",
  prompt_fragments: "Prompts",
  prompt_nudges: "Lines the app adds",
  sampler_settings: "Settings",
  scenario: "Scenario",
  system_prompt: "System prompt",
  theme_controls: "Details",
};

export type EditPart = { id: string; name: string; content: PartContent };

export function partsIn(work: WorkDetail, { parts }: Tool): EditPart[] {
  const held = work.blocks.flatMap((block) =>
    block.elements
      .filter((one) => !one.fromFile)
      .map((one) => ({
        id: one.role || one.id,
        name: (one.role && NAMES[one.role]) || tidy(block.title) || one.label,
        content: one.content,
        own: !one.role,
      })),
  );
  return parts.flatMap((part) =>
    held
      .filter((one) => (part === OWN ? one.own : one.id === part))
      .map(({ own, ...one }) => one),
  );
}

// null when this kind of file has no place for notes
export function notesIn(work: WorkDetail): string | null {
  const notes = partIn(work, NOTES);
  return notes && ((notes as { text?: string }).text ?? "");
}

const keepsPrivate = (content: PartContent) =>
  "fragments" in content && content.fragments.some((one) => one.private);

// the rest of the block is read again first, because only this part was edited here
export async function savePart(
  candidate: Candidate,
  workId: string,
  role: string,
  content: PartContent,
  reveals = false,
) {
  const work = await fetchWork(workId, undefined, true);
  const block = work?.blocks.find((one) =>
    one.elements.some((element) => isPart(element, role)),
  );
  if (!work || !block)
    throw new Error("Your changes weren’t saved. Try again.");
  const elements = block.elements.map((element) =>
    isPart(element, role) ? ({ ...element, content } as WorkElement) : element,
  );
  await saveWorkBlock(candidate, workId, block.id, {
    allowedApps: keepsPrivate(content)
      ? work.eligibleApps.map((app) => app.id)
      : undefined,
    elements: elements.map(
      ({ content, display, id, itemSize, role, slot, type }) => ({
        content,
        display,
        id,
        itemSize,
        role,
        slot,
        type,
      }),
    ),
    layout: block.layout,
    makePromptsPublic: reveals || undefined,
    title: block.titleIsDefault ? null : block.title,
    width: block.width,
  });
}
