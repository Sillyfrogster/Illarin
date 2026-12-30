"use client";

import { Dialog as Base } from "@base-ui/react/dialog";
import type { ComponentProps } from "react";
import { SCRIM } from "@/components/ui/dialog";
import { usePopupDress } from "@/components/ui/popup-dress";
import { cn } from "@/lib/cn";

/** SheetContent is a dialog for a phone that slides up from the bottom edge. */
export function SheetContent({ children, className }: ComponentProps<"div">) {
  const dress = usePopupDress();
  return (
    <Base.Portal>
      <Base.Backdrop className={SCRIM} forceRender />
      <Base.Popup
        className={cn(
          "fixed inset-x-0 bottom-0 z-90 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-card bg-plane text-ink outline-none [--slide-from:0_100%] animate-slide-in data-closed:animate-slide-out",
          className,
        )}
        style={dress}
      >
        {children}
      </Base.Popup>
    </Base.Portal>
  );
}
