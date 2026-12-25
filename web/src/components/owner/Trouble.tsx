"use client";

import { Button } from "@/components/ui/button";
import { useOwner } from "./owner-context";

export function Trouble() {
  const { settle, stale, trouble } = useOwner();
  if (!stale && !trouble) return null;
  return (
    <div
      className="flex items-center justify-between gap-4 border-y border-rule bg-stop-wash px-5 py-3"
      role="alert"
    >
      <p className="text-meta text-ink">
        {stale
          ? "This page changed somewhere else. Reload to keep editing."
          : trouble}
      </p>
      <Button
        onClick={() => (stale ? location.reload() : void settle())}
        size="compact"
      >
        {stale ? "Reload" : "Try again"}
      </Button>
    </div>
  );
}
