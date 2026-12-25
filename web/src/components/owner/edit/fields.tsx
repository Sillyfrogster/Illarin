"use client";

import { Trash2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/cn";
import { applyMarkdown, type MarkdownAction } from "@/lib/markdown-edit";
import { tokenCount } from "@/lib/page-view";

import { Formatting } from "./Formatting";

export type Section = {
  all: { value: string; label: string }[];
  now: string;
  onPick: (id: string) => void;
};

// the field shows only under the pointer or the caret
const WRITTEN =
  "-mx-4 block w-[calc(100%+2rem)] resize-none field-sizing-content rounded-(--radius-control) bg-transparent px-4 text-ink outline-none transition-colors duration-80 placeholder:text-mute hover:bg-fill/60 focus:bg-fill/60";

export function NameField({
  fresh,
  label = "Name",
  onChange,
  value,
}: {
  fresh: boolean;
  label?: string;
  onChange: (name: string) => void;
  value: string;
}) {
  return (
    <textarea
      aria-label={label}
      // biome-ignore lint/a11y/noAutofocus: The creator just asked for this item, and its name comes first.
      autoFocus={fresh}
      className={cn(
        WRITTEN,
        "dress-name py-1.5 text-[calc(clamp(1.75rem,3vw,2.5rem)*var(--dress-size))] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere]",
      )}
      onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
      onFocus={fresh ? (event) => event.target.select() : undefined}
      placeholder={label}
      rows={1}
      value={value}
    />
  );
}

export function TextField({
  className,
  counted = true,
  formatted = false,
  onText,
  value,
  ...props
}: Omit<ComponentProps<"textarea">, "onChange" | "value"> & {
  counted?: boolean;
  formatted?: boolean;
  onText: (text: string) => void;
  value: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const tokens = counted ? tokenCount(value.length) : 0;
  const format = (action: MarkdownAction) => {
    const field = box.current;
    if (!field) return;
    const { selection, text } = applyMarkdown(action, value, {
      start: field.selectionStart,
      end: field.selectionEnd,
    });
    onText(text);
    requestAnimationFrame(() => {
      field.focus({ preventScroll: true });
      field.setSelectionRange(selection.start, selection.end);
    });
  };
  return (
    <>
      {formatted ? <Formatting onFormat={format} /> : null}
      <textarea
        className={cn(WRITTEN, "reading min-h-40 py-3", className)}
        onChange={(event) => onText(event.target.value)}
        ref={box}
        value={value}
        {...props}
      />
      {tokens ? (
        <p className="mt-2 text-meta text-mute tabular-nums">
          About {tokens.toLocaleString("en-US")}{" "}
          {tokens === 1 ? "token" : "tokens"}
        </p>
      ) : null}
    </>
  );
}

export function CodeField({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <Textarea
      className={cn(
        "field-sizing-content min-h-control resize-none font-mono text-meta leading-relaxed [overflow-wrap:anywhere]",
        className,
      )}
      rows={1}
      spellCheck={false}
      {...props}
    />
  );
}

export function NumberField({
  label,
  min,
  onChange,
  value,
}: {
  label: string;
  min?: number;
  onChange: (value?: number) => void;
  value?: number;
}) {
  return (
    <Field label={label}>
      <Input
        inputMode="decimal"
        min={min}
        onChange={(event) =>
          onChange(
            event.target.value === ""
              ? undefined
              : Math.max(min ?? -Infinity, Number(event.target.value)),
          )
        }
        step="any"
        type="number"
        value={value ?? ""}
      />
    </Field>
  );
}

export function Sheet({
  aside,
  children,
}: {
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-10 @4xl:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="min-w-0">{children}</div>
      <aside className="grid content-start gap-6 max-@4xl:border-t max-@4xl:border-rule max-@4xl:pt-8">
        {aside}
      </aside>
    </div>
  );
}

export function SectionField({ section }: { section: Section }) {
  if (!section.all.length) return null;
  const top = section.now ? [] : [{ value: "", label: "None" }];
  return (
    <Field label="Section">
      <Select
        onValueChange={(id) => id && section.onPick(id)}
        options={[...top, ...section.all]}
        value={section.now}
      />
    </Field>
  );
}

export function RemoveButton({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Button
      className="-ml-3 justify-self-start text-stop hover:text-stop"
      onClick={onClick}
      variant="ghost"
    >
      <Trash2 aria-hidden="true" /> {children}
    </Button>
  );
}
