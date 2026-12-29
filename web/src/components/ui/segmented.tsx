"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup as Base } from "@base-ui/react/radio-group";
import type { ChoiceGroupProps } from "@/components/ui/radio-group";
import { cn, focusRing } from "@/lib/cn";

/** Segmented picks one short value from a grey bar; the chosen segment fills violet. */
export function Segmented<T extends string>({
  options,
  value,
  onValueChange,
  disabled,
  name,
  className,
  ...labelled
}: ChoiceGroupProps<T>) {
  return (
    <Base
      {...labelled}
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 rounded-control bg-fill p-1 select-none bigtext:w-full bigtext:flex-col bigtext:items-stretch",
        className,
      )}
      disabled={disabled}
      name={name}
      onValueChange={onValueChange}
      value={value ?? ("" as T)}
    >
      {options.map((option) => (
        <Radio.Root
          className={cn(
            "inline-flex h-segment min-w-16 flex-1 bigtext:flex-none cursor-pointer items-center justify-center rounded-chip px-3 text-ui font-medium whitespace-nowrap text-mute transition-colors duration-80 hover:text-ink data-disabled:cursor-default data-disabled:opacity-50 data-checked:bg-action data-checked:text-on-accent focus-visible:ring-offset-1 focus-visible:ring-offset-fill",
            focusRing,
          )}
          disabled={option.disabled}
          key={option.value}
          value={option.value}
        >
          {option.label}
        </Radio.Root>
      ))}
    </Base>
  );
}
