"use client";

import { Avatar as Base } from "@base-ui/react/avatar";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** Avatar is a rounded square: the picture once it loads, the fallback until then or if it fails. */
function Avatar({ className, ...props }: ComponentProps<typeof Base.Root>) {
  return (
    <Base.Root
      className={cn(
        "relative flex size-9 shrink-0 overflow-hidden rounded-art bg-deep select-none",
        className,
      )}
      data-slot="avatar"
      {...props}
    />
  );
}

function AvatarImage({
  className,
  ...props
}: ComponentProps<typeof Base.Image>) {
  return (
    <Base.Image
      className={cn("size-full object-cover", className)}
      data-slot="avatar-image"
      {...props}
    />
  );
}

function AvatarFallback({
  className,
  ...props
}: ComponentProps<typeof Base.Fallback>) {
  return (
    <Base.Fallback
      className={cn(
        "flex size-full items-center justify-center font-medium",
        className,
      )}
      data-slot="avatar-fallback"
      {...props}
    />
  );
}

export { Avatar, AvatarFallback, AvatarImage };
