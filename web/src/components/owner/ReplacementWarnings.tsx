import type { ReplacementPreview } from "@/lib/api/query";
import { replacementSubjectLabel } from "@/lib/replacement-subject";
import { previewConflicts } from "@/lib/work-publish";

export function ReplacementWarnings({
  preview,
}: {
  preview: Pick<
    ReplacementPreview,
    "conflicts" | "missingWording" | "privatePrompts"
  >;
}) {
  const conflicts = previewConflicts(preview);
  const missingWording = preview.missingWording ?? [];
  return (
    <>
      {preview.privatePrompts > 0 ? (
        <p className="rounded-control bg-accent-wash p-3 text-meta text-ink">
          This file has {preview.privatePrompts} private prompt
          {preview.privatePrompts === 1 ? "" : "s"}. Once you publish, this
          preset can only be sent to a linked app, and anyone who sends it can
          read {preview.privatePrompts === 1 ? "that prompt" : "them"} there.
        </p>
      ) : null}
      {missingWording.length > 0 ? (
        <p className="rounded-control bg-stop-wash p-3 text-meta text-ink">
          This file does not include the wording for:{" "}
          {missingWording.join(", ")}. Illarin keeps{" "}
          {missingWording.length === 1 ? "that prompt" : "those prompts"}{" "}
          private and empty.
        </p>
      ) : null}
      {conflicts.length > 0 ? (
        <p className="rounded-control bg-stop-wash p-3 text-meta text-ink">
          This file replaces your unpublished changes:{" "}
          {conflicts.map(replacementSubjectLabel).join(", ")}.
        </p>
      ) : null}
    </>
  );
}
