"use client";

import { FollowToggle } from "@/components/ui/follow-toggle";
import { useWorkFollowing } from "./state";

export function FollowControl() {
  const work = useWorkFollowing();
  if (!work) return null;
  return (
    <FollowToggle
      brings={`new versions of this ${work.typeName}`}
      change={work.change}
      following={work.follow.state === "following"}
    />
  );
}
