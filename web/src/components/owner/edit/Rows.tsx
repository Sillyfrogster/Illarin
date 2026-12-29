"use client";

import { Lock } from "lucide-react";
import { memo, useCallback, useMemo } from "react";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { Marked, snippet } from "@/components/work-page/find";
import { cn, focusRing } from "@/lib/cn";

export const NAMELESS = "No section";

export type Row = {
  heading: boolean;
  fixed: boolean;
  id: string;
  keys: string[];
  name: string;
  part: string;
  picture?: string;
  state: "" | "Always on" | "App" | "Empty" | "Off" | "Private";
  text: string;
};

export const sameRows = (before: Row[], now: Row[]) =>
  before.length === now.length &&
  before.every(
    (one, at) =>
      one.id === now[at].id &&
      one.name === now[at].name &&
      one.state === now[at].state &&
      one.picture === now[at].picture &&
      one.heading === now[at].heading,
  );

export const Rows = memo(function Rows({
  current,
  onMove,
  onOpen,
  query,
  rows,
}: {
  current?: string;
  onMove: (id: string, after?: string) => void;
  onOpen: (id: string) => void;
  query: string;
  rows: Row[];
}) {
  const ids = useMemo(() => rows.map((one) => one.id), [rows]);
  const labels = useCallback(
    (id: string | number) =>
      rows.find((one) => one.id === id)?.name || "Untitled",
    [rows],
  );
  return (
    <Sortable
      disabled={Boolean(query)}
      ids={ids}
      labels={labels}
      onMove={(from, to) =>
        onMove(ids[from], to > from ? ids[to] : ids[to - 1])
      }
    >
      <ul className="m-0 list-none p-0">
        {rows.map((one) => (
          <ListRow
            fixed={one.fixed}
            heading={one.heading}
            id={one.id}
            key={one.id}
            name={one.name}
            on={one.id === current}
            onOpen={onOpen}
            picture={one.picture}
            query={query}
            state={one.state}
            text={query ? one.text : ""}
          />
        ))}
      </ul>
    </Sortable>
  );
});

const ListRow = memo(function ListRow({
  fixed,
  heading,
  id,
  name,
  on,
  onOpen,
  picture,
  query,
  state,
  text,
}: {
  fixed: boolean;
  heading: boolean;
  id: string;
  name: string;
  on: boolean;
  onOpen: (id: string) => void;
  picture?: string;
  query: string;
  state: Row["state"];
  text: string;
}) {
  const label = name || (heading ? NAMELESS : "Untitled");
  const moves = !fixed && !query;
  return (
    <SortableItem
      className={cn(
        "group/row flex items-center rounded-(--radius-control) hover:bg-fill",
        on && "bg-fill",
        heading && "sticky top-0 z-1 bg-field not-first:mt-4",
      )}
      data-id={id}
      disabled={!moves}
      id={id}
    >
      <button
        aria-current={on || undefined}
        className={cn(
          "min-w-0 flex-1 cursor-pointer rounded-(--radius-control) px-3 py-2 text-left text-ink/80 group-hover/row:text-ink aria-[current]:font-medium aria-[current]:text-accent",
          moves && "group-hover/row:pr-10 pointer-coarse:pr-10",
          heading &&
            "text-meta font-semibold text-mute aria-[current]:font-semibold",
          (state === "Off" || state === "Empty") && !on && "text-mute",
          focusRing,
        )}
        onClick={() => onOpen(id)}
        type="button"
      >
        <span
          className={cn(
            "flex justify-between gap-3 text-ui",
            picture ? "items-center" : "items-baseline",
          )}
        >
          {picture ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="h-14 w-10.5 shrink-0 rounded-chip bg-fill object-cover object-[50%_25%]"
              src={picture}
            />
          ) : null}
          <span
            className={cn(
              "truncate",
              heading && "text-meta",
              picture && "flex-1",
            )}
          >
            <Marked query={query} text={label} />
          </span>
          {heading ? null : state === "Private" ? (
            <Lock
              aria-label="Private"
              className="size-3.5 shrink-0 self-center text-mute group-hover/row:opacity-0 pointer-coarse:opacity-100!"
            />
          ) : state ? (
            <span className="shrink-0 text-meta font-normal text-mute group-hover/row:opacity-0 group-has-focus-visible/row:opacity-0 pointer-coarse:opacity-100!">
              {state}
            </span>
          ) : null}
        </span>
        {query && !name.toLowerCase().includes(query) ? (
          <span className="mt-0.5 line-clamp-2 text-meta font-normal text-mute">
            <Marked query={query} text={snippet(text, query)} />
          </span>
        ) : null}
      </button>
      {moves ? (
        <SortableItemHandle
          className="absolute top-1/2 right-0 size-9.5 -translate-y-1/2 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          label={`Move ${label}`}
        />
      ) : null}
    </SortableItem>
  );
});
