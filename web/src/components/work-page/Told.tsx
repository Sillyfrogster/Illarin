"use client";

import { type CSSProperties, Fragment, type ReactNode } from "react";
import { PreviewCard } from "@/components/ui/preview-card";
import { gist, type LoreEntry } from "@/lib/page-view";
import { type LoreIndex, usePage } from "./page-context";

const MARKS = /(\*\*[^*]+\*\*|\*[^*]+\*|["“][^"“”\n]+["”])/g;

export const TERM =
  "cursor-pointer rounded-[3px] underline decoration-accent/60 decoration-1 underline-offset-[0.22em] outline-none hover:text-accent hover:decoration-accent focus-visible:ring-2 focus-visible:ring-accent";

export function Term({
  children,
  entry,
}: {
  children: ReactNode;
  entry: LoreEntry;
}) {
  const { dressed, open } = usePage();
  return (
    <PreviewCard
      className="page w-[min(22rem,calc(100vw-2rem))]"
      content={
        <div className="p-5">
          <p className="text-article font-semibold text-ink">{entry.name}</p>
          <p className="mt-1.5 line-clamp-6 text-ui leading-relaxed text-ink/80">
            {gist(entry.text)}
          </p>
        </div>
      }
      style={dressed}
    >
      <button className={TERM} onClick={() => open(entry.id)} type="button">
        {children}
      </button>
    </PreviewCard>
  );
}

const startsLine = (text = "") => text.match(/^\S+/)?.[0] ?? "";

// a single lowercase word such as "light" is more often plain prose than the name of an entry
export function linked(
  text: string,
  lore: LoreIndex,
  seen: Set<string>,
  draw: (entry: LoreEntry, words: string) => ReactNode,
  flow: (words: string) => ReactNode = (words) => words,
): ReactNode {
  if (!lore.pattern) return flow(text);
  const pieces = text.split(lore.pattern);
  let kept = 0;
  return pieces.map((piece, at) => {
    const key = `${at}`;
    const entry = at % 2 ? lore.find(piece) : undefined;
    if (
      !entry ||
      seen.has(entry.id) ||
      !(/\s/.test(piece) || /^\p{Lu}/u.test(piece))
    ) {
      const rest = piece.slice(kept);
      kept = 0;
      return <Fragment key={key}>{flow(rest)}</Fragment>;
    }
    seen.add(entry.id);
    const after = startsLine(pieces[at + 1]);
    kept = after.length;
    return (
      <span className="whitespace-nowrap" key={key}>
        {draw(entry, piece)}
        {after}
      </span>
    );
  });
}

const STREAMED = 170;

export function Told({
  stream = false,
  text,
}: {
  stream?: boolean;
  text: string;
}) {
  const { lore, theme } = usePage();
  let word = 0;
  const flow = (words: ReactNode): ReactNode => {
    if (!stream || typeof words !== "string" || word > STREAMED) return words;
    return words.split(/(?<=\s)/).map((one, at) => (
      <span
        className="word"
        // biome-ignore lint/suspicious/noArrayIndexKey: Words follow the writing.
        key={at}
        style={{ "--w": word++ } as CSSProperties}
      >
        {one}
      </span>
    ));
  };
  const quiet = theme.hidden.includes("lorebook");
  const seen = new Set<string>();
  const draw = (line: string) =>
    line.split(MARKS).map((part, at) => {
      if (!part) return null;
      const spoken = /^["“]/.test(part) && /["”]$/.test(part);
      const words = part.replace(/\*/g, "");
      return (
        <span
          className={spoken ? "text-accent" : undefined}
          // biome-ignore lint/suspicious/noArrayIndexKey: Pieces follow the writing and hold no state.
          key={at}
        >
          {quiet
            ? flow(words)
            : linked(
                words,
                lore,
                seen,
                (entry, name) => <Term entry={entry}>{flow(name)}</Term>,
                flow,
              )}
        </span>
      );
    });
  return (
    <div className="reading grid gap-[1.1em] text-ink/90">
      {text
        .split(/\n+/)
        .filter((line) => /[\p{L}\p{N}]/u.test(line))
        .map((line, at) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: Paragraphs follow the writing.
          <p key={at}>{draw(line.replace(/^#{1,6}\s+/, ""))}</p>
        ))}
    </div>
  );
}
