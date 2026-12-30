"use client";

import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { useFieldControl } from "@/components/ui/field";
import { inputClasses } from "@/components/ui/input";
import { usePopupDress } from "@/components/ui/popup-dress";
import { cn, popupRow, popupSurface } from "@/lib/cn";

type SelectProps<T extends string> = {
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onValueChange: (value: T) => void;
  id?: string;
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

export function Select<T extends string>({
  options,
  value,
  onValueChange,
  className,
  ...props
}: SelectProps<T>) {
  const field = useFieldControl(props);
  const dress = usePopupDress();
  return (
    <Base.Root
      items={options}
      modal={false}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
      value={value}
    >
      <Base.Trigger
        {...props}
        {...field}
        className={cn(
          inputClasses,
          "group flex cursor-pointer items-center justify-between gap-2 text-left aria-expanded:bg-fill-hover",
          className,
        )}
      >
        <Base.Value className="min-w-0 flex-1 truncate" />
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-mute transition-transform duration-160 group-aria-expanded:rotate-180"
        />
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          align="start"
          alignItemWithTrigger={false}
          className="z-90"
          collisionPadding={16}
          sideOffset={6}
          style={dress}
        >
          <Base.Popup
            className={cn(
              popupSurface,
              "popup-list max-h-[min(20rem,var(--available-height))] min-w-(--anchor-width) max-w-[calc(100vw-2rem)] overflow-y-auto p-1.5 select-none",
            )}
          >
            {options.map((option) => (
              <Base.Item
                className={cn(popupRow, "data-selected:font-medium")}
                key={option.value}
                value={option.value}
              >
                <Base.ItemText className="min-w-0 flex-1 truncate">
                  {option.label}
                </Base.ItemText>
                <Base.ItemIndicator className="text-accent">
                  <Check aria-hidden="true" />
                </Base.ItemIndicator>
              </Base.Item>
            ))}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
