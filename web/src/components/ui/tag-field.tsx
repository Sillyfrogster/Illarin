"use client";

import { X } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import { useFieldControl } from "@/components/ui/field";
import { fieldSurface } from "@/components/ui/input";
import { cn, focusRing } from "@/lib/cn";

// a pattern such as /a{1,2}/ can hold commas, so a comma only ends plain text
export function TagField({
  tags,
  onAdd,
  onRemove,
  id,
  className,
  placeholder = "Add a tag",
  "aria-describedby": describedBy,
  "aria-label": label,
  "aria-invalid": invalid,
}: {
  tags: readonly string[];
  onAdd: (tag: string) => boolean;
  onRemove: (index: number) => void;
  id?: string;
  className?: string;
  placeholder?: string;
  "aria-describedby"?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}) {
  const field = useFieldControl({
    id,
    "aria-describedby": describedBy,
    "aria-invalid": invalid,
  });
  const [text, setText] = useState("");

  function add() {
    if (text.trim() && onAdd(text.trim())) setText("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || (event.key === "," && !text.startsWith("/"))) {
      event.preventDefault();
      add();
      return;
    }
    if (event.key === "Backspace" && text === "" && tags.length > 0) {
      event.preventDefault();
      setText(tags[tags.length - 1]);
      onRemove(tags.length - 1);
    }
  }

  return (
    <div
      className={cn(
        fieldSurface,
        "flex min-h-control w-full min-w-0 flex-wrap items-center gap-1 p-1 has-[input:focus-visible]:border-accent has-[[aria-invalid=true]]:border-stop",
        className,
      )}
    >
      {tags.map((tag, index) => (
        <span
          className="inline-flex h-control-compact max-w-full items-center gap-0.5 rounded-chip bg-field pl-2 text-meta text-ink"
          // biome-ignore lint/suspicious/noArrayIndexKey: A file can hold the same keyword twice.
          key={`${tag}-${index}`}
        >
          <span className="truncate">{tag}</span>
          <button
            aria-label={`Remove ${tag}`}
            className={cn(
              "inline-grid aspect-square h-full shrink-0 cursor-pointer place-items-center rounded-chip text-mute transition-colors duration-80 hover:text-ink",
              focusRing,
            )}
            onClick={() => onRemove(index)}
            type="button"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      ))}
      <input
        aria-label={label}
        {...field}
        className="h-control-compact min-w-24 flex-1 bg-transparent px-2 outline-none placeholder:text-mute focus-visible:outline-none"
        enterKeyHint="done"
        onBlur={add}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={tags.length ? "" : placeholder}
        value={text}
      />
    </div>
  );
}
