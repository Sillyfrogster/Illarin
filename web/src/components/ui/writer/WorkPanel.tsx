"use client";

import type { EditorView } from "@codemirror/view";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type RefObject, useState } from "react";
import { fetchSuggestions } from "@/lib/api/query";
import { useOrigins } from "@/lib/origins";
import { useLate } from "@/lib/use-late";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { CommandMenu } from "../command-menu";
import { PopoverContent } from "../popover";
import { insertBlock } from "./commands";

const LEAST = 2;

export function WorkPanel({
  anchor,
  onClose,
  view,
}: {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  view: EditorView;
}) {
  const { site } = useOrigins();
  const [query, setQuery] = useState("");
  const find = useLate(query);
  const enough = find.length >= LEAST;
  const { data } = useQuery({
    enabled: enough,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => fetchSuggestions(find, {}, signal),
    queryKey: ["writer", "works", find],
  });
  const works = enough ? (data?.works ?? []) : [];
  return (
    <PopoverContent
      align="start"
      anchor={anchor}
      className="p-0"
      data-writer-panel=""
      finalFocus={() => view.contentDOM}
    >
      <CommandMenu
        autoFocus
        empty={
          query.trim().length < LEAST
            ? "Type part of a work’s name."
            : data
              ? "No work has that name."
              : "Looking…"
        }
        items={works.map((one) => ({
          description: `${TYPE_LABELS[one.type]} by ${one.creator}`,
          icon: () =>
            one.cover ? (
              // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
              <img
                alt=""
                className="h-12 w-9 shrink-0 rounded-chip bg-inset object-cover object-top"
                src={one.cover.url}
              />
            ) : (
              <span className="h-12 w-9 shrink-0 rounded-chip bg-inset" />
            ),
          label: workDisplayName(one.name),
          value: new URL(workHref(one.id, one.name), site).href,
        }))}
        label="Find a work"
        listClassName="max-h-[19rem]"
        onQueryChange={setQuery}
        onSelect={(item) => {
          insertBlock(view, item.value);
          onClose();
        }}
        placeholder="A work’s name"
        query={query}
      />
    </PopoverContent>
  );
}
