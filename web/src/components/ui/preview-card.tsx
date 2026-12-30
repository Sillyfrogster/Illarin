"use client";

import { PreviewCard as Base } from "@base-ui/react/preview-card";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { usePopupDress } from "@/components/ui/popup-dress";
import { cn } from "@/lib/cn";

export function PreviewCard({
  children,
  className,
  content,
  style,
}: {
  children: ReactElement;
  className?: string;
  content: ReactNode;
  style?: CSSProperties;
}) {
  const dress = usePopupDress();
  return (
    <Base.Root>
      <Base.Trigger closeDelay={160} delay={260} render={children} />
      <Base.Portal>
        <Base.Positioner
          align="start"
          className="z-95"
          collisionPadding={16}
          side="bottom"
          sideOffset={10}
          style={dress}
        >
          <Base.Popup
            className={cn(
              "origin-(--transform-origin) overflow-hidden rounded-art bg-plane text-ink shadow-popover ring-1 ring-ink/10 outline-none transition-[opacity,scale,translate] duration-260 ease-(--ease-wipe) data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-ending-style:duration-120 data-starting-style:translate-y-2 data-starting-style:scale-[0.96] data-starting-style:opacity-0",
              className,
            )}
            style={style}
          >
            {content}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
