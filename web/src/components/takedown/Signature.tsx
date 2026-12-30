"use client";

import type { ReactNode } from "react";
import { Field } from "@/components/ui/field";

export function Signature({
  id,
  hint,
  label,
  onChange,
  trouble,
  value,
}: {
  hint?: ReactNode;
  id: string;
  label: string;
  onChange: (value: string) => void;
  trouble?: string;
  value: string;
}) {
  return (
    <Field hint={hint} htmlFor={id} label={label} trouble={trouble}>
      <input
        aria-describedby={trouble ? `${id}-trouble` : undefined}
        aria-invalid={trouble ? true : undefined}
        autoComplete="name"
        className="h-13 w-full min-w-0 border-0 border-b-2 border-rule bg-transparent px-0.5 text-name-s font-medium tracking-[-0.01em] text-ink italic outline-none focus-visible:border-accent aria-invalid:border-stop"
        id={id}
        maxLength={200}
        onChange={(event) => onChange(event.target.value)}
        required
        value={value}
      />
    </Field>
  );
}
