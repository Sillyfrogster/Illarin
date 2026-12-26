"use client";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TagField } from "@/components/ui/tag-field";
import type { LorebookEntry } from "@/lib/api/query";
import {
  NameField,
  RemoveButton,
  type Section,
  SectionField,
  Sheet,
  TextField,
} from "./fields";

const PLACES = [
  { value: "", label: "Wherever the app puts it" },
  { value: "before_character", label: "Before the character" },
  { value: "after_character", label: "After the character" },
] as const;

export function EntryForm({
  fresh,
  item,
  onChange,
  onRemove,
  section,
}: {
  fresh: boolean;
  item: LorebookEntry;
  onChange: (part: Partial<LorebookEntry>) => void;
  onRemove: () => void;
  section: Section;
}) {
  const { recursion = {}, secondaryKeys = [] } = item;
  const when = !item.enabled ? "off" : item.constant ? "always" : "mentioned";
  return (
    <Sheet
      aside={
        <>
          <SectionField section={section} />
          <Field label="Place in the chat">
            <Select
              onValueChange={(place) =>
                onChange({ position: place || undefined })
              }
              options={PLACES}
              value={item.position ?? ""}
            />
          </Field>
          <Field hint="Lower numbers come first." label="Order">
            <Input
              inputMode="numeric"
              onChange={(event) =>
                onChange({ order: Math.round(Number(event.target.value)) || 0 })
              }
              type="number"
              value={item.order ?? 0}
            />
          </Field>
          {item.keys.length && when !== "always" ? (
            <Field label="Also needs one of">
              <Keywords
                onChange={(words) =>
                  onChange({
                    secondaryKeys: words,
                    selective:
                      words.length > 0 &&
                      (!secondaryKeys.length || item.selective),
                  })
                }
                words={secondaryKeys}
              />
            </Field>
          ) : null}
          <div className="grid gap-1">
            {item.keys.length && when !== "always" ? (
              <>
                {secondaryKeys.length ? (
                  <Switch
                    checked={item.selective ?? false}
                    label="Use the second keywords"
                    onCheckedChange={(selective) => onChange({ selective })}
                  />
                ) : null}
                <Switch
                  checked={item.caseSensitive ?? false}
                  label="Capital letters have to match"
                  onCheckedChange={(caseSensitive) =>
                    onChange({ caseSensitive })
                  }
                />
              </>
            ) : null}
            <Switch
              checked={!recursion.prevent}
              label="Can bring in other entries"
              onCheckedChange={(on) =>
                onChange({ recursion: { ...recursion, prevent: !on } })
              }
            />
            <Switch
              checked={!recursion.exclude}
              label="Other entries can bring it in"
              onCheckedChange={(on) =>
                onChange({ recursion: { ...recursion, exclude: !on } })
              }
            />
            <Switch
              checked={recursion.delayUntil ?? false}
              label="Only other entries bring it in"
              onCheckedChange={(delayUntil) =>
                onChange({ recursion: { ...recursion, delayUntil } })
              }
            />
          </div>
          <RemoveButton onClick={onRemove}>Remove entry</RemoveButton>
        </>
      }
    >
      <NameField
        fresh={fresh}
        onChange={(name) => onChange({ name: name || undefined })}
        value={item.name ?? ""}
      />
      <Segmented
        aria-label="When it goes into the chat"
        className="mt-5 w-full max-w-sm [&>[role=radio]]:min-w-0 [&>[role=radio]]:flex-auto"
        onValueChange={(next) =>
          onChange(
            next === "off"
              ? { enabled: false }
              : { constant: next === "always", enabled: true },
          )
        }
        options={[
          { value: "mentioned", label: "When mentioned" },
          { value: "always", label: "Always on" },
          { value: "off", label: "Off" },
        ]}
        value={when}
      />
      {when === "always" && !item.keys.length ? null : (
        <div className="mt-6 grid gap-5">
          <Field
            hint={
              when === "mentioned" && !item.keys.length
                ? "Without a keyword, nothing brings this entry in."
                : undefined
            }
            label="Keywords"
          >
            <Keywords
              onChange={(keys) => onChange({ keys })}
              words={item.keys}
            />
          </Field>
        </div>
      )}
      <div className="mt-6">
        <TextField
          aria-label="Text"
          onText={(text) => onChange({ text })}
          placeholder="What the AI should know"
          value={item.text}
        />
      </div>
    </Sheet>
  );
}

function Keywords({
  onChange,
  words,
}: {
  onChange: (words: string[]) => void;
  words: string[];
}) {
  return (
    <TagField
      onAdd={(typed) => {
        const next = typed.startsWith("/")
          ? [typed]
          : typed.split(",").map((one) => one.trim());
        const added = next.filter((one) => one && !words.includes(one));
        if (added.length) onChange([...words, ...added]);
        return true;
      }}
      onRemove={(at) => onChange(words.filter((_, other) => other !== at))}
      placeholder="Add a keyword"
      tags={words}
    />
  );
}
