import { cn } from "@/lib/cn";

const SIZE = {
  short: "text-hero",
  medium: "text-[clamp(2.125rem,3.8vw,3.75rem)]/[1.08]",
  long: "text-[clamp(1.75rem,3vw,2.75rem)]/[1.12]",
} as const;

function titleBand(title: string): keyof typeof SIZE {
  if (title.length > 78) return "long";
  if (title.length > 42) return "medium";
  return "short";
}

export const titleClasses = (title: string) =>
  cn(
    "font-semibold tracking-[-0.035em] text-balance text-ink [overflow-wrap:anywhere]",
    SIZE[titleBand(title)],
  );
