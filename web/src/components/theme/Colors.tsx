"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import type { Palette } from "@/lib/theme-view";
import { useTheme } from "./theme-context";

const COPIED_FOR = 1600;

type Paint = (value: string) => CSSProperties | undefined;

export function Colors({ paint }: { paint?: Paint }) {
  const { palettes } = useTheme();
  const [copied, setCopied] = useState<string>();
  useEffect(() => {
    if (!copied) return;
    const wait = setTimeout(() => setCopied(undefined), COPIED_FOR);
    return () => clearTimeout(wait);
  }, [copied]);
  return (
    <Section id="colors" title="Colors">
      <div className="palettes" data-many={palettes.length > 1}>
        {palettes.map((one) => (
          <Swatches
            copied={copied}
            key={one.name}
            named={palettes.length > 1}
            onCopy={(value) =>
              navigator.clipboard.writeText(value).then(
                () => setCopied(value),
                () => {},
              )
            }
            paint={paint}
            palette={one}
          />
        ))}
      </div>
    </Section>
  );
}

function Swatches({
  copied,
  named,
  onCopy,
  paint,
  palette,
}: {
  copied?: string;
  named: boolean;
  onCopy: (value: string) => void;
  paint?: Paint;
  palette: Palette;
}) {
  return (
    <div>
      {named ? (
        <h3 className="mb-4 text-article font-semibold text-ink">
          {palette.name}
        </h3>
      ) : null}
      <ul className="palette">
        {palette.colors.map((color) => (
          <li
            key={color.name}
            style={
              {
                "--tint": color.value,
                ...paint?.(color.value),
              } as CSSProperties
            }
          >
            <button
              aria-label={`Copy ${color.name}, ${color.value}`}
              className={cn(
                "group/swatch flex w-full cursor-pointer items-center gap-3 rounded-chip text-left @2xl:block",
                focusRing,
              )}
              onClick={() => onCopy(color.value)}
              type="button"
            >
              <span className="swatch" />
              <span className="block min-w-0 @2xl:pt-3 @2xl:pr-3">
                <span className="block text-ui font-medium text-ink [overflow-wrap:anywhere]">
                  {color.name}
                </span>
                <span
                  aria-live="polite"
                  className="tint block text-meta text-mute tabular-nums group-hover/swatch:text-ink"
                >
                  {copied === color.value ? "Copied" : color.value}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
