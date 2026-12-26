"use client";

import { Lock } from "lucide-react";
import { ScriptReading } from "@/components/work-page/Scripts";
import type { LoreEntry } from "@/lib/page-view";

const MARKS = /(\{\{[\s\S]*?\}\}|<\/?[^<>\n]{1,60}>)/;

// a prompt is shown as written, because its tags and codes are part of how it works
export function Reading({ entry }: { entry: LoreEntry }) {
  if (entry.script)
    return <ScriptReading entry={entry} script={entry.script} />;
  return (
    <>
      <p className="mt-3 text-ui text-mute">
        {[entry.on ? "On" : "Off until you turn it on", entry.note]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {entry.hidden ? (
        <p className="mt-8 flex max-w-[34rem] gap-3.5 leading-relaxed text-ink/85">
          <Lock aria-hidden="true" className="mt-1 size-4.5 shrink-0" />
          The creator keeps this prompt private. It comes with the preset when
          you send it to a linked app.
        </p>
      ) : (
        <p className="reading mt-7 whitespace-pre-wrap text-ink/90">
          {entry.text.split(MARKS).map((part, at) =>
            at % 2 ? (
              // biome-ignore lint/suspicious/noArrayIndexKey: Pieces follow the writing.
              <span className="text-accent/85" key={at}>
                {part}
              </span>
            ) : (
              part
            ),
          )}
        </p>
      )}
    </>
  );
}
