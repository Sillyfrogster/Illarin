"use client";

import { UserRound } from "lucide-react";
import { useOwner } from "@/components/owner/owner-context";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { LumiaRecord } from "@/lib/api/query";
import {
  NameField,
  NumberField,
  RemoveButton,
  Sheet,
  TextField,
} from "./fields";
import type { FormProps } from "./ItemForm";
import { AddPictures, usePictures } from "./use-pictures";

const PRONOUNS = [
  { value: "0", label: "She / her" },
  { value: "1", label: "He / him" },
  { value: "2", label: "They / them" },
] as const;

const TEXTS = [
  { key: "lumiaDefinition", label: "Description" },
  { key: "lumiaPersonality", label: "Personality" },
  { key: "lumiaBehavior", label: "Behavior" },
] as const;

export function PersonForm({
  fresh,
  item,
  onChange,
  onRemove,
}: FormProps<LumiaRecord>) {
  const { work } = useOwner();
  const { add, adding, thumb } = usePictures("pack_item", ([avatarUrl]) =>
    onChange({ avatarUrl }),
  );
  const face = item.avatarUrl
    ? (thumb(item.avatarUrl) ??
      (/^https:/.test(item.avatarUrl) ? item.avatarUrl : undefined))
    : undefined;
  return (
    <Sheet
      aside={
        <>
          <div className="grid justify-items-start gap-3">
            <span className="grid size-32 place-items-center overflow-hidden rounded-(--radius-card) bg-media text-on-media">
              {face ? (
                // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                <img alt="" className="size-full object-cover" src={face} />
              ) : (
                <UserRound aria-hidden="true" className="size-9 opacity-60" />
              )}
            </span>
            <div className="flex gap-1">
              <AddPictures adding={adding} onFiles={add}>
                {face ? "Change picture" : "Add picture"}
              </AddPictures>
              {item.avatarUrl ? (
                <Button
                  onClick={() => onChange({ avatarUrl: undefined })}
                  variant="ghost"
                >
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
          <Field label="Pronouns">
            <Select
              onValueChange={(next) =>
                onChange({
                  genderIdentity: Number(next) as LumiaRecord["genderIdentity"],
                })
              }
              options={PRONOUNS}
              value={`${item.genderIdentity}` as "0" | "1" | "2"}
            />
          </Field>
          <Field label="Made by">
            <Input
              onChange={(event) => onChange({ authorName: event.target.value })}
              placeholder={work.creator}
              value={item.authorName}
            />
          </Field>
          <NumberField
            label="Version"
            min={1}
            onChange={(version) => onChange({ version: version ?? 1 })}
            value={item.version}
          />
          <RemoveButton onClick={onRemove}>Remove character</RemoveButton>
        </>
      }
    >
      <NameField
        fresh={fresh}
        onChange={(lumiaName) => onChange({ lumiaName })}
        value={item.lumiaName}
      />
      <div className="mt-7 grid gap-8">
        {TEXTS.map(({ key, label }) => (
          <div key={key}>
            <h3 className="mb-1 text-article font-semibold text-ink">
              {label}
            </h3>
            <TextField
              aria-label={label}
              onText={(text) => onChange({ [key]: text })}
              placeholder="Write it here"
              value={item[key]}
            />
          </div>
        ))}
      </div>
    </Sheet>
  );
}
