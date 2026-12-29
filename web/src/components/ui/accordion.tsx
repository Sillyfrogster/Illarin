"use client";

import { Accordion as Base } from "@base-ui/react/accordion";
import { ChevronRight } from "lucide-react";
import type { ComponentProps } from "react";
import { FOLD } from "@/components/ui/collapsible";
import { cn, focusRing } from "@/lib/cn";

const Accordion = Base.Root;
const AccordionItem = Base.Item;

/** AccordionTrigger is the whole row: it lights grey under the pointer and its chevron turns while open. */
function AccordionTrigger({ children }: ComponentProps<"button">) {
  return (
    <Base.Header className="flex font-normal">
      <Base.Trigger
        className={cn(
          "group/accordion -mx-3 flex min-h-control w-[calc(100%+1.5rem)] min-w-0 cursor-pointer items-center gap-2 rounded-control px-3 py-1.5 text-left text-ui text-ink transition-colors duration-80 hover:bg-fill",
          focusRing,
        )}
      >
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 text-mute transition-transform duration-80 group-hover/accordion:text-ink group-aria-expanded/accordion:rotate-90 motion-reduce:transition-none"
        />
        <span className="min-w-0 flex-1">{children}</span>
      </Base.Trigger>
    </Base.Header>
  );
}

/** AccordionContent unfolds to its own height under its row. */
function AccordionContent({ children, className }: ComponentProps<"div">) {
  return (
    <Base.Panel className={cn(FOLD, "-mx-3 h-(--accordion-panel-height)")}>
      <div className={cn("px-3", className)}>{children}</div>
    </Base.Panel>
  );
}

export { Accordion, AccordionContent, AccordionItem, AccordionTrigger };
