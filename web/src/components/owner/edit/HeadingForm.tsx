"use client";

import { useState } from "react";
import { type Node, nameOf, renamed } from "@/lib/item-list";
import { NameField, RemoveButton } from "./fields";

// the line drawn around a name is trimmed when read, which would eat a space while typing
export function HeadingForm({
  fresh,
  many,
  node,
  onChange,
  onRemove,
}: {
  fresh: boolean;
  many: string;
  node: Node;
  onChange: (part: Partial<Node>) => void;
  onRemove: () => void;
}) {
  const kept = node.group?.name ?? nameOf(node);
  const [typed, setTyped] = useState(kept);
  const name = typed.trim() === kept.trim() ? typed : kept;
  if (node.group && !node.group.id)
    return (
      <p className="max-w-[34rem] text-mute">
        The {many} under this line are in no section.
      </p>
    );
  return (
    <div className="grid justify-items-start gap-6">
      <div className="w-full">
        <NameField
          fresh={fresh}
          label="Section name"
          onChange={(next) => {
            setTyped(next);
            onChange(renamed(node, next.trim()));
          }}
          value={name}
        />
      </div>
      <RemoveButton onClick={onRemove}>Remove section</RemoveButton>
      <p className="-mt-4 text-meta text-mute">Its {many} stay in the list.</p>
    </div>
  );
}
