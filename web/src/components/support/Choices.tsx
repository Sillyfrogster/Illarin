"use client";

import type { NameStyle, SiteColor } from "@/lib/api/shapes";
import { cn, focusRing } from "@/lib/cn";
import { SITE_COLORS } from "@/lib/site-color";
import { NAME_STYLES } from "@/lib/support";
import { SupporterName } from "./SupporterName";

export function NameChoice({
  onChange,
  value,
}: {
  onChange: (style: NameStyle) => void;
  value: NameStyle;
}) {
  return (
    <div className="grid w-full grid-cols-3 gap-2 bigtext:grid-cols-2">
      {NAME_STYLES.map((one) => (
        <button
          aria-pressed={value === one.value}
          className={cn(
            "h-11 cursor-pointer rounded-control bg-fill px-2 text-article font-semibold text-ink hover:bg-fill-hover aria-pressed:ring-2 aria-pressed:ring-accent",
            focusRing,
          )}
          key={one.value}
          onClick={() => onChange(one.value)}
          type="button"
        >
          <SupporterName still style={one.value}>
            {one.label}
          </SupporterName>
        </button>
      ))}
    </div>
  );
}

export function ColorChoice({
  onChange,
  value,
}: {
  onChange: (color: SiteColor) => void;
  value: SiteColor;
}) {
  return (
    <div className="grid w-fit grid-cols-6 gap-3.5 bigtext:grid-cols-3">
      {SITE_COLORS.map((one) => (
        <button
          aria-label={one.label}
          aria-pressed={value === one.value}
          className={cn(
            "size-10 cursor-pointer bg-action rounded-full ring-offset-3 ring-offset-field aria-pressed:ring-2 aria-pressed:ring-ink",
            focusRing,
          )}
          data-color={one.value}
          key={one.value}
          onClick={() => onChange(one.value)}
          title={one.label}
          type="button"
        />
      ))}
    </div>
  );
}
