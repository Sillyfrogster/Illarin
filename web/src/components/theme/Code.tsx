"use client";

import { ChevronRight } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { usePage } from "@/components/work-page/page-context";
import { Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import type { LoreEntry } from "@/lib/page-view";

export function Code() {
  const { content, open } = usePage();
  return (
    <Section id="code" title="Code">
      <ul
        className="m-0 grid list-none gap-x-12 p-0 @2xl:data-[many=true]:grid-cols-2"
        data-many={content.lore.length > 1}
      >
        {content.lore.map((one) => (
          <li className="border-t border-ink/12" key={one.id}>
            <button
              className={cn(
                "flex min-h-14 w-full cursor-pointer items-center gap-4 rounded-chip text-left text-mute hover:text-accent",
                focusRing,
              )}
              data-entry={one.id}
              onClick={() => open(one.id)}
              type="button"
            >
              <span className="min-w-0 flex-1 truncate font-medium text-ink [button:hover_&]:text-accent">
                {one.name}
              </span>
              <span className="text-ui tabular-nums">
                {one.on ? one.gist : `Off · ${one.gist}`}
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Reading({ entry }: { entry: LoreEntry }) {
  return (
    <>
      <div className="mt-3 flex min-h-11 items-center justify-between gap-6 text-ui text-mute">
        <p>
          {[
            entry.gist,
            entry.on ? "" : "Off until you turn it on",
            entry.note ? "Fonts and pictures inside it are left out here" : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {entry.note ? null : (
          <CopyButton label={`Copy ${entry.name}`} text={entry.text} />
        )}
      </div>
      <pre className="m-0 mt-5 rounded-(--corner) bg-plane p-5 font-mono text-meta leading-relaxed whitespace-pre-wrap text-ink/80 [overflow-wrap:anywhere]">
        {entry.text.trim()}
      </pre>
    </>
  );
}
