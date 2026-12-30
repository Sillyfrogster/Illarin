"use client";

import {
  type MouseEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn, focusRing } from "@/lib/cn";
import { themeStyle } from "@/lib/page-theme";
import { usePage } from "./page-context";

export const FIELD =
  "w-full rounded-(--radius-control) bg-fill px-3.5 py-2.5 text-ui text-ink outline-none placeholder:text-mute focus:ring-2 focus:ring-accent";

export const CHOICE =
  "cursor-pointer rounded-(--radius-control) bg-fill text-ui font-medium text-ink/85 hover:bg-fill-hover hover:text-ink aria-pressed:ring-2 aria-pressed:ring-accent";

export function Pick({
  children,
  label,
  on,
  onPick,
}: {
  children: ReactNode;
  label: string;
  on: boolean;
  onPick: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      aria-pressed={on}
      className={cn(
        "group/pick cursor-pointer rounded-(--radius-control) text-left",
        focusRing,
      )}
      onClick={onPick}
      type="button"
    >
      <span
        className={cn(
          "block rounded-(--radius-control) ring-1 ring-ink/15 group-hover/pick:ring-2 group-hover/pick:ring-ink/50",
          on && "ring-2 ring-accent group-hover/pick:ring-accent",
        )}
      >
        {children}
      </span>
      <span className="mt-2 block text-ui font-medium text-ink/85">
        {label}
      </span>
    </button>
  );
}

export function EntryFinder({
  onPick,
  without,
}: {
  onPick: (id: string) => void;
  without: string[];
}) {
  const { lore } = usePage().content;
  const [wanted, setWanted] = useState("");
  const query = wanted.trim().toLowerCase();
  const found = query
    ? lore
        .filter(
          (entry) =>
            entry.name.toLowerCase().includes(query) &&
            !without.includes(entry.id),
        )
        .slice(0, 6)
    : [];
  return (
    <>
      <input
        aria-label="Find a lorebook entry"
        className={FIELD}
        onChange={(event) => setWanted(event.target.value)}
        placeholder="Find a lorebook entry"
        type="search"
        value={wanted}
      />
      {found.map((entry) => (
        <button
          className={cn(CHOICE, "truncate px-3.5 py-2.5 text-left", focusRing)}
          key={entry.id}
          onClick={() => {
            onPick(entry.id);
            setWanted("");
          }}
          type="button"
        >
          {entry.name}
        </button>
      ))}
    </>
  );
}

export function Group({
  children,
  name,
}: {
  children: ReactNode;
  name: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-3">
      <h3 className="text-ui font-semibold text-ink">{name}</h3>
      {children}
    </section>
  );
}

const FOLDING_MS = 120;

export function Folds({
  children,
  onOpen,
  open,
}: {
  children: ReactNode;
  onOpen: (open: string[]) => void;
  open: string[];
}) {
  const all = useRef<HTMLDivElement>(null);
  return (
    <Accordion
      className="-my-2.5"
      onValueChange={(next: string[]) => {
        onOpen(next);
        setTimeout(() => {
          const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
          all.current?.querySelector("[data-open]")?.scrollIntoView({
            behavior: still ? "auto" : "smooth",
            block: "nearest",
          });
        }, FOLDING_MS);
      }}
      ref={all}
      value={open}
    >
      {children}
    </Accordion>
  );
}

export function Fold({
  children,
  name,
  now,
}: {
  children: ReactNode;
  name: string;
  now: ReactNode;
}) {
  return (
    <AccordionItem value={name}>
      <AccordionTrigger>
        <span className="flex items-center justify-between gap-4">
          <span className="font-semibold">{name}</span>
          <span className="flex min-w-0 items-center gap-2 text-mute">
            {now}
          </span>
        </span>
      </AccordionTrigger>
      <AccordionContent className="grid grid-cols-1 gap-3 pt-2 pb-6">
        {children}
      </AccordionContent>
    </AccordionItem>
  );
}

export function Dot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-4 rounded-full ring-1 ring-ink/20"
      style={{ background: color }}
    />
  );
}

export function Thumbs({
  color = false,
  none = false,
  onPick,
  picked,
}: {
  color?: boolean;
  none?: boolean;
  onPick: (id?: string) => void;
  picked?: string;
}) {
  const { source, theme, view } = usePage();
  if (!view.pictures.length && !color) return null;
  return (
    <div className="grid max-h-60 auto-rows-max grid-cols-4 gap-2 overflow-y-auto p-0.5 [scrollbar-width:thin]">
      {none ? (
        <button
          aria-pressed={!picked}
          className={cn(CHOICE, "aspect-square text-meta", focusRing)}
          onClick={() => onPick(undefined)}
          type="button"
        >
          None
        </button>
      ) : null}
      {color ? (
        <button
          aria-pressed={picked === "color"}
          className={cn(CHOICE, "aspect-square text-meta text-ink", focusRing)}
          onClick={() => onPick("color")}
          style={{
            background: String(themeStyle(theme.style)["--band" as "color"]),
          }}
          type="button"
        >
          Color
        </button>
      ) : null}
      {view.pictures.map((one, at) => (
        <button
          aria-label={`Picture ${at + 1}`}
          aria-pressed={picked === one.id}
          className={cn(
            CHOICE,
            "aspect-square overflow-hidden bg-media",
            focusRing,
          )}
          key={one.id}
          onClick={() => onPick(one.id)}
          type="button"
        >
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt=""
            className="size-full object-cover object-top"
            src={source(one.thumb)}
          />
        </button>
      ))}
    </div>
  );
}

export function Slide({
  label,
  max = 100,
  min = 0,
  onChange,
  value,
}: {
  label: string;
  max?: number;
  min?: number;
  onChange: (value: number) => void;
  value: number;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-4">
      <label className="w-12 shrink-0 text-ui text-mute" htmlFor={id}>
        {label}
      </label>
      <input
        className="h-6 pointer-coarse:h-control min-w-0 flex-1 cursor-pointer accent-(--v-accent)"
        id={id}
        max={max}
        min={min}
        onChange={(event) => onChange(Number(event.target.value))}
        type="range"
        value={value}
      />
    </div>
  );
}
