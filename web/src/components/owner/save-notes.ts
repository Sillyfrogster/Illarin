import { blockSaveRequest } from "@/app/(site)/a/[id]/[[...slug]]/workspace/save";
import { fetchWork, saveWorkBlock, type WorkDetail } from "@/lib/api/query";
import type { Candidate } from "@/lib/drafted-changes";

const NOTES = "creator_notes";

// null when this kind of file has no place for notes
export function notesIn(work: WorkDetail): string | null {
  for (const block of work.blocks)
    for (const one of block.elements)
      if (one.role === NOTES && one.type === "prose")
        return (one.content as { text?: string } | null)?.text ?? "";
  return null;
}

export async function saveNotes(
  candidate: Candidate,
  workId: string,
  text: string,
) {
  const work = await fetchWork(workId, undefined, true);
  const block = work?.blocks.find((one) =>
    one.elements.some((element) => element.role === NOTES),
  );
  if (!block) throw new Error("The notes could not be saved. Try again.");
  const elements = block.elements.map((element) =>
    element.role === NOTES
      ? ({
          ...element,
          content: { ...element.content, text },
        } as typeof element)
      : element,
  );
  await saveWorkBlock(
    candidate,
    workId,
    block.id,
    blockSaveRequest(block, { elements }),
  );
}
