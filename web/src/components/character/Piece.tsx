"use client";

import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  Image as ImageIcon,
  Plus,
  Quote,
  Trash2,
  Type,
  Users,
} from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn, focusRing } from "@/lib/cn";
import type { Added } from "@/lib/page-theme";
import { usePage } from "./page-context";

export const KINDS = [
  { kind: "quote", label: "Quote", Icon: Quote },
  { kind: "picture", label: "Picture", Icon: ImageIcon },
  { kind: "text", label: "Text", Icon: Type },
  { kind: "cast", label: "Characters", Icon: Users },
] as const;

const BUILT: Record<string, string> = {
  card: "Character",
  greetings: "Greetings",
  gallery: "Gallery",
  lorebook: "Lorebook",
};

export function useKinds() {
  const { character, view } = usePage();
  return KINDS.filter(
    ({ kind }) =>
      (kind !== "cast" || character.lore.length > 0) &&
      (kind !== "picture" || view.pictures.length > 0),
  );
}

export function labelOf(id: string, added: Added[]): string {
  const one = added.find((other) => other.id === id);
  if (!one) return BUILT[id];
  const kind = KINDS.find((other) => other.kind === one.kind);
  const own = "title" in one ? one.title : "line" in one ? one.line : "";
  return own || kind?.label || "";
}

export function Piece({ children, id }: { children: ReactNode; id: string }) {
  const { editing } = usePage();
  return (
    <div
      className="piece glides"
      style={{ "--part": `part-${id}` } as CSSProperties}
    >
      <div inert={editing}>{children}</div>
      {editing ? <Handles id={id} /> : null}
    </div>
  );
}

function Handles({ id }: { id: string }) {
  const { drop, move, pick, picked, sections, theme } = usePage();
  const label = labelOf(id, theme.added);
  const own = theme.added.some((one) => one.id === id);
  const at = sections.indexOf(id);
  const on = picked === id;
  const tool = cn(
    "grid size-9 cursor-pointer place-items-center rounded-full text-on-media hover:bg-on-media/20 disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent [&_svg]:size-4",
    focusRing,
  );
  return (
    <>
      <button
        aria-label={`Edit ${label}`}
        aria-pressed={on}
        className="hold absolute inset-x-1 inset-y-0 z-3 cursor-pointer"
        onClick={() => pick(id)}
        type="button"
      />
      <div
        className={cn(
          "tools absolute top-5 right-5 z-4 flex items-center rounded-full bg-media/90 p-1 opacity-0 shadow-popover transition-opacity duration-150 focus-within:opacity-100",
          on && "opacity-100",
        )}
      >
        <span className="max-w-44 truncate pr-2 pl-3.5 text-meta font-semibold text-on-media">
          {label}
        </span>
        <button
          aria-label={`Move ${label} up`}
          className={tool}
          disabled={at === 0}
          onClick={() => move(id, -1)}
          type="button"
        >
          <ArrowUp aria-hidden="true" />
        </button>
        <button
          aria-label={`Move ${label} down`}
          className={tool}
          disabled={at === sections.length - 1}
          onClick={() => move(id, 1)}
          type="button"
        >
          <ArrowDown aria-hidden="true" />
        </button>
        <button
          aria-label={`${own ? "Remove" : "Hide"} ${label}`}
          className={tool}
          onClick={() => drop(id)}
          type="button"
        >
          {own ? <Trash2 aria-hidden="true" /> : <EyeOff aria-hidden="true" />}
        </button>
      </div>
      <Insert at={at} />
    </>
  );
}

function Insert({ at }: { at: number }) {
  const { add } = usePage();
  const kinds = useKinds();
  const [open, setOpen] = useState(false);
  return (
    <div className="absolute top-[calc(var(--gap)/2)] left-1/2 z-4 -translate-1/2">
      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger
          className={cn(
            "flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-media/90 pr-4 pl-3 text-meta font-semibold text-on-media shadow-popover hover:bg-media [&_svg]:size-4",
            focusRing,
          )}
        >
          <Plus aria-hidden="true" /> Add
        </PopoverTrigger>
        <PopoverContent className="w-56 p-1.5">
          {kinds.map(({ Icon, kind, label }) => (
            <button
              className={cn(
                "flex min-h-control w-full cursor-pointer items-center gap-3 rounded-control px-3 text-left font-medium text-ink hover:bg-fill",
                focusRing,
              )}
              key={kind}
              onClick={() => {
                setOpen(false);
                add(kind, at);
              }}
              type="button"
            >
              <Icon aria-hidden="true" className="size-4 text-mute" />
              {label}
            </button>
          ))}
        </PopoverContent>
      </Popover>
    </div>
  );
}
