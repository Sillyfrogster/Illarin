"use client";

import { Popover as Base } from "@base-ui/react/popover";
import type { ComponentProps } from "react";
import { cn, popupSurface } from "@/lib/cn";

const Popover = Base.Root;
const PopoverTrigger = Base.Trigger;

function PopoverContent({
  align = "center",
  anchor,
  className,
  collisionPadding = 16,
  ...props
}: ComponentProps<typeof Base.Popup> &
  Pick<
    ComponentProps<typeof Base.Positioner>,
    "align" | "anchor" | "collisionPadding"
  >) {
  return (
    <Base.Portal>
      <Base.Positioner
        align={align}
        anchor={anchor}
        className="z-90"
        collisionPadding={collisionPadding}
        sideOffset={6}
      >
        <Base.Popup
          className={cn(
            popupSurface,
            "max-h-(--available-height) w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-4 text-ui",
            className,
          )}
          {...props}
        />
      </Base.Positioner>
    </Base.Portal>
  );
}

export { Popover, PopoverContent, PopoverTrigger };
