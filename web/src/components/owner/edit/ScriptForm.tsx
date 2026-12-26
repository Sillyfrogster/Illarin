"use client";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { TagField } from "@/components/ui/tag-field";
import type { RegexScript } from "@/lib/api/query";
import {
  CodeField,
  NameField,
  NumberField,
  RemoveButton,
  Sheet,
} from "./fields";
import type { FormProps } from "./ItemForm";

const TARGETS = [
  { value: "model_output", label: "What the AI writes" },
  { value: "user_input", label: "What you write" },
  { value: "slash_command", label: "What a command writes" },
  { value: "lorebook", label: "Lorebook entries" },
  { value: "reasoning", label: "What the AI thinks" },
] as const;

const AFFECTS = [
  { value: "display", label: "What you see" },
  { value: "prompt", label: "What the AI is sent" },
  { value: "message", label: "The saved message" },
] as const;

const toggled = <T,>(all: T[], one: T, on: boolean) =>
  on
    ? [...all.filter((other) => other !== one), one]
    : all.filter((other) => other !== one);

type Affect = (typeof AFFECTS)[number]["value"];

// the saved message covers the other two
const changed = (all: Affect[], one: Affect, on: boolean): Affect[] =>
  on && one === "message"
    ? [one]
    : toggled(all, one, on).filter((other) => !on || other !== "message");

// a script whose pattern can't be read never runs
function wrong({ find, flags }: RegexScript): string | undefined {
  if (!find) return undefined;
  const [, inner = find, own = flags ?? ""] =
    find.match(/^\/([\s\S]+)\/([a-z]*)$/) ?? [];
  try {
    new RegExp(inner, own);
  } catch {
    return "The app can’t read this pattern, so the script won’t run.";
  }
}

export function ScriptForm({
  fresh,
  item,
  onChange,
  onRemove,
}: FormProps<RegexScript>) {
  const { affects = [], targets = [], trim = [] } = item;
  return (
    <Sheet
      aside={
        <>
          <fieldset className="grid">
            <legend className="text-ui font-medium text-ink">Runs on</legend>
            {TARGETS.map(({ label, value }) => (
              <Switch
                checked={targets.includes(value)}
                key={value}
                label={label}
                onCheckedChange={(on) =>
                  onChange({ targets: toggled(targets, value, on) })
                }
              />
            ))}
          </fieldset>
          <fieldset className="grid">
            <legend className="text-ui font-medium text-ink">Changes</legend>
            {AFFECTS.map(({ label, value }) => (
              <Switch
                checked={affects.includes(value)}
                key={value}
                label={label}
                onCheckedChange={(on) =>
                  onChange({ affects: changed(affects, value, on) })
                }
              />
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="From message"
              min={0}
              onChange={(minDepth) => onChange({ minDepth })}
              value={item.minDepth}
            />
            <NumberField
              label="To message"
              min={0}
              onChange={(maxDepth) => onChange({ maxDepth })}
              value={item.maxDepth}
            />
            <p className="col-span-2 -mt-1 text-meta text-mute">
              Counted from the newest, which is 0. Leave both empty for every
              message.
            </p>
          </div>
          <Switch
            checked={item.runOnEdit ?? false}
            label="Run again when a message is edited"
            onCheckedChange={(runOnEdit) => onChange({ runOnEdit })}
          />
          <RemoveButton onClick={onRemove}>Remove script</RemoveButton>
        </>
      }
    >
      <NameField
        fresh={fresh}
        onChange={(name) => onChange({ name: name || undefined })}
        value={item.name ?? ""}
      />
      <Segmented
        aria-label="When someone gets it"
        className="mt-5 w-full max-w-60"
        onValueChange={(next) => onChange({ enabled: next === "on" })}
        options={[
          { value: "on", label: "On" },
          { value: "off", label: "Off" },
        ]}
        value={item.enabled ? "on" : "off"}
      />
      <div className="mt-7 grid gap-6">
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
          <Field label="Finds" trouble={wrong(item)}>
            <CodeField
              onChange={(event) => onChange({ find: event.target.value })}
              value={item.find}
            />
          </Field>
          <Field label="Flags">
            <Input
              className="font-mono"
              onChange={(event) =>
                onChange({ flags: event.target.value || undefined })
              }
              spellCheck={false}
              value={item.flags ?? ""}
            />
          </Field>
        </div>
        <Field
          hint="Leave it empty to remove what it finds."
          label="Replaces it with"
        >
          <CodeField
            className="min-h-40"
            onChange={(event) => onChange({ replace: event.target.value })}
            value={item.replace}
          />
        </Field>
        <Field label="Cuts from what it finds">
          <TagField
            onAdd={(typed) => {
              if (typed && !trim.includes(typed))
                onChange({ trim: [...trim, typed] });
              return true;
            }}
            onRemove={(at) =>
              onChange({ trim: trim.filter((_, other) => other !== at) })
            }
            placeholder="Add text"
            tags={trim}
          />
        </Field>
      </div>
    </Sheet>
  );
}
