"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function Clamp({
  children,
  height = 320,
}: {
  children: ReactNode;
  height?: number;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    if (inner.current) setLong(inner.current.scrollHeight > height + 60);
  }, [height]);
  const cut = long && !open;
  return (
    <div>
      <div
        className={cn(
          "overflow-hidden",
          cut && "[mask-image:linear-gradient(#000_70%,transparent)]",
        )}
        inert={undefined}
        ref={inner}
        style={open ? undefined : { maxHeight: long ? height : height + 60 }}
      >
        {children}
      </div>
      {long ? (
        <Button
          aria-expanded={open}
          className="mt-4"
          onClick={() => setOpen(!open)}
          size="compact"
        >
          {open ? "Show less" : "Read all of it"}
        </Button>
      ) : null}
    </div>
  );
}
