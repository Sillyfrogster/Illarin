"use client";

import { Button } from "@/components/ui/button";
import { PublishButton, waitingLine } from "./OwnerActions";
import { useMaybeOwner } from "./owner-context";

// sits over the panel's own buttons while the page holds something visitors cannot see
export function PublishBar() {
  const owner = useMaybeOwner();
  if (!owner) return null;
  const { saving, settle, stale, trouble, waiting, work } = owner;
  if (stale || trouble)
    return (
      <div
        className="flex items-center justify-between gap-4 border-t border-rule bg-stop-wash px-5 py-3"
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
  if (!waiting) return null;
  return (
    <div className="flex items-center justify-between gap-4 border-t border-rule px-5 py-3">
      <p aria-live="polite" className="text-meta text-mute">
        {saving ? "Saving" : waitingLine(waiting, work)}
      </p>
      <PublishButton />
    </div>
  );
}
