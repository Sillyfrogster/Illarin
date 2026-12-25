"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readPost } from "@/lib/api/posts";
import type { Post } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";

const PostMenu = dynamic(() =>
  import("./writing/PostMenu").then((module) => module.PostMenu),
);

export function PostPageActions({ id }: { id: string }) {
  const { account, writer } = useAuth();
  const [post, setPost] = useState<Post>();
  const router = useRouter();
  const mayWrite = Boolean(account) && (writer || account?.role === "admin");
  useEffect(() => {
    let active = true;
    setPost(undefined);
    if (mayWrite)
      void readPost(id).then((answer) => {
        if (active) setPost(answer.value);
      });
    return () => {
      active = false;
    };
  }, [mayWrite, id]);
  if (!post) return null;
  return (
    <PostMenu
      onChanged={(next) => {
        setPost(next);
        router.refresh();
      }}
      post={post}
    />
  );
}
