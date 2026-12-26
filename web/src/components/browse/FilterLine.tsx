"use client";

import { ChevronDown, Eye, EyeOff } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  ADULT_CHOICES,
  ANY_APP,
} from "@/components/preferences/PreferenceChoices";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  BrowseFilters,
  BrowsePage,
  BrowseSort,
  BrowseType,
  NsfwPreference,
} from "@/lib/api/query";
import { toggleTag, usualSort } from "@/lib/browse-url";
import { cn } from "@/lib/cn";
import { tagGroups } from "@/lib/tag-groups";

const FEWEST_TAGS = 2;
const ONE_COLUMN = 6;

const ADULT_WORDS: Record<NsfwPreference, string> = {
  hidden: "Adult hidden",
  blurred: "Adult blurred",
  shown: "Adult shown",
};

const SORTS: { value: BrowseSort; label: string; note?: string }[] = [
  { value: "match", label: "Best match" },
  { value: "recent", label: "Newest" },
  { value: "downloads", label: "Most downloaded", note: "Last 30 days" },
];

// the kinds where the app decides whether a work is any use
const BY_APP: BrowseType[] = ["preset", "theme", "extension", "pack"];

export function FilterLine({
  adultOpen,
  asksAge,
  filters,
  locked,
  navigate,
  overview,
  preference,
  setAdultOpen,
  setApp,
  setPreference,
  settled,
}: {
  adultOpen: boolean;
  asksAge: (choice: NsfwPreference) => boolean;
  filters: BrowseFilters;
  locked: boolean;
  navigate: (next: BrowseFilters) => void;
  overview: BrowsePage | undefined;
  preference: NsfwPreference;
  setAdultOpen: (open: boolean) => void;
  setApp: (app: string) => void;
  setPreference: (next: NsfwPreference) => void;
  settled: boolean;
}) {
  const held = filters.tag ?? [];
  const known = (overview?.tags ?? []).map((tag) => tag.value);
  const seen = useSeenTags(
    `${filters.type} ${filters.q}`,
    [...held, ...known],
    settled,
  );
  const groups = tagGroups(seen, filters.type);
  const app = overview?.apps.find((one) => one.id === overview.app);
  const sorts = SORTS.filter((one) => one.value !== "match" || filters.q);
  const sort = filters.sort ?? usualSort(filters);

  return (
    <fieldset className="m-0 flex min-w-0 items-center gap-1 border-0 p-0 max-lg:-ml-3 max-lg:overflow-x-auto max-lg:[scrollbar-width:none] max-sm:gap-0 max-sm:[&_button]:px-2.5 max-sm:[&_.lucide-chevron-down]:hidden">
      <legend className="sr-only">Filters</legend>
      {groups.map(({ name, tags }) => (
        <Pick
          clear={() =>
            navigate({
              ...filters,
              tag: held.filter((tag) => !tags.includes(tag)),
            })
          }
          held={held.filter((tag) => tags.includes(tag))}
          key={name}
          known={known}
          name={name}
          toggle={(tag) => navigate(toggleTag(filters, tag))}
          tags={tags}
        />
      ))}
      {app || (filters.type && BY_APP.includes(filters.type)) ? (
        <Choice
          chosen={Boolean(app)}
          heading="Works in"
          label={app?.label ?? "App"}
          locked={locked || !overview}
          name="App"
          onChange={setApp}
          options={[
            { value: ANY_APP, label: "Any app" },
            ...(overview?.apps ?? []).map(({ id, label }) => ({
              value: id,
              label,
            })),
          ]}
          value={app?.id ?? ANY_APP}
        />
      ) : null}
      <Choice
        heading="Sort by"
        label={sorts.find((one) => one.value === sort)?.label ?? "Newest"}
        name="Order"
        onChange={(value) =>
          navigate({
            ...filters,
            sort:
              value === usualSort(filters) ? undefined : (value as BrowseSort),
          })
        }
        options={sorts}
        value={sort}
      />
      <Choice
        heading="Adult work"
        icon={
          preference === "shown" ? (
            <Eye aria-hidden="true" />
          ) : (
            <EyeOff aria-hidden="true" />
          )
        }
        label="18+"
        locked={locked}
        name={ADULT_WORDS[preference]}
        onChange={(next) => setPreference(next as NsfwPreference)}
        onOpenChange={setAdultOpen}
        open={adultOpen}
        options={ADULT_CHOICES.map((one) =>
          asksAge(one.value)
            ? { ...one, note: `${one.note} I’m 18 or older.` }
            : one,
        )}
        value={preference}
      />
    </fieldset>
  );
}

// a list keeps its choices as the works narrow, so nothing moves under the pointer
function useSeenTags(list: string, tags: string[], settled: boolean) {
  const [seen, setSeen] = useState<{ list: string; tags: string[] }>();
  const before = seen?.list === list ? seen.tags : [];
  const all = [...new Set([...before, ...tags])];
  if (settled && (seen?.list !== list || all.length > before.length))
    setSeen({ list, tags: all });
  return all;
}

// a creator's own tag keeps the letters it was written in
function Pick({
  clear,
  held,
  known,
  name,
  tags,
  toggle,
}: {
  clear: () => void;
  held: string[];
  known: string[];
  name: string;
  tags: string[];
  toggle: (tag: string) => void;
}) {
  if (!held.length && tags.length < FEWEST_TAGS) return null;
  const columns = tags.length > ONE_COLUMN ? 2 : 1;
  const word =
    name === "Tags" ? undefined : "inline-block first-letter:uppercase";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            className={cn(
              "group max-w-56 gap-1.5 px-3",
              held.length && "text-accent",
            )}
            variant="ghost"
          />
        }
      >
        {held.length ? <span className="sr-only">{name}: </span> : null}
        <span className={cn("truncate", held.length && word)}>
          {held.join(", ") || name}
        </span>
        <Chevron />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className={columns > 1 ? "w-[min(23rem,calc(100vw-2rem))]" : undefined}
      >
        <div className="flex h-8 shrink-0 items-center justify-between">
          <DropdownMenuLabel>{name}</DropdownMenuLabel>
          {held.length ? (
            <DropdownMenuItem
              className="min-h-7 text-meta font-medium"
              onClick={clear}
            >
              Clear
            </DropdownMenuItem>
          ) : null}
        </div>
        <div
          className="grid auto-cols-fr grid-flow-col"
          style={{
            gridTemplateRows: `repeat(${Math.ceil(tags.length / columns)}, auto)`,
          }}
        >
          {tags.map((tag) => (
            <DropdownMenuCheckboxItem
              checked={held.includes(tag)}
              disabled={!held.includes(tag) && !known.includes(tag)}
              key={tag}
              onCheckedChange={() => toggle(tag)}
            >
              <span className={cn("min-w-0 truncate", word)}>{tag}</span>
            </DropdownMenuCheckboxItem>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const Chevron = () => (
  <ChevronDown
    aria-hidden="true"
    className="opacity-60 transition-transform duration-160 group-aria-expanded:rotate-180"
  />
);

function Choice({
  chosen = false,
  heading,
  icon,
  label,
  locked = false,
  name,
  onChange,
  onOpenChange,
  open,
  options,
  value,
}: {
  chosen?: boolean;
  heading: string;
  icon?: ReactNode;
  label: string;
  locked?: boolean;
  name: string;
  onChange: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  options: { value: string; label: string; note?: string }[];
  value: string;
}) {
  return (
    <DropdownMenu onOpenChange={onOpenChange} open={open}>
      <DropdownMenuTrigger
        render={
          <Button
            className={cn(
              "group gap-1.5 px-3 has-[>svg:first-child]:pl-3",
              chosen && "text-accent",
            )}
            variant="ghost"
          />
        }
        disabled={locked}
      >
        {icon}
        <span className="sr-only">{name}: </span>
        {label}
        <Chevron />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-max max-w-[min(18rem,calc(100vw-2rem))]"
      >
        <DropdownMenuLabel>{heading}</DropdownMenuLabel>
        <DropdownMenuRadioGroup onValueChange={onChange} value={value}>
          {options.map((option) => (
            <DropdownMenuRadioItem
              className={option.note ? "py-2" : undefined}
              key={option.value}
              value={option.value}
            >
              <span className="flex flex-col">
                <span className={option.note ? "font-medium" : undefined}>
                  {option.label}
                </span>
                {option.note ? (
                  <span className="text-meta text-mute">{option.note}</span>
                ) : null}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
