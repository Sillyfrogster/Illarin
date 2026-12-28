import { saveWorkPart, type WorkDetail, type WorkPart } from "@/lib/api/query";
import type { Candidate } from "@/lib/drafted-changes";
import { guideOf } from "@/lib/page-view";
import { tidy } from "@/lib/work-view";
import { OWN, type Tool } from "./edit-contents";

export type PartContent = WorkPart["content"];

export const NOTES = "creator_notes";

const EMPTY_NOTES: PartContent = { text: "" };

// the creator's own writing on the page goes by its id, and everything in the file by its role
export function partIn(work: WorkDetail, part: string): PartContent | null {
  const guide = guideOf(work).find((one) => one.id === part);
  if (guide) return { text: guide.text };
  return work.parts[part]?.content ?? null;
}

export type EditPart = { id: string; name: string; content: PartContent };

export function partsIn(work: WorkDetail, { parts }: Tool): EditPart[] {
  return parts.flatMap((part): EditPart[] => {
    if (part === OWN)
      return guideOf(work).map(({ id, text, title }) => ({
        id,
        name: tidy(title),
        content: { text },
      }));
    const held = work.parts[part];
    const content = held
      ? !held.fromFile && held.content
      : part === NOTES && EMPTY_NOTES;
    return content
      ? [{ id: part, name: part === NOTES ? "Notes" : held.label, content }]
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
    content,
    makePromptsPublic: reveals || undefined,
  });
}
