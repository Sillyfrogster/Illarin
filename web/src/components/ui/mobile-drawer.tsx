"use client";

import { Dialog as Base } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { CloseCorner, SCRIM } from "@/components/ui/dialog";

export function MobileDrawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Base.Root
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open={open}
    >
      <Base.Portal>
        <Base.Backdrop className={SCRIM} />
        <Base.Popup className="fixed inset-y-0 left-0 z-90 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-plane text-ink outline-none [--slide-from:-100%_0] animate-slide-in data-closed:animate-slide-out">
          <Base.Title className="sr-only">{title}</Base.Title>
          {children}
          <CloseCorner />
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
