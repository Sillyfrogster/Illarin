"use client";

import { Collapsible as Base } from "@base-ui/react/collapsible";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const Collapsible = Base.Root;
const CollapsibleTrigger = Base.Trigger;

const FOLD =
  "overflow-hidden transition-[height,opacity] duration-80 data-ending-style:h-0 data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:opacity-0 motion-reduce:transition-none";

/** CollapsibleContent is the panel that folds open under its trigger. */
function CollapsibleContent({ children }: ComponentProps<"div">) {
  return (
    <Base.Panel className={cn(FOLD, "h-(--collapsible-panel-height)")}>
      {children}
    </Base.Panel>
  );
}

export { Collapsible, CollapsibleContent, CollapsibleTrigger, FOLD };
