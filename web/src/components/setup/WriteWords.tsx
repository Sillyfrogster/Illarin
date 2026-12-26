"use client";

import { lazy, Suspense, useRef, useState } from "react";
import { RichText } from "@/components/ui/RichText";
import { cn, focusRing } from "@/lib/cn";

const Writer = lazy(() =>
  import("@/components/ui/writer/Writer").then((all) => ({
    default: all.Writer,
  })),
);

const BOX = "setup-reading rounded-control bg-inset p-4 text-ink/90";

export function WriteWords({
  label,
  onText,
  placeholder,
  value,
}: {
  label: string;
  onText: (text: string) => void;
  placeholder: string;
  value: string;
}) {
  const [writing, setWriting] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  if (!writing)
    return (
      <div className="relative">
        <div className={cn(BOX, "min-h-24")}>
          {value.trim() ? (
            <RichText text={value} />
          ) : (
            <p className="text-mute">{placeholder}</p>
          )}
        </div>
        <button
          aria-label={value.trim() ? `Edit: ${label}` : `Write: ${label}`}
          className={cn(
            "absolute inset-0 cursor-text rounded-control hover:ring-2 hover:ring-accent/45",
            focusRing,
          )}
          onClick={() => setWriting(true)}
          type="button"
        />
      </div>
    );
  const leave = () =>
    setTimeout(() => {
      const now = document.activeElement;
      const within =
        box.current?.contains(now) || now?.closest("[data-writer-panel]");
      if (box.current && document.hasFocus() && !within) setWriting(false);
    });
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: It only hears the writing inside it lose focus.
    <div
      className="rounded-control ring-2 ring-accent"
      onBlur={leave}
      ref={box}
    >
      <Suspense
        fallback={
          <div className={cn(BOX, "min-h-24")}>
            <RichText text={value} />
          </div>
        }
      >
        <Writer
          autoFocus
          className={cn(BOX, "[--writer-height:3lh]")}
          kit="page"
          label={label}
          onDone={() => setWriting(false)}
          onText={onText}
          placeholder={placeholder}
          start={{ at: value.length }}
          value={value}
        />
      </Suspense>
    </div>
  );
}
