import type { NameStyle } from "@/lib/api/shapes";
import { cn } from "@/lib/cn";

export function SupporterName({
  children,
  still = false,
  style = "plain",
}: {
  children: string;
  still?: boolean;
  style?: NameStyle;
}) {
  if (style === "plain") return children;
  return (
    <span
      className={cn("supporter-name", !still && "supporter-name-lit")}
      data-name={style}
    >
      {children}
    </span>
  );
}
