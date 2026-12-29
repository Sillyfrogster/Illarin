"use client";

import { PublishButton } from "./OwnerActions";
import { useMaybeOwner } from "./owner-context";
import { Trouble } from "./Trouble";

export function PanelTrouble() {
  const owner = useMaybeOwner();
  return owner?.stale || owner?.trouble ? <Trouble /> : null;
}

export function PanelPublish() {
  const owner = useMaybeOwner();
  if (!owner || owner.stale || owner.trouble) return null;
  return (
    <>
      <span aria-live="polite" className="sr-only">
        {owner.saving ? "Saving" : ""}
      </span>
      <PublishButton />
    </>
  );
}
