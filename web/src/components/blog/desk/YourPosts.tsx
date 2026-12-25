"use client";

import { Shell } from "@/components/layout/Shell";
import { Gate } from "@/components/ui/gate";
import { PageWaiting } from "@/components/ui/waiting";
import { useAuth } from "@/lib/auth";
import { NewPost, PostList } from "./PostList";

export function YourPosts() {
  const { account, writer } = useAuth();
  if (account === undefined)
    return <PageWaiting>Checking your account…</PageWaiting>;
  if (!account || (!writer && account.role !== "admin"))
    return (
      <Shell className="pt-14">
        <Gate
          action={account ? "Read the blog" : "Sign in"}
          heading={
            account ? "You don’t write for the blog" : "Sign in to write"
          }
          href={account ? "/blog" : "/sign-in"}
          line="Only admins and the people they choose write for the blog."
        />
      </Shell>
    );
  return (
    <Shell className="pt-8 pb-chapter md:pt-10">
      <div className="flex items-center justify-between gap-4 pb-8">
        <h1 className="text-title font-semibold tracking-[-0.025em] text-ink">
          Your posts
        </h1>
        <NewPost />
      </div>
      <PostList />
    </Shell>
  );
}
