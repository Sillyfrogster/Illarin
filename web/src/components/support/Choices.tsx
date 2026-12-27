"use client";

import { useEffect } from "react";
import type { NameStyle } from "@/lib/api/shapes";
import { cn, focusRing } from "@/lib/cn";
import { NAME_STYLES } from "@/lib/support";
import { SupporterName } from "./SupporterName";

const color = (
  name: string,
  action: string,
  hover: string,
  accent: string,
  wash: string,
) => ({ accent, action, hover, name, wash });

export const COLORS = [
  color("Violet", "#7c3aed", "#8447ef", "#b89aff", "#302044"),
  color("Indigo", "#4f46e5", "#5a52e8", "#a5a8ff", "#232450"),
  color("Blue", "#2563eb", "#2f6df0", "#8fb8ff", "#1a2944"),
  color("Sky", "#0369a1", "#0471ad", "#7cc8f5", "#122c3c"),
  color("Teal", "#0f766e", "#0d7f76", "#63d4c6", "#12322f"),
  color("Green", "#15803d", "#168441", "#86d99b", "#173322"),
  color("Olive", "#4d7c0f", "#507f12", "#b5d56a", "#26310f"),
  color("Amber", "#b45309", "#b9580c", "#f0bd68", "#38270f"),
  color("Orange", "#c2410c", "#c7470f", "#ffab7d", "#3c2114"),
  color("Red", "#c81e1e", "#d22626", "#ff9d9d", "#3d1919"),
  color("Rose", "#be185d", "#c92368", "#ff9ec4", "#3b1a2a"),
  color("Orchid", "#a21caf", "#ab25b8", "#eb9cf5", "#371a3b"),
];
type SiteColor = (typeof COLORS)[number];

export function useSiteColor(chosen: SiteColor) {
  useEffect(() => {
    if (chosen === COLORS[0]) return;
    const page = document.documentElement.style;
    const paint = Object.entries({
      "--v-accent": chosen.accent,
      "--v-accent-wash": chosen.wash,
      "--v-action": chosen.action,
      "--v-action-hover": chosen.hover,
    });
    for (const [key, value] of paint) page.setProperty(key, value);
    return () => {
      for (const [key] of paint) page.removeProperty(key);
    };
  }, [chosen]);
}

export function NameChoice({
  onChange,
  value,
}: {
  onChange: (style: NameStyle) => void;
  value: NameStyle;
}) {
  return (
    <div className="grid w-full grid-cols-3 gap-2">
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
    <div className="grid w-fit grid-cols-6 gap-3.5">
      {COLORS.map((one) => (
        <button
          aria-label={one.name}
          aria-pressed={value === one}
          className={cn(
            "size-10 cursor-pointer rounded-full ring-offset-3 ring-offset-field aria-pressed:ring-2 aria-pressed:ring-ink",
            focusRing,
          )}
          key={one.name}
          onClick={() => onChange(one)}
          style={{ background: one.action }}
          title={one.name}
          type="button"
        />
      ))}
    </div>
  );
}
