"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Lock } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { readFile, type WorkFile } from "@/lib/api/staff";
import { cn, focusRing } from "@/lib/cn";
import { readKept } from "@/lib/page-theme";
import { Find, Waiting } from "./parts";

type Piece = { name: string; text: string; locked?: boolean };
type Part = { name: string; pieces: Piece[]; unseen?: boolean };

const NAME_KEYS = [
  "name",
  "lumiaName",
  "loomName",
  "title",
  "label",
  "speaker",
];
const SKIP = new Set(["id", "mediaId", "schema", "order", "position"]);

const CALLED: Record<string, string> = {
  completion_settings: "Settings",
  lorebook_entries: "Entries",
  prompt_fragments: "Prompts",
  prompt_nudges: "Lines the app adds",
  sampler_settings: "Settings",
  theme_tokens: "Colors",
};

// what a person would read first; the rest follow
const FIRST = [
  "description",
  "personality",
  "scenario",
  "greetings",
  "example_dialogue",
  "lorebook_entries",
  "prompt_fragments",
];
const placeOf = (role: string) => (FIRST.indexOf(role) + 1 || 99) - 1;

const words = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (Array.isArray(value)) return value.map(words).filter(Boolean).join(", ");
  if (value && typeof value === "object") {
    return Object.entries(value)
      .filter(([key]) => !SKIP.has(key))
      .map(([key, one]) => [key, words(one)])
      .filter(([, text]) => text)
      .map(([key, text]) => `${key}: ${text}`)
      .join("\n");
  }
  return "";
};

function pieceOf(value: unknown, at: number): Piece {
  if (!value || typeof value !== "object")
    return { name: `${at + 1}`, text: words(value) };
  const one = value as Record<string, unknown>;
  const named = NAME_KEYS.find(
    (key) => typeof one[key] === "string" && one[key],
  );
  const { text, ...rest } = one;
  if (named) delete rest[named];
  return {
    locked: one.private === true,
    name: named ? String(one[named]) : `${at + 1}`,
    text: typeof text === "string" ? text : words(rest),
  };
}

const piecesOf = (content: object): Piece[] =>
  Object.entries(content).flatMap(([key, value]) => {
    if (SKIP.has(key)) return [];
    if (Array.isArray(value)) return value.map(pieceOf);
    const text = words(value);
    return text ? [{ name: "", text }] : [];
  });

function partsOf(work: WorkFile): Part[] {
  const parts = Object.entries(work.parts)
    .filter(([, one]) => !one.isEmpty)
    .sort(([a], [b]) => placeOf(a) - placeOf(b))
    .map(([role, one]) => ({
      name: CALLED[role] || one.label || "Text",
      pieces: piecesOf(one.content),
      unseen: one.hidden,
    }));
  const { added, hidden } = readKept(work.look);
  const written = added.map((one) => {
    const said =
      one.kind === "quote" ? one.line : one.kind === "text" ? one.text : "";
    return {
      name: ("title" in one && one.title) || "Added to the page",
      pieces: said ? [{ name: "", text: said }] : [],
      unseen: hidden.includes(one.id),
    };
  });
  return [...parts, ...written].filter((part) => part.pieces.length);
}

export function FileParts({ id }: { id: string }) {
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readFile(id, signal),
    queryKey: ["staff", "file", id],
    retry: false,
  });
  const [find, setFind] = useState("");
  const parts = useMemo(() => {
    if (!data) return [];
    const unseen: Part[] = data.unseen.length
      ? [
          {
            name: "Also in the file",
            pieces: data.unseen,
            unseen: true,
          },
        ]
      : [];
    return [...unseen, ...partsOf(data)];
  }, [data]);

  const needle = find.trim().toLowerCase();
  const shown = needle
    ? parts
        .map((part) => ({
          ...part,
          pieces: part.pieces.filter((one) =>
            `${one.name} ${one.locked ? "" : one.text}`
              .toLowerCase()
              .includes(needle),
          ),
        }))
        .filter((part) => part.pieces.length)
    : parts;

  return (
    <section aria-label="What’s in the file">
      <Find
        className="mb-3 w-full"
        label="Search the file"
        onChange={setFind}
        value={find}
      />
      {data ? (
        <Pictures of={data.pictures} />
      ) : (
        <Waiting error={error} retry={refetch} />
      )}
      <ul className="m-0 list-none p-0">
        {shown.map((part) => (
          <PartRow
            key={`${part.name}-${part.pieces[0].name}`}
            needle={needle}
            part={part}
          />
        ))}
      </ul>
      {needle && !shown.length ? (
        <p className="py-6 text-ui text-mute">Nothing in the file says that.</p>
      ) : null}
    </section>
  );
}

function Pictures({ of }: { of: WorkFile["pictures"] }) {
  const [shown, setShown] = useState(false);
  if (!of.length) return null;
  if (!shown)
    return (
      <Button className="mb-3 w-full" onClick={() => setShown(true)}>
        {of.length === 1 ? "Show the picture" : `Show ${of.length} pictures`}
      </Button>
    );
  return (
    <ul className="m-0 mb-4 grid list-none grid-cols-3 gap-2 p-0">
      {of.map((one, at) => (
        <li key={one.detail}>
          <a
            aria-label={`Open picture ${at + 1} in a new tab`}
            className={cn("block rounded-chip", focusRing)}
            href={one.detail}
            rel="noopener"
            target="_blank"
          >
            {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
            <img
              alt=""
              className="aspect-square w-full rounded-chip bg-fill object-cover"
              src={one.thumb}
            />
          </a>
        </li>
      ))}
    </ul>
  );
}

function PartRow({ needle, part }: { needle: string; part: Part }) {
  const [opened, setOpened] = useState(Boolean(part.unseen));
  const open = opened || Boolean(needle);
  return (
    <li className="border-t border-rule/60">
      <button
        aria-expanded={open}
        className={cn(
          "flex min-h-10 w-full items-center gap-3 rounded-chip text-left",
          focusRing,
        )}
        onClick={() => setOpened(!opened)}
        type="button"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-mute transition-transform duration-160",
            open && "rotate-90",
          )}
        />
        <span
          className={cn(
            "text-ui font-medium",
            part.unseen ? "text-accent" : "text-ink",
          )}
        >
          {part.name}
        </span>
        {part.pieces.length > 1 ? (
          <span className="ml-auto text-meta text-mute tabular-nums">
            {part.pieces.length} items
          </span>
        ) : null}
      </button>
      {open ? (
        <ul className="m-0 grid list-none gap-4 pt-1 pb-5 pl-7">
          {part.pieces.map((piece, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: The pieces of a file never move.
            <li key={at}>
              {piece.name ? (
                <p className="flex items-center gap-1.5 text-ui font-medium text-ink">
                  {piece.locked ? (
                    <Lock aria-hidden="true" className="size-3.5 text-mute" />
                  ) : null}
                  {piece.name}
                </p>
              ) : null}
              <p className="text-ui leading-relaxed whitespace-pre-wrap text-ink/75 [overflow-wrap:anywhere]">
                {piece.locked ? (
                  "Private"
                ) : (
                  <Marked needle={needle} text={piece.text} />
                )}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function Marked({ needle, text }: { needle: string; text: string }) {
  if (!needle) return text;
  const lower = text.toLowerCase();
  const found = lower.indexOf(needle);
  if (found < 0) return text;
  return (
    <>
      {text.slice(0, found)}
      <mark className="rounded-[3px] bg-accent-wash text-accent">
        {text.slice(found, found + needle.length)}
      </mark>
      {text.slice(found + needle.length)}
    </>
  );
}
