"use client";

import { FollowToggle } from "@/components/ui/follow-toggle";
import { useWorkFollowing } from "./state";

export function FollowControl() {
  const work = useWorkFollowing();
  if (!work) return null;
  return (
    <FollowToggle
      change={work.change}
      following={work.follow.state === "following"}
    />
  );
}
