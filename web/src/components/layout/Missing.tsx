"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Doorway } from "@/components/account/Doorway";
import { TALL } from "@/components/account/fields";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { BLOG_HOME } from "@/lib/blog-paths";
import { uploadCovers } from "@/lib/popular-works";
import { signInHref } from "@/lib/sign-in";

type Lost = { line?: string; signIn?: string; title: string };

function lostAt(pathname: string): Lost {
  const [, first = "", second] = pathname.split("/");
  if (first === "a" && second)
    return {
      line: "It may have been deleted, or it isn’t published.",
      signIn: "If it’s yours, sign in to open it.",
      title: "This work isn’t here",
    };
  if (first === "blog" && second)
    return {
      line: "It may have been unpublished.",
      title: "This post isn’t here",
    };
  if (first === "staff")
    return {
      signIn: "Sign in if your account can open it.",
      title: "This page isn’t here",
    };
  const handle = decodeURIComponent(first);
  if (handle.startsWith("@") && !second)
    return {
      line: "They may have changed their handle.",
      title: `There’s no ${handle} on Illarin`,
    };
  return {
    line: "The address may be wrong, or the page has moved.",
    title: "This page isn’t here",
  };
}

// covers load in the browser, since the server renders this page along with every other one
export function Missing() {
  const pathname = usePathname();
  const { account } = useAuth();
  const { data: covers = [] } = useQuery({
    queryFn: () => uploadCovers(),
    queryKey: ["works", "popular-covers"],
    staleTime: Number.POSITIVE_INFINITY,
  });
  const { line, signIn, title } = lostAt(pathname);
  const asks = signIn && account === null;
  const blog = pathname.startsWith(BLOG_HOME);
  return (
    <Doorway
      covers={covers}
      line={[line, asks && signIn].filter(Boolean).join(" ")}
      title={title}
    >
      <Button
        render={<Link href={blog ? BLOG_HOME : "/browse"} />}
        className={TALL}
        variant="primary"
      >
        {blog ? "All posts" : "Browse"}
      </Button>
      {asks ? (
        <Button render={<Link href={signInHref(pathname)} />} className={TALL}>
          Sign in
        </Button>
      ) : null}
    </Doorway>
  );
}
