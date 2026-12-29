"use client";

import { Trash2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Writer } from "@/components/ui/writer/Writer";
import { cn } from "@/lib/cn";
import { tokenCount } from "@/lib/page-view";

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
  placeholder = label,
  value,
}: {
  fresh: boolean;
  label?: string;
  onChange: (name: string) => void;
  placeholder?: string;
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
      placeholder={placeholder}
      rows={1}
      value={value}
    />
  );
}

function Tokens({ text }: { text: string }) {
  const tokens = tokenCount(text.length);
  if (!tokens) return null;
  return (
    <p className="mt-2 text-meta text-mute tabular-nums">
      About {tokens.toLocaleString("en-US")} {tokens === 1 ? "token" : "tokens"}
    </p>
  );
}

export function TextField({
  className,
  counted = true,
  onText,
  value,
  ...props
}: Omit<ComponentProps<"textarea">, "onChange" | "value"> & {
  counted?: boolean;
  onText: (text: string) => void;
  value: string;
}) {
  return (
    <>
      <textarea
        className={cn(WRITTEN, "reading min-h-40 py-3", className)}
        onChange={(event) => onText(event.target.value)}
        value={value}
        {...props}
      />
      {counted ? <Tokens text={value} /> : null}
    </>
  );
}

// the same as TextField, for text that visitors see formatted
export function WrittenField({
  className,
  counted,
  ...props
}: ComponentProps<typeof Writer> & { counted?: boolean }) {
  return (
    <>
      <Writer
        {...props}
        className={cn(
          "reading text-ink/90 [--writer-height:min(24rem,50svh)]",
          className,
        )}
      />
      {counted ? <Tokens text={props.value} /> : null}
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
