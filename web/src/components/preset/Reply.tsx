"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Chapters } from "@/components/work-page/Browser";
import { EntryPreview } from "@/components/work-page/EntryPreview";
import { usePage } from "@/components/work-page/page-context";
import { More, Section } from "@/components/work-page/Section";
import type { LoreEntry } from "@/lib/page-view";
import type { Drawn } from "@/lib/replies";
import { usePreset } from "./preset-context";
import { sealed } from "./sealed";
import { useReplies } from "./use-replies";

const TALLEST = 620;
const FIRST = 380;
const LISTED = 6;
const NONE: LoreEntry[] = [];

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

export function Reply() {
  const { content, editing, open, theme } = usePage();
  const { drawable } = usePreset();
  const sample = theme.reply?.trim();
  const { done, drawn } = useReplies(
    drawable || sample ? content.lore : NONE,
    sample,
  );
  const [picked, setPicked] = useState<string>();
  const names = useMemo(() => named(drawn), [drawn]);
  const shown = drawn.find((one) => one.id === picked) ?? drawn[0];

  if (!drawable && !sample)
    return editing ? (
      <Section id="reply">
        <p className="text-mute">Paste a sample reply in the panel.</p>
      </Section>
    ) : null;
  if (done && !shown) return drawable ? <Scripts /> : null;
  const divided = drawn.length > 1;
  return (
    <Section id="reply" title="In a reply">
      <div className="book" data-divided={divided}>
        {divided ? (
          <Chapters
            chapters={drawn.map((one) => ({ name: names[one.id] }))}
            here={shown && names[shown.id]}
            label="Panels"
            onPick={(name) =>
              setPicked(drawn.find((one) => names[one.id] === name)?.id)
            }
          />
        ) : null}
        <div className="min-w-0">
          <Screen drawn={shown} />
          {shown && shown.id !== "sample" ? (
            <p className="mt-4">
              <More onClick={() => open(shown.id)}>See this script</More>
            </p>
          ) : null}
        </div>
      </div>
    </Section>
  );
}

const short = (name: string) => {
  const own = name
    .replace(/\s*\([^)]*\)?\s*$/, "")
    .replace(/^.{2,20}?\s[-–|]\s+(?=.{4})/, "")
    .replace(/^\d[\d.]*[a-z]?\s*[-–.:]?\s+/, "");
  return own ? `${own[0].toUpperCase()}${own.slice(1)}` : name;
};

function named(drawn: Drawn[]): Record<string, string> {
  const met = new Map<string, number>();
  return Object.fromEntries(
    drawn.map(({ id, name: whole }) => {
      const name = short(whole);
      const times = (met.get(name) ?? 0) + 1;
      met.set(name, times);
      return [id, times > 1 ? `${name} ${times}` : name];
    }),
  );
}

function Screen({ drawn }: { drawn?: Drawn }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(FIRST);
  const watch = useRef<ResizeObserver>(null);
  const page = useMemo(() => (drawn ? sealed(drawn.html) : ""), [drawn]);
  useEffect(() => () => watch.current?.disconnect(), []);
  const measure = () => {
    const body = frame.current?.contentDocument?.body;
    if (!body) return;
    watch.current?.disconnect();
    watch.current = new ResizeObserver(() =>
      setHeight(Math.min(TALLEST, Math.max(120, body.offsetHeight))),
    );
    watch.current.observe(body);
  };
  return (
    <div
      className="overflow-hidden rounded-(--corner) bg-[#101012] ring-1 ring-ink/12 transition-[height] duration-300 ease-(--ease-wipe) motion-reduce:transition-none"
      style={{ height }}
    >
      {drawn ? (
        <iframe
          className="block size-full border-0"
          key={drawn.id}
          onLoad={measure}
          ref={frame}
          sandbox="allow-same-origin"
          srcDoc={page}
          title={`What ${drawn.name} looks like in a reply`}
        />
      ) : null}
    </div>
  );
}
