"use client";

import {
  type EditPart,
  NOTES,
  type PartContent,
} from "@/components/owner/save-part";
import { DialogueForm } from "./DialogueForm";
import { TextField } from "./fields";
import { FactsForm, LinksForm } from "./LinksForm";
import { PicturesForm } from "./PicturesForm";
import { SettingsForm } from "./SettingsForm";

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

export function PartForm({
  onChange,
  part: { content, id, name },
}: {
  onChange: (content: PartContent, key: string) => void;
  part: EditPart;
}) {
  return (
    <>
      <h2 className="dress-name mb-6 text-[calc(clamp(1.75rem,3vw,2.5rem)*var(--dress-size))] leading-[1.1] tracking-[-0.02em]">
        {name}
      </h2>
      {"text" in content ? (
        <div className="max-w-[46rem]">
          <TextField
            aria-label={name}
            counted={id !== NOTES && id in ASKS}
            formatted
            onText={(text) => onChange({ text }, "text")}
            placeholder={ASKS[id] ?? "Write it here"}
            value={content.text}
          />
        </div>
      ) : "turns" in content ? (
        <DialogueForm content={content} onChange={onChange} />
      ) : "images" in content ? (
        <PicturesForm
          content={content}
          downloads={id === "gallery"}
          onChange={onChange}
          role={id === "expressions" ? "expression" : "gallery"}
        />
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
