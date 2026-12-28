"use client";

import {
  type AriaAttributes,
  createContext,
  type ReactNode,
  useContext,
  useId,
} from "react";
import { cn } from "@/lib/cn";

type FieldIds = { id: string; describedBy?: string; invalid: boolean };

const FieldContext = createContext<FieldIds | null>(null);

/** useFieldControl gives a control inside a Field the field's id and ties its hint and error to it, unless the control sets its own. */
export function useFieldControl(props: {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
}) {
  const field = useContext(FieldContext);
  if (!field) return {};
  return {
    id: props.id ?? field.id,
    "aria-describedby": props["aria-describedby"] ?? field.describedBy,
    "aria-invalid": props["aria-invalid"] ?? (field.invalid || undefined),
  };
}

/** Field is a label, the control, an error and a hint, with the hint and error wired to the control for screen readers. */
export function Field({
  children,
  hint,
  htmlFor,
  label,
  trailing,
  trouble,
}: {
  children: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  label: ReactNode;
  trailing?: ReactNode;
  trouble?: string;
}) {
  const generated = useId();
  const id = htmlFor ?? generated;
  const describedBy =
    [trouble ? `${id}-trouble` : null, hint ? `${id}-hint` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: !!trouble }}>
      <div
        className="relative grid min-w-0 content-start gap-2"
        data-invalid={trouble ? "" : undefined}
      >
        <label
          className={cn("text-ui font-medium text-ink", trailing && "pr-32")}
          htmlFor={id}
        >
          {label}
        </label>
        {children}
        {trailing ? (
          <div className="absolute top-0 right-0 text-ui">{trailing}</div>
        ) : null}
        {trouble ? (
          <p className="text-meta text-stop" id={`${id}-trouble`} role="alert">
            {trouble}
          </p>
        ) : null}
        {hint ? (
          <div className="text-meta text-mute" id={`${id}-hint`}>
            {hint}
          </div>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}
