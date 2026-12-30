"use client";

import { Tooltip as Base } from "@base-ui/react/tooltip";
import type { ReactElement, ReactNode } from "react";
import { usePopupDress } from "@/components/ui/popup-dress";

/** TooltipProvider lets the reader move between neighbouring tooltips without waiting the delay again. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <Base.Provider delay={200} timeout={300}>
      {children}
    </Base.Provider>
  );
}

/** Tooltip names an icon button on hover and keyboard focus, flipping to the other side near a screen edge. */
export function Tooltip({
  content,
  children,
  side = "top",
}: {
  content: ReactNode;
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
}) {
  const dress = usePopupDress();
  return (
    <Base.Root>
      <Base.Trigger render={children} />
      <Base.Portal>
        <Base.Positioner
          className="z-100"
          collisionPadding={8}
          side={side}
          sideOffset={8}
          style={dress}
        >
          <Base.Popup className="max-w-64 animate-pop rounded-chip bg-ink px-2 py-1 text-label font-medium text-field data-closed:animate-leave">
            {content}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
