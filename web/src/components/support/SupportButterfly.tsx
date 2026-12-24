import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { ageAt } from "@/lib/support";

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
  const file = `${months ? `butterfly-${ageAt(months)}` : "bill"}${size === "small" ? "-small" : ""}`;
  return (
    <span
      aria-hidden="true"
      className={cn("support-butterfly", className)}
      data-filling={fill < 100 || undefined}
      style={
        {
          "--fill": fill,
          "--picture": `url("/support/${file}.webp")`,
        } as CSSProperties
      }
    >
      <span className="support-wing" data-side="left" />
      <span className="support-wing" data-side="right" />
    </span>
  );
}
