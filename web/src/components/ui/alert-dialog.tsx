"use client";

import { AlertDialog as Base } from "@base-ui/react/alert-dialog";
import type { ComponentProps } from "react";
import { PANEL, SCRIM } from "@/components/ui/dialog";
import { usePopupDress } from "@/components/ui/popup-dress";
import { cn } from "@/lib/cn";

// focus starts on the first button, so the safe choice goes first
const AlertDialog = Base.Root;
const AlertDialogCancel = Base.Close;

function AlertDialogContent({
  children,
  finalFocus,
}: Pick<ComponentProps<typeof Base.Popup>, "children" | "finalFocus">) {
  const dress = usePopupDress();
  return (
    <Base.Portal>
      <Base.Backdrop className={SCRIM} forceRender />
      <Base.Popup
        className={cn(
          PANEL,
          "top-1/2 max-w-[32rem] -translate-y-1/2 gap-3 p-6",
        )}
        finalFocus={finalFocus}
        style={dress}
      >
        {children}
      </Base.Popup>
    </Base.Portal>
  );
}

function AlertDialogTitle({ children }: ComponentProps<"h2">) {
  return (
    <Base.Title className="text-section font-medium text-ink">
      {children}
    </Base.Title>
  );
}

function AlertDialogDescription({ children }: ComponentProps<"p">) {
  return (
    <Base.Description className="text-ui text-mute">
      {children}
    </Base.Description>
  );
}

function AlertDialogFooter({ children }: ComponentProps<"div">) {
  return (
    <div className="mt-3 flex flex-wrap justify-end gap-2">{children}</div>
  );
}

export {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
};
