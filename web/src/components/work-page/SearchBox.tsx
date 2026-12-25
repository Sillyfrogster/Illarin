"use client";

import { Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { usePage } from "./page-context";

export function SearchBox({
  className,
  label,
  many: called,
  onChange,
  total,
  value,
}: {
  className?: string;
  label: string;
  many?: string;
  onChange: (value: string) => void;
  total: number;
  value: string;
}) {
  const { content } = usePage();
  const many = called ?? content.called.many;
  return (
    <label
      className={cn(
        "flex h-11 items-center gap-3 rounded-(--radius-control) bg-fill px-4 text-mute focus-within:text-ink focus-within:ring-2 focus-within:ring-accent",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <input
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-ui text-ink outline-none! placeholder:text-mute"
        onChange={(event) => onChange(event.target.value)}
        placeholder={`Search ${total.toLocaleString("en-US")} ${many}`}
        type="search"
        value={value}
      />
    </label>
  );
}
