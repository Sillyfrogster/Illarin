"use client";

import { PublishButton, waitingLine } from "./OwnerActions";
import { useMaybeOwner } from "./owner-context";
import { Trouble } from "./Trouble";

// sits over the panel's own buttons while the page holds something visitors cannot see
export function PublishBar() {
  const owner = useMaybeOwner();
  if (!owner) return null;
  const { saving, stale, trouble, waiting, work } = owner;
  if (stale || trouble) return <Trouble />;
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
