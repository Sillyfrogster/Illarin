"use client";

import { ArrowDown, ArrowUp, CornerDownLeft, Search } from "lucide-react";
import {
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";
import { Kbd } from "@/components/ui/kbd";
import { cn, popupRow } from "@/lib/cn";

type CommandItem = {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  group?: string;
};

/** CommandMenu is type to narrow, arrows and Enter to choose, with the chosen row lit grey under the keys and the pointer. The caller filters the items. */
export function CommandMenu({
  items,
  query,
  onQueryChange,
  onSelect,
  label,
  placeholder,
  empty,
  autoFocus,
  listClassName,
}: {
  items: readonly CommandItem[];
  query: string;
  onQueryChange: (query: string) => void;
  onSelect: (item: CommandItem) => void;
  label: string;
  placeholder: string;
  empty: ReactNode;
  autoFocus?: boolean;
  listClassName?: string;
}) {
  const listId = useId();
  const [active, setActive] = useState(0);
  const count = items.length;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new query is what moves the highlight back to the top
  useEffect(() => {
    setActive(0);
  }, [query]);

  function move(step: 1 | -1) {
    if (!count) return;
    const next = (active + step + count) % count;
    setActive(next);
    document
      .getElementById(`${listId}-${next}`)
      ?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && items[active]) {
      event.preventDefault();
      onSelect(items[active]);
    }
  }

  let group: string | undefined;

  return (
    <div className="flex min-h-0 flex-col">
      <div className="group/command flex h-12 shrink-0 items-center gap-2.5 border-b border-rule px-4">
        <Search
          aria-hidden="true"
          className="size-4 shrink-0 text-mute transition-colors duration-80 group-focus-within/command:text-ink"
        />
        <input
          aria-activedescendant={
            items[active] ? `${listId}-${active}` : undefined
          }
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded="true"
          aria-label={label}
          autoComplete="off"
          // biome-ignore lint/a11y/noAutofocus: the menu exists to be typed into; it opens on request
          autoFocus={autoFocus}
          className="min-w-0 flex-1 bg-transparent text-ui text-ink outline-none placeholder:text-mute focus-visible:outline-none"
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />
      </div>
      <div
        className={cn("min-h-0 flex-1 overflow-y-auto p-1.5", listClassName)}
        id={listId}
        role="listbox"
        aria-label={label}
      >
        <div className="flex flex-col">
          {items.length === 0 ? (
            <p
              aria-live="polite"
              className="px-3 py-6 text-center text-meta text-mute"
            >
              {empty}
            </p>
          ) : null}
          {items.map((item, index) => {
            const heading = item.group !== group ? item.group : undefined;
            group = item.group;
            const Icon = item.icon;
            return (
              <div className="contents" key={item.value}>
                {heading ? (
                  <p
                    aria-hidden="true"
                    className="px-3 pt-3 pb-1.5 text-label text-mute first:pt-1.5"
                  >
                    {heading}
                  </p>
                ) : null}
                {/* biome-ignore lint/a11y/useKeyWithClickEvents: the field above owns the keys, as a combobox does */}
                <div
                  aria-selected={index === active}
                  className={cn(
                    popupRow,
                    "shrink-0 gap-2.5 px-3 py-1.5 aria-selected:bg-fill-hover",
                  )}
                  id={`${listId}-${index}`}
                  onClick={() => onSelect(item)}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => {
                    if (index !== active) setActive(index);
                  }}
                  role="option"
                  tabIndex={-1}
                >
                  {Icon ? (
                    <Icon aria-hidden className="size-4 shrink-0" />
                  ) : null}
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate">{item.label}</span>
                    {item.description ? (
                      <span className="text-meta text-mute">
                        {item.description}
                      </span>
                    ) : null}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex h-10 shrink-0 items-center gap-4 border-t border-rule px-4 text-label text-mute pointer-coarse:hidden">
        <span className="flex items-center gap-1.5">
          Move
          <Kbd>
            <ArrowUp />
          </Kbd>
          <Kbd>
            <ArrowDown />
          </Kbd>
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          Choose
          <Kbd>
            <CornerDownLeft />
          </Kbd>
        </span>
      </div>
    </div>
  );
}
