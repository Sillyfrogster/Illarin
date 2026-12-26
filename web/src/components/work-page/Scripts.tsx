"use client";

import type { LoreEntry } from "@/lib/page-view";
import type { Script } from "@/lib/work-view";
import { EntryPreview } from "./EntryPreview";
import { usePage } from "./page-context";
import { More, Section } from "./Section";

const LISTED = 6;

export function Scripts() {
  const { content, open } = usePage();
  const scripts = content.lore.filter((one) => one.script);
  return (
    <Section id="scripts" title="Regex scripts">
      <ul className="hand">
        {scripts.slice(0, LISTED).map((one, place) => (
          <EntryPreview entry={one} key={one.id} place={place} query="" />
        ))}
      </ul>
      {scripts.length > LISTED ? (
        <p className="mt-8">
          <More onClick={() => open(scripts[LISTED].id)}>
            {scripts.length - LISTED} more
          </More>
        </p>
      ) : null}
    </Section>
  );
}

export function ScriptReading({
  entry,
  script,
}: {
  entry: LoreEntry;
  script: Script;
}) {
  return (
    <>
      <p className="mt-3 text-ui text-mute">
        {entry.on ? "On" : "Off until you turn it on"}
      </p>
      <p className="mt-7 text-ink/90">{entry.gist}</p>
      <Code title="Finds" text={script.find} />
      {script.replace.trim() ? (
        <Code title="Replaces it with" text={script.replace} />
      ) : null}
    </>
  );
}

function Code({ text, title }: { text: string; title: string }) {
  return (
    <>
      <h3 className="mt-8 mb-3 text-article font-semibold text-ink">{title}</h3>
      <pre className="m-0 max-h-[32rem] overflow-auto rounded-(--corner) bg-plane p-5 font-mono text-meta leading-relaxed whitespace-pre-wrap text-ink/80 [overflow-wrap:anywhere]">
        {text.trim()}
      </pre>
    </>
  );
}
