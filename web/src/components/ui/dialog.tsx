"use client";

import { Dialog as Base } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { type ComponentProps, type CSSProperties, useRef } from "react";
import { Button } from "@/components/ui/button";
import { usePopupDress } from "@/components/ui/popup-dress";
import { cn } from "@/lib/cn";

/** SCRIM is the dimmed page behind a dialog, alert dialog, sheet or drawer. */
const SCRIM =
  "fixed inset-0 z-90 bg-scrim animate-fade data-closed:animate-leave";

/** PANEL is a dialog or alert dialog's plane, centred over the scrim. */
const PANEL =
  "fixed left-1/2 z-90 flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[540px] -translate-x-1/2 flex-col overflow-hidden rounded-card bg-plane text-ink ring-1 ring-ink/8 outline-none animate-pop data-closed:animate-leave focus-visible:outline-none";

const Dialog = Base.Root;
const DialogTrigger = Base.Trigger;
const DialogClose = Base.Close;
const DialogTitle = Base.Title;
const DialogDescription = Base.Description;

/** DialogContent is a flat plane over the dimmed page that closes with Escape or its X. */
function DialogContent({
  className,
  children,
  position = "center",
  showCloseButton = true,
  style,
}: {
  className?: string;
  children: ComponentProps<"div">["children"];
  position?: "center" | "top";
  showCloseButton?: boolean;
  style?: CSSProperties;
}) {
  const dress = usePopupDress();
  const panel = useRef<HTMLDivElement>(null);
  return (
    <Base.Portal>
      <Base.Backdrop className={SCRIM} forceRender />
      <Base.Popup
        className={cn(
          PANEL,
          position === "top" ? "top-[12dvh]" : "top-1/2 -translate-y-1/2",
          className,
        )}
        initialFocus={() =>
          !panel.current?.contains(document.activeElement) && panel.current
        }
        ref={panel}
        style={{ ...dress, ...style }}
      >
        {children}
        {showCloseButton ? <CloseCorner /> : null}
      </Base.Popup>
    </Base.Portal>
  );
}

function CloseCorner() {
  return (
    <Base.Close
      render={
        <Button
          aria-label="Close"
          className="absolute top-3 right-3"
          size="icon-compact"
          variant="ghost"
        />
      }
    >
      <X aria-hidden="true" />
    </Base.Close>
  );
}

export {
  PANEL,
  SCRIM,
  CloseCorner,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
};
