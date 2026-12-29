"use client";

import { useOwner } from "@/components/owner/owner-context";
import {
  type EditPart,
  NOTES,
  type PartContent,
} from "@/components/owner/save-part";
import { DialogueForm } from "./DialogueForm";
import { ExpressionsForm } from "./ExpressionsForm";
import { WrittenField } from "./fields";
import { GalleryForm } from "./GalleryForm";
import { FactsForm, LinksForm } from "./LinksForm";
import { SettingsForm } from "./SettingsForm";
import { useNotePictures } from "./use-pictures";

const ASKS: Record<string, string> = {
  creator_notes: "What people should know before they use it",
  description: "Who the character is",
  personality: "How the character acts",
  post_history_instructions: "What the AI is told after the chat so far",
  scenario: "Where the chat starts",
  system_prompt: "What the AI is told before anything else",
};

export type PartFormProps<T> = {
  content: T;
  onChange: (content: T, key: string) => void;
};

// only notes and added text can hold pictures, since apps read the rest as plain Markdown
export function PartForm({
  onChange,
  part: { content, id, name },
}: {
  onChange: (content: PartContent, key: string) => void;
  part: EditPart;
}) {
  const { setArriving } = useOwner();
  const pictures = useNotePictures();
  const onPage = id === NOTES || !(id in ASKS);
  return (
    <>
      <h2 className="dress-name mb-6 text-[calc(clamp(1.75rem,3vw,2.5rem)*var(--dress-size))] leading-[1.1] tracking-[-0.02em]">
        {name}
      </h2>
      {"text" in content ? (
        <div className="max-w-[46rem]">
          <WrittenField
            counted={!onPage}
            key={id}
            kit={onPage ? "page" : "file"}
            label={name}
            onBusy={setArriving}
            pictures={onPage ? pictures : undefined}
            onText={(text) => onChange({ text }, "text")}
            placeholder={ASKS[id] ?? "Write it here"}
            value={content.text}
          />
        </div>
      ) : "turns" in content ? (
        <DialogueForm content={content} onChange={onChange} />
      ) : "images" in content ? (
        id === "gallery" ? (
          <GalleryForm content={content} onChange={onChange} />
        ) : (
          <ExpressionsForm content={content} onChange={onChange} />
        )
      ) : "settings" in content ? (
        <SettingsForm content={content} onChange={onChange} />
      ) : "links" in content ? (
        <LinksForm content={content} onChange={onChange} />
      ) : "fields" in content ? (
        <FactsForm content={content} onChange={onChange} />
      ) : null}
    </>
  );
}
