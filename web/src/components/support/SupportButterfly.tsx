import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { butterflyPicture } from "@/lib/support";

export function SupportButterfly({
  className,
  fill = 100,
  months,
  size = "small",
}: {
  className?: string;
  fill?: number;
  months?: number;
  size?: "large" | "small";
}) {
  const picture = butterflyPicture(months, size === "small" ? "-small" : "");
  return (
    <span
      aria-hidden="true"
      className={cn("support-butterfly", className)}
      data-filling={fill < 100 || undefined}
      style={
        {
          "--fill": fill,
          "--picture": `url("${picture}")`,
        } as CSSProperties
      }
    >
      <span className="support-wing" data-side="left" />
      <span className="support-wing" data-side="right" />
    </span>
  );
}
