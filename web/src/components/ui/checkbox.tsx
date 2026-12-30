"use client";

import { Checkbox as Base } from "@base-ui/react/checkbox";
import { type ReactNode, useId } from "react";
import { cn, focusRing } from "@/lib/cn";

type CheckboxProps = {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  name?: string;
  required?: boolean;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  ref?: React.Ref<HTMLElement>;
};

/** Checkbox is the box alone: a grey fill that turns violet with a white tick. */
export function Checkbox(props: CheckboxProps) {
  return (
    <Base.Root
      {...props}
      className={cn(
        "grid size-4 shrink-0 cursor-pointer place-items-center rounded-chip bg-off transition-colors duration-80 group-hover/row:bg-off-hover hover:bg-off-hover data-disabled:cursor-default data-disabled:opacity-50 aria-invalid:ring-1 aria-invalid:ring-stop data-checked:bg-action group-hover/row:data-checked:bg-action-hover",
        focusRing,
        "focus-visible:ring-offset-1 focus-visible:ring-offset-field",
      )}
    >
      <Base.Indicator
        render={
          <svg
            aria-hidden="true"
            className="size-3.5 text-on-accent"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.5}
            viewBox="0 0 24 24"
          />
        }
      >
        <path d="M5 12.5L10 17L19 7" />
      </Base.Indicator>
    </Base.Root>
  );
}

type RowProps = {
  htmlFor: string;
  label: ReactNode;
  hint?: ReactNode;
  hintId?: string;
  className?: string;
  children: ReactNode;
};

function Row({ htmlFor, label, hint, hintId, className, children }: RowProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        "group/row flex min-h-control cursor-pointer items-start gap-2.5 py-[calc((var(--control)-1lh)/2)] text-ui text-ink has-disabled:cursor-default has-disabled:opacity-50",
        className,
      )}
    >
      <span className="flex h-lh shrink-0 items-center">{children}</span>
      <span className="grid min-w-0 gap-0.5">
        <span>{label}</span>
        {hint ? (
          <span className="text-meta text-mute" id={hintId}>
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** CheckboxRow is one checkbox with its label and an optional hint, for a lone yes-or-no inside a form. */
export function CheckboxRow({
  label,
  hint,
  className,
  ...box
}: CheckboxProps & {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  const generated = useId();
  const id = box.id ?? generated;
  return (
    <Row className={className} hint={hint} htmlFor={id} label={label}>
      <Checkbox {...box} id={id} />
    </Row>
  );
}
