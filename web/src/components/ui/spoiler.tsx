"use client";

import { type ReactNode, useState } from "react";
import { cn, focusRing } from "@/lib/cn";

export function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  if (shown) return <span className="rounded-[3px] bg-fill">{children}</span>;
  return (
    <button
      aria-label="Show the spoiler"
      className={cn(
        "cursor-pointer rounded-[3px] bg-fill text-left hover:bg-fill-hover",
        focusRing,
      )}
      onClick={() => setShown(true)}
      type="button"
    >
      <span aria-hidden="true" className="invisible">
        {children}
      </span>
    </button>
  );
}
