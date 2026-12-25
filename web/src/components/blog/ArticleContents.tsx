"use client";

import { useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/cn";
import type { PostContentsEntry } from "@/lib/post-contents";
import { useReadingMark } from "@/lib/use-reading-mark";

/** ArticleContents lists a long page's headings, folded away on a phone and beside the text on a wide screen. */
export function ArticleContents({
  entries,
  label = "In this post",
}: {
  entries: PostContentsEntry[];
  label?: string;
}) {
  const [open, setOpen] = useState("");
  const here = useReadingMark(entries.map((entry) => entry.anchor));

  const nested = entries.some((entry) => entry.level === 1);
  const list = (
    <ol className="contents-rail m-0 list-none p-0">
      {entries.map((entry) => (
        <li data-level={entry.level} key={entry.anchor}>
          <a
            aria-current={entry.anchor === here ? "location" : undefined}
            className={cn(
              "text-ui leading-snug text-mute transition-colors duration-160 hover:text-ink aria-[current=location]:text-ink",
              entry.level === 2 && nested && "pl-8!",
            )}
            href={`#${entry.anchor}`}
            onClick={() => setOpen("")}
          >
            {entry.label}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <nav aria-label="Contents" className="font-ui">
      <Accordion
        className="lg:hidden"
        collapsible
        onValueChange={setOpen}
        type="single"
        value={open}
      >
        <AccordionItem value="contents">
          <AccordionTrigger>{label}</AccordionTrigger>
          <AccordionContent className="pb-2">{list}</AccordionContent>
        </AccordionItem>
      </Accordion>
      <div className="hidden lg:block">
        <p className="mb-2.5 text-meta text-mute">{label}</p>
        {list}
      </div>
    </nav>
  );
}
