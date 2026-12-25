"use client";

import type { TextSetContent } from "@/lib/api/query";
import { nameSlot } from "@/lib/preset-slots";
import { NameField, RemoveButton, TextField, WrittenField } from "./fields";
import type { FormProps } from "./ItemForm";

export function TextForm({
  called,
  fresh,
  item,
  keyed,
  onChange,
  onRemove,
}: FormProps<TextSetContent["texts"][number]> & {
  called: string;
  keyed: boolean;
}) {
  const slot = nameSlot(item.name ?? "");
  const named = called !== "greeting" || Boolean(item.name);
  return (
    <div className="max-w-[46rem]">
      {keyed ? (
        <>
          <h2 className="dress-name text-[calc(clamp(1.75rem,3vw,2.5rem)*var(--dress-size))] leading-[1.1] tracking-[-0.02em]">
            {slot.name}
          </h2>
          {slot.note ? <p className="mt-2 text-mute">{slot.note}</p> : null}
        </>
      ) : named ? (
        <NameField
          fresh={fresh}
          onChange={(name) => onChange({ name: name || undefined })}
          value={item.name ?? ""}
        />
      ) : null}
      <div className={named ? "mt-6" : undefined}>
        {keyed ? (
          <TextField
            aria-label="Text"
            onText={(text) => onChange({ text })}
            placeholder="Write it here"
            value={item.text}
          />
        ) : (
          <WrittenField
            autoFocus={fresh && !named}
            counted={!named}
            kit="file"
            label="Text"
            onText={(text) => onChange({ text })}
            placeholder={
              called === "greeting"
                ? "The first message of a new chat"
                : "Write it here"
            }
            value={item.text}
          />
        )}
      </div>
      {keyed ? null : (
        <div className="mt-8">
          <RemoveButton onClick={onRemove}>Remove {called}</RemoveButton>
        </div>
      )}
    </div>
  );
}
