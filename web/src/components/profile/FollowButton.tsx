"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FollowToggle } from "@/components/ui/follow-toggle";
import { followCreator, stopFollowingCreator } from "@/lib/api/profile";
import { useAuth } from "@/lib/auth";

export function FollowButton({
  handle,
  following,
  onChange,
}: {
  handle: string;
  following: boolean;
  onChange: (following: boolean, followers: number) => void;
}) {
  const { account } = useAuth();
  if (account === null)
    return (
      <Button asChild variant="primary">
        <Link href={`/sign-in?returnTo=${encodeURIComponent(`/@${handle}`)}`}>
          Follow
        </Link>
      </Button>
    );
  return (
    <FollowToggle
      change={async (start) => {
        const { error, value } = await (start
          ? followCreator(handle)
          : stopFollowingCreator(handle));
        if (!value) return error ?? "That didn’t work. Try again.";
        onChange(value.following, value.followers);
      }}
      following={following}
      variant="primary"
    />
  );
}
