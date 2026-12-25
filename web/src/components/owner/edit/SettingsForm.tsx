"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  PresetSetting,
  SettingGroupContent,
  TypedValue,
} from "@/lib/api/query";
import { nameSlot } from "@/lib/preset-slots";
import { AVATARS, CHATS } from "@/lib/theme-view";
import type { PartFormProps } from "./PartForm";

const TYPES = [
  { value: "number", label: "Number" },
  { value: "boolean", label: "On or off" },
  { value: "text", label: "Text" },
  { value: "string_list", label: "List" },
] as const;

const BLANK: Record<PresetSetting["type"], TypedValue> = {
  boolean: { boolean: false },
  number: { number: 0 },
  string_list: { strings: [] },
  text: { text: "" },
};

// SillyTavern saves these choices as numbers
const NUMBERED: Record<string, string[]> = {
  avatar_style: AVATARS,
  chat_display: CHATS,
};

export function SettingsForm({
  content: { settings },
  onChange,
}: PartFormProps<SettingGroupContent>) {
  const [name, setName] = useState("");
  const [type, setType] = useState<PresetSetting["type"]>("number");
  const change = (at: number, value?: TypedValue) =>
    onChange(
      {
        settings: settings.map((one, other) =>
          other === at ? { ...one, value } : one,
        ),
      },
      `${at}`,
    );
  return (
    <>
      <ul className="m-0 grid list-none grid-cols-1 gap-x-12 gap-y-6 p-0 @3xl:grid-cols-2">
        {settings.map((one, at) => {
          const { name: label, note } = nameSlot(one.name);
          return (
            <li key={one.id ?? one.name}>
              <Field
                hint={note}
                label={label}
                trailing={
                  <Button
                    aria-label={`${one.value ? "Leave out" : "Set"} ${label}`}
                    className="h-auto text-meta"
                    onClick={() =>
                      change(at, one.value ? undefined : BLANK[one.type])
                    }
                    variant="link"
                  >
                    {one.value ? "Leave out" : "Set"}
                  </Button>
                }
              >
                {one.value ? (
                  <Value
                    label={label}
                    onChange={(value) => change(at, value)}
                    setting={one}
                    value={one.value}
                  />
                ) : (
                  <p className="text-ui text-mute">The app decides</p>
                )}
              </Field>
            </li>
          );
        })}
      </ul>
      <form
        className="mt-10 grid max-w-[34rem] grid-cols-[minmax(0,1fr)_8rem_auto] items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const own = name.trim();
          if (!own || settings.some((one) => one.name === own)) return;
          onChange(
            {
              settings: [...settings, { name: own, type, value: BLANK[type] }],
            },
            "add",
          );
          setName("");
        }}
      >
        <Field label="Another setting">
          <Input
            onChange={(event) => setName(event.target.value)}
            placeholder="The name the app gives it"
            spellCheck={false}
            value={name}
          />
        </Field>
        <Select
          aria-label="What it holds"
          onValueChange={setType}
          options={TYPES}
          value={type}
        />
        <Button aria-label="Add the setting" size="icon" type="submit">
          <Plus aria-hidden="true" />
        </Button>
      </form>
    </>
  );
}

function Value({
  label,
  onChange,
  setting: { choices, name, type },
  value,
}: {
  label: string;
  onChange: (value: TypedValue) => void;
  setting: PresetSetting;
  value: TypedValue;
}) {
  if (type === "boolean")
    return (
      <Switch
        checked={value.boolean ?? false}
        label={
          <>
            {value.boolean ? "On" : "Off"}
            <span className="sr-only"> {label}</span>
          </>
        }
        onCheckedChange={(boolean) => onChange({ boolean })}
      />
    );
  const numbered = NUMBERED[name];
  if (type === "number" && numbered)
    return (
      <Select
        onValueChange={(next) => onChange({ number: Number(next) })}
        options={numbered.map((one, at) => ({ value: `${at}`, label: one }))}
        value={`${value.number ?? 0}`}
      />
    );
  if (type === "number")
    return (
      <Input
        inputMode="decimal"
        onChange={(event) => {
          const number = event.target.valueAsNumber;
          if (!Number.isNaN(number)) onChange({ number });
        }}
        step="any"
        type="number"
        defaultValue={value.number ?? 0}
      />
    );
  if (type === "string_list")
    return (
      <Textarea
        defaultValue={(value.strings ?? []).join("\n")}
        onChange={(event) =>
          onChange({
            strings: event.target.value.split("\n").filter((one) => one.trim()),
          })
        }
        placeholder="One on each line"
      />
    );
  if (choices?.length)
    return (
      <Select
        onValueChange={(text) => onChange({ text })}
        options={choices.map((one) => ({ value: one, label: one }))}
        value={value.text ?? ""}
      />
    );
  return (
    <Input
      onChange={(event) => onChange({ text: event.target.value })}
      value={value.text ?? ""}
    />
  );
}
