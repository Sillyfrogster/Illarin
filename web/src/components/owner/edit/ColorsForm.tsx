"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ThemeColor, ThemeColorMode } from "@/lib/api/query";
import { pickedColor, pickerColor, themeColorName } from "@/lib/theme-colors";
import { NameField, RemoveButton } from "./fields";
import type { FormProps } from "./ItemForm";

export function ColorsForm({
  fresh,
  item,
  onChange,
  onRemove,
}: FormProps<ThemeColorMode>) {
  const { colors } = item;
  const change = (at: number, part: Partial<ThemeColor>) =>
    onChange({
      colors: colors.map((one, other) =>
        other === at ? { ...one, ...part } : one,
      ),
    });
  return (
    <div>
      <NameField
        fresh={fresh}
        onChange={(name) => onChange({ name: name || undefined })}
        value={item.name ?? ""}
      />
      <ul className="m-0 mt-7 grid list-none grid-cols-1 gap-x-10 gap-y-3 p-0 @3xl:grid-cols-2">
        {colors.map((one, at) => {
          const label = one.name ? themeColorName(one.name) : `Color ${at + 1}`;
          return (
            <li
              className="grid grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2"
              key={one.id ?? at}
            >
              <label
                className="relative size-11 cursor-pointer overflow-hidden rounded-(--radius-control) ring-1 ring-ink/15 ring-inset focus-within:ring-2 focus-within:ring-accent"
                style={{ background: one.value }}
              >
                <span className="sr-only">Pick {label}</span>
                <input
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  onChange={(event) =>
                    change(at, {
                      value: pickedColor(event.target.value, one.value),
                    })
                  }
                  type="color"
                  value={pickerColor(one.value)}
                />
              </label>
              <Input
                aria-label={`Name of color ${at + 1}`}
                onChange={(event) => change(at, { name: event.target.value })}
                title={label}
                value={one.name}
              />
              <Input
                aria-label={`Value of ${label}`}
                className="font-mono text-meta"
                onChange={(event) => change(at, { value: event.target.value })}
                spellCheck={false}
                value={one.value}
              />
              <Button
                aria-label={`Remove ${label}`}
                onClick={() =>
                  onChange({
                    colors: colors.filter((_, other) => other !== at),
                  })
                }
                size="icon-compact"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button
          onClick={() =>
            onChange({
              colors: [
                ...colors,
                { id: crypto.randomUUID(), name: "", value: "#7c5cff" },
              ],
            })
          }
        >
          <Plus aria-hidden="true" /> New color
        </Button>
        <RemoveButton onClick={onRemove}>Remove color set</RemoveButton>
      </div>
    </div>
  );
}
