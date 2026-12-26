"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const badgeVariants = cva(
  "inline-flex max-w-full items-center gap-1.5 rounded-chip font-ui font-medium [overflow-wrap:anywhere]",
  {
    variants: {
      tone: {
        quiet: "bg-fill text-ink",
        accent: "bg-accent-wash text-accent",
        stop: "bg-stop-wash text-stop",
      },
      size: {
        default: "min-h-6 px-2.5 py-0.5 text-label",
        compact: "min-h-5 px-2 text-label",
      },
    },
    defaultVariants: { tone: "quiet", size: "default" },
  },
);

type BadgeProps = ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

/** Badge is a filled chip in the site's tones: a tag, a status or a small label. */
function Badge({ className, tone, size, ...props }: BadgeProps) {
  return (
    <span
      className={cn(badgeVariants({ tone, size }), className)}
      data-slot="badge"
      {...props}
    />
  );
}

export { Badge };
