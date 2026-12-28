"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, Tag } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { CreatorPortrait } from "@/components/media/CreatorPortrait";
import { fetchSuggestions, workKeys } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { buildBrowseHref, tagHref } from "@/lib/browse-url";
import { cn, popupRow, popupSurface } from "@/lib/cn";
import { readSessionPreference } from "@/lib/nsfw-preference";
import { goTo } from "@/lib/use-leave-warning";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { BareCover } from "./BareCover";

const TYPING_PAUSE_MS = 150;
const LEAST = 2;

type Row = {
  group?: string;
  href: string;
  icon: ReactNode;
  key: string;
  label: string;
  note?: string;
};

function useAfterPause<T>(value: T) {
  const [paused, setPaused] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setPaused(value), TYPING_PAUSE_MS);
    return () => clearTimeout(id);
  }, [value]);
  return paused;
}

const many = (count: number) => (count === 1 ? "1 work" : `${count} works`);

export function useSearchSuggestions(written: string) {
  const { account } = useAuth();
  const router = useRouter();
  const listId = useId();
  const [lit, setLit] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const words = written.trim();
  const typed = useAfterPause(words);
  const enough = words.length >= LEAST;

  // biome-ignore lint/correctness/useExhaustiveDependencies: typing again reopens the list
  useEffect(() => {
    setDismissed(false);
    setLit(null);
  }, [written]);

  const { data } = useQuery({
    enabled: typed.length >= LEAST,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      fetchSuggestions(
        typed,
        { nsfw: account === null ? readSessionPreference() : undefined },
        signal,
      ),
    queryKey: [...workKeys.all, "suggestions", typed],
  });

  const rows: Row[] =
    enough && data
      ? [
          ...data.works.map((work) => ({
            group: "Works",
            href: workHref(work.id, work.name),
            icon: work.cover ? (
              // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
              <img
                alt=""
                className="h-12 w-9 shrink-0 rounded-chip bg-inset object-cover object-top"
                src={work.cover.url}
              />
            ) : (
              <span className="relative h-12 w-9 shrink-0 overflow-hidden rounded-chip">
                <BareCover type={work.type} />
              </span>
            ),
            key: work.id,
            label: workDisplayName(work.name),
            note: `${TYPE_LABELS[work.type]} by ${work.creator}`,
          })),
          ...data.creators.map((creator) => ({
            group: "Creators",
            href: `/@${creator.handle}`,
            icon: (
              <CreatorPortrait
                className="size-9"
                handle={creator.handle}
                picture={
                  creator.avatarUrl
                    ? { url: creator.avatarUrl, height: 36, width: 36 }
                    : undefined
                }
                size="sm"
              />
            ),
            key: `@${creator.handle}`,
            label: creator.displayName || creator.handle,
            note: many(creator.works),
          })),
          ...data.tags.map((tag) => ({
            group: "Tags",
            href: tagHref(tag.value),
            icon: <Tag aria-hidden="true" className="mx-2.5 text-mute" />,
            key: `#${tag.value}`,
            label: tag.value,
            note: many(tag.count),
          })),
          {
            href: buildBrowseHref({ q: words }),
            icon: <Search aria-hidden="true" className="mx-2.5 text-mute" />,
            key: "all",
            label: `Search for “${words}”`,
          },
        ]
      : [];
  const open = focused && !dismissed && rows.length > 1;
  const active = open && lit !== null && lit < rows.length ? lit : null;
  const optionId = (index: number) => `${listId}-${index}`;

  function choose(row: Row) {
    setDismissed(true);
    goTo(router, row.href);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setDismissed(true);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const from = active ?? (step === 1 ? -1 : 0);
      setLit((from + step + rows.length) % rows.length);
    } else if (event.key === "Enter" && active !== null) {
      event.preventDefault();
      choose(rows[active]);
    }
  }

  return {
    inputProps: {
      "aria-activedescendant": active === null ? undefined : optionId(active),
      "aria-autocomplete": "list" as const,
      "aria-controls": open ? listId : undefined,
      "aria-expanded": open,
      onBlur: () => setFocused(false),
      onFocus: () => setFocused(true),
      onKeyDown,
      role: "combobox" as const,
    },
    list: { active, choose, listId, open, optionId, rows, setLit },
  };
}

export function SearchSuggestionList({
  state: { active, choose, listId, open, optionId, rows, setLit },
}: {
  state: ReturnType<typeof useSearchSuggestions>["list"];
}) {
  if (!open) return null;
  return (
    <div
      aria-label="Suggestions"
      className={cn(
        popupSurface,
        "popup-list absolute inset-x-0 top-full mt-1.5 max-h-[min(38rem,75vh)] overflow-y-auto overscroll-contain p-1.5",
      )}
      id={listId}
      onMouseLeave={() => setLit(null)}
      role="listbox"
    >
      {rows.map((row, index) => (
        <div
          className={cn(!row.group && "mt-1.5 border-t border-rule pt-1.5")}
          key={row.key}
          role="presentation"
        >
          {row.group && row.group !== rows[index - 1]?.group ? (
            <p
              className="px-2.5 pt-2.5 pb-1 text-meta font-medium text-mute"
              role="presentation"
            >
              {row.group}
            </p>
          ) : null}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: the search field carries the keyboard through aria-activedescendant. */}
          {/* biome-ignore lint/a11y/useFocusableInteractive: focus stays in the search field, which points at the active option. */}
          <div
            aria-selected={active === index}
            className={cn(popupRow, "gap-3 py-1")}
            data-highlighted={active === index ? "" : undefined}
            id={optionId(index)}
            onClick={() => choose(row)}
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => setLit(index)}
            role="option"
          >
            {row.icon}
            <span className="flex min-w-0 flex-1 flex-col leading-snug">
              <span className="truncate font-medium">{row.label}</span>
              {row.note ? (
                <span className="truncate text-meta text-mute">{row.note}</span>
              ) : null}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
