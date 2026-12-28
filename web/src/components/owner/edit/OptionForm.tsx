"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { PresetVariable } from "@/lib/api/query";
import { NameField, NumberField, RemoveButton, Sheet } from "./fields";
import type { FormProps } from "./ItemForm";

const WIDGETS = [
  { value: "switch", label: "On or off" },
  { value: "select", label: "One of a list" },
  { value: "multiselect", label: "Any of a list" },
  { value: "number", label: "A number" },
  { value: "slider", label: "A slider" },
  { value: "range", label: "A range of numbers" },
  { value: "text", label: "A line of text" },
  { value: "textarea", label: "Longer text" },
] as const;

const LISTS = ["select", "multiselect"];
const COUNTS = ["number", "slider", "range"];

// Lumiverse's editor refuses what another kind of answer leaves behind
function asKind(item: PresetVariable, widget: PresetVariable["widget"]) {
  const limits =
    widget === "number" ? item.range : { min: 0, max: 100, ...item.range };
  return {
    widget,
    default: undefined,
    value: undefined,
    range: COUNTS.includes(widget) ? limits : undefined,
    options: LISTS.includes(widget) ? item.options : undefined,
    separator: widget === "multiselect" ? item.separator : undefined,
    rows: widget === "textarea" ? item.rows : undefined,
  };
}

export function OptionForm({
  fresh,
  item,
  onChange,
  onRemove,
}: FormProps<PresetVariable>) {
  const { options = [], range = {}, widget } = item;
  const listed = LISTS.includes(widget);
  const ranged = widget === "range";
  const counted = COUNTS.includes(widget);
  const low = range.min ?? 0;
  const [from = low, to = range.max ?? low] = item.default?.numbers ?? [];
  const option = (at: number, part: Partial<(typeof options)[number]>) =>
    onChange({
      options: options.map((one, other) =>
        other === at ? { ...one, ...part } : one,
      ),
    });
  return (
    <Sheet
      aside={
        <>
          <Field label="Kind of answer">
            <Select
              onValueChange={(next) => onChange(asKind(item, next))}
              options={WIDGETS}
              value={widget}
            />
          </Field>
          {counted ? (
            <div className="grid grid-cols-3 gap-3">
              <NumberField
                label="Lowest"
                onChange={(min) => onChange({ range: { ...range, min } })}
                value={range.min}
              />
              <NumberField
                label="Highest"
                onChange={(max) => onChange({ range: { ...range, max } })}
                value={range.max}
              />
              <NumberField
                label="Step"
                onChange={(step) => onChange({ range: { ...range, step } })}
                value={range.step}
              />
              {ranged ? (
                <div className="col-span-3 grid grid-cols-2 gap-3">
                  <NumberField
                    label="Lowest at first"
                    onChange={(next = low) =>
                      onChange({ default: { numbers: [next, to] } })
                    }
                    value={from}
                  />
                  <NumberField
                    label="Highest at first"
                    onChange={(next = low) =>
                      onChange({ default: { numbers: [from, next] } })
                    }
                    value={to}
                  />
                </div>
              ) : (
                <NumberField
                  label="Starts at"
                  onChange={(number) =>
                    onChange({
                      default: number === undefined ? undefined : { number },
                    })
                  }
                  value={item.default?.number}
                />
              )}
            </div>
          ) : null}
          {widget === "multiselect" ? (
            <Field label="Between the answers">
              <Input
                onChange={(event) =>
                  onChange({ separator: event.target.value || undefined })
                }
                placeholder=", "
                value={item.separator ?? ""}
              />
            </Field>
          ) : null}
          <RemoveButton onClick={onRemove}>Remove option</RemoveButton>
        </>
      }
    >
      <NameField
        fresh={fresh}
        label="Question"
        onChange={(label) => onChange({ label: label || undefined })}
        value={item.label ?? ""}
      />
      <div className="mt-6 grid max-w-[34rem] gap-6">
        <Field
          hint={
            item.name
              ? undefined
              : "Prompts use the answer by this name, so it needs one."
          }
          label="Name used in prompts"
        >
          <Input
            className="font-mono"
            onChange={(event) => onChange({ name: event.target.value })}
            spellCheck={false}
            value={item.name}
          />
        </Field>
        <Field label="Explanation">
          <Textarea
            onChange={(event) =>
              onChange({ description: event.target.value || undefined })
            }
            value={item.description ?? ""}
          />
        </Field>
        {listed ? (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-ui font-medium text-ink">
              Answers
            </legend>
            {options.map((one, at) => (
              <div
                className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 max-sm:mb-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]"
                // biome-ignore lint/suspicious/noArrayIndexKey: Answers have no id and keep their order.
                key={at}
              >
                <Input
                  aria-label={`Answer ${at + 1}`}
                  onChange={(event) =>
                    option(at, { label: event.target.value })
                  }
                  placeholder="Answer"
                  value={one.label}
                />
                <Textarea
                  aria-label={`What answer ${at + 1} puts in the prompt`}
                  className="field-sizing-content min-h-control resize-none max-sm:order-last max-sm:col-span-2"
                  onChange={(event) =>
                    option(at, { value: event.target.value })
                  }
                  placeholder="Goes in the prompt"
                  rows={1}
                  value={one.value}
                />
                <Button
                  aria-label={`Remove answer ${at + 1}`}
                  onClick={() =>
                    onChange({
                      options: options.filter((_, other) => other !== at),
                    })
                  }
                  size="icon"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button
              className="justify-self-start"
              onClick={() =>
                onChange({ options: [...options, { label: "", value: "" }] })
              }
            >
              <Plus aria-hidden="true" /> New answer
            </Button>
          </fieldset>
        ) : null}
      </div>
    </Sheet>
  );
}
