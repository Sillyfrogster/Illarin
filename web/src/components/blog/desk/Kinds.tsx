"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { useState } from "react";
import { Waiting } from "@/components/staff/parts";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { toast } from "@/components/ui/toast";
import {
  orderCategories,
  readCategories,
  updateCategory,
} from "@/lib/api/blog";
import type { BlogCategory } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { moved } from "@/lib/reorder";

const KINDS = ["staff", "blog", "kinds"];
const TROUBLE = "That wasn’t saved. Try again.";

const useKinds = () =>
  useQuery({
    queryFn: async () => {
      const { error, value } = await readCategories();
      if (!value) throw new Error(error);
      return value.categories;
    },
    queryKey: KINDS,
  });

// the tabs of the blog, which also narrow the list under them
export function Kinds({
  kind,
  onKind,
}: {
  kind: string;
  onKind: (kind: string) => void;
}) {
  const client = useQueryClient();
  const { data, error, refetch } = useKinds();
  const used = data?.filter((one) => !one.retired) ?? [];
  const unused = data?.filter((one) => one.retired) ?? [];
  const show = (kinds: BlogCategory[]) => client.setQueryData(KINDS, kinds);

  async function move(from: number, to: number) {
    const before = data ?? [];
    const next = [...moved(used, from, to), ...unused];
    show(next);
    const { value } = await orderCategories(next.map((one) => one.id));
    if (value) show(value.categories);
    else {
      show(before);
      toast.error(TROUBLE);
    }
  }

  async function change(
    kind: BlogCategory,
    patch: { label?: string; retired?: boolean },
  ) {
    const { error, value } = await updateCategory(kind.id, patch);
    if (!value) toast.error(error ?? TROUBLE);
    await client.invalidateQueries({ queryKey: KINDS });
    void client.invalidateQueries({ queryKey: ["blog", "workspace"] });
    return Boolean(value);
  }

  return (
    <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {[{ id: "", label: "All posts" }, ...used].map((one) => (
        <button
          aria-pressed={kind === one.id}
          className={cn(
            "h-control shrink-0 cursor-pointer rounded-control px-3.5 text-ui font-medium text-mute transition-colors duration-80 hover:text-ink aria-pressed:bg-fill-hover aria-pressed:text-ink",
            focusRing,
          )}
          key={one.id}
          onClick={() => onKind(one.id)}
          type="button"
        >
          {one.label}
        </button>
      ))}
      <Popover>
        <PopoverTrigger
          render={
            <Button aria-label="Change the kinds" size="icon" variant="ghost" />
          }
        >
          <Settings2 aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[min(25rem,calc(100vw-2rem))] p-0"
        >
          <h2 className="px-4 pt-4 text-article font-semibold text-ink">
            Kinds of post
          </h2>
          <p className="px-4 pt-1 pb-2 text-meta leading-normal text-mute">
            The tabs on the blog, in this order. Click a name to change it.
          </p>
          {data ? (
            <div className="px-2 pb-3">
              <Sortable
                ids={used.map((one) => one.id)}
                labels={(id) => used.find((one) => one.id === id)?.label ?? ""}
                onMove={(from, to) => void move(from, to)}
              >
                <ul className="m-0 grid list-none p-0">
                  {used.map((one) => (
                    <SortableItem
                      className="flex items-center gap-1"
                      id={one.id}
                      key={one.id}
                    >
                      <SortableItemHandle label={`Move ${one.label}`} />
                      <Name
                        kind={one}
                        onSave={(label) => change(one, { label })}
                      />
                      {used.length > 1 ? (
                        <Button
                          aria-label={`Stop using ${one.label}`}
                          onClick={() => void change(one, { retired: true })}
                          size="compact"
                          variant="ghost"
                        >
                          Stop using
                        </Button>
                      ) : null}
                    </SortableItem>
                  ))}
                </ul>
              </Sortable>
              {unused.map((one) => (
                <div
                  className="flex min-h-control items-center gap-1 pl-13 text-ui text-mute"
                  key={one.id}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {one.label}, not used for new posts
                  </span>
                  <Button
                    aria-label={`Use ${one.label} again`}
                    onClick={() => void change(one, { retired: false })}
                    size="compact"
                    variant="ghost"
                  >
                    Use again
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <Waiting error={error} retry={refetch} />
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

function Name({
  kind,
  onSave,
}: {
  kind: BlogCategory;
  onSave: (label: string) => Promise<boolean>;
}) {
  const [label, setLabel] = useState(kind.label);
  return (
    <input
      aria-label={`Name of ${kind.label}`}
      className={cn(
        "h-control min-w-0 flex-1 rounded-control bg-transparent px-2 text-ui font-medium text-ink outline-none!",
        "hover:bg-fill focus:bg-fill focus:ring-1 focus:ring-accent",
      )}
      maxLength={48}
      onBlur={async () => {
        const next = label.trim();
        if (!next || next === kind.label) return setLabel(kind.label);
        if (!(await onSave(next))) setLabel(kind.label);
      }}
      onChange={(event) => setLabel(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
      value={label}
    />
  );
}
