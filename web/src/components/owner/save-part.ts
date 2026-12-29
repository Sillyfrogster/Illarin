import { saveWorkPart, type WorkDetail, type WorkPart } from "@/lib/api/query";
import type { Candidate } from "@/lib/drafted-changes";
import type { LooksContent } from "@/lib/item-list";
import { guideOf } from "@/lib/page-view";
import { tidy } from "@/lib/work-view";
import { OWN, type Tool } from "./edit-contents";

export type PartContent = WorkPart["content"] | LooksContent;

export const NOTES = "creator_notes";
const LOOKS = "looks";

const EMPTY_NOTES: PartContent = { text: "" };

const editable = (role: string, content: WorkPart["content"]): PartContent =>
  role === LOOKS && "images" in content ? { looks: content.images } : content;

// the creator's own writing on the page goes by its id, and everything in the file by its role
export function partIn(work: WorkDetail, part: string): PartContent | null {
  const guide = guideOf(work).find((one) => one.id === part);
  if (guide) return { text: guide.text };
  const held = work.parts[part];
  return held ? editable(part, held.content) : null;
}

// parts marked beside never show in the list
export type EditPart = {
  beside?: boolean;
  content: PartContent;
  id: string;
  name: string;
};

export function partsIn(
  work: WorkDetail,
  { beside = [], parts }: Tool,
): EditPart[] {
  return [...parts, ...beside].flatMap((part): EditPart[] => {
    if (part === OWN)
      return guideOf(work).map(({ id, text, title }) => ({
        id,
        name: tidy(title),
        content: { text },
      }));
    const held = work.parts[part];
    const content = held
      ? !held.fromFile && editable(part, held.content)
      : part === NOTES && EMPTY_NOTES;
    return content
      ? [
          {
            beside: beside.includes(part),
            content,
            id: part,
            name: part === NOTES ? "Notes" : held.label,
          },
        ]
      : [];
  });
}

// null when this kind of file has no place for notes
export function notesIn(work: WorkDetail): string | null {
  const notes = partIn(work, NOTES);
  return notes && ((notes as { text?: string }).text ?? "");
}

export async function savePart(
  candidate: Candidate,
  work: WorkDetail,
  role: string,
  content: PartContent,
  reveals = false,
) {
  await saveWorkPart(candidate, work.id, role, {
    content: "looks" in content ? { images: content.looks } : content,
    makePromptsPublic: reveals || undefined,
  });
}
