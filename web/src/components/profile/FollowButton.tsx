"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FollowToggle } from "@/components/ui/follow-toggle";
import { followCreator, stopFollowingCreator } from "@/lib/api/profile";
import { useAuth } from "@/lib/auth";
import { keepFollow, signInHref, takeKeptFollow } from "@/lib/sign-in";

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
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (account && takeKeptFollow(handle)) setAsked(!following);
  }, [account, following, handle]);
  if (account === null)
    return (
      <Button
        render={
          <Link
            href={signInHref(`/@${handle}`, "follow")}
            onClick={() => keepFollow(handle)}
          />
        }
        variant="primary"
      >
        Follow
      </Button>
    );
  return (
    <FollowToggle
      brings="their new works"
      change={async (start) => {
        const { error, value } = await (start
          ? followCreator(handle)
          : stopFollowingCreator(handle));
        if (!value) return error ?? "That didn’t work. Try again.";
        onChange(value.following, value.followers);
      }}
      following={following}
      startNow={asked}
      variant="primary"
    />
  );
}
