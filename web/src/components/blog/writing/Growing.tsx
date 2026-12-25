"use client";

import { cn } from "@/lib/cn";

// the unseen copy of the words is what makes the field as tall as they are
export function Growing({
  className,
  id,
  label,
  maxLength,
  onChange,
  onEnter,
  placeholder,
  value,
}: {
  className?: string;
  id: string;
  label: string;
  maxLength: number;
  onChange: (value: string) => void;
  onEnter?: () => void;
  placeholder: string;
  value: string;
}) {
  return (
    <span
      className={cn(
        "grid min-w-0 *:col-start-1 *:row-start-1 *:min-w-0",
        className,
      )}
    >
      <span aria-hidden="true" className="invisible whitespace-pre-wrap">
        {`${value || placeholder} `}
      </span>
      <textarea
        aria-label={label}
        className="block size-full resize-none overflow-hidden bg-transparent p-0 [font:inherit] tracking-[inherit] text-inherit outline-none! [text-wrap:inherit] placeholder:text-mute/60"
        id={id}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value.replace(/\n/g, " "))}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onEnter?.();
        }}
        placeholder={placeholder}
        rows={1}
        value={value}
      />
    </span>
  );
}
