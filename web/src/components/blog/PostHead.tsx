import type { ReactNode } from "react";
import type { PostByline } from "@/lib/api/query";
import { postPath } from "@/lib/blog-paths";
import { cn } from "@/lib/cn";
import type { Focus } from "@/lib/cover-focus";
import type { PostCover } from "@/lib/post-cover";
import { PostLink } from "./PostLink";
import { PostPicture } from "./PostPicture";
import { titleClasses } from "./post-title";
import { Writer } from "./Writer";

export function PostHead({
  children,
  lead = false,
  picture,
  post,
}: {
  children?: ReactNode;
  lead?: boolean;
  picture: (PostCover & { focus?: Focus }) | null;
  post: {
    byline: PostByline;
    id: string;
    publishedAt?: string;
    slug: string;
    summary: string;
    title: string;
  };
}) {
  const href = lead ? postPath(post.slug) : undefined;
  const Title = lead ? "h2" : "h1";
  const writer = <Writer byline={post.byline} day={post.publishedAt} />;
  return (
    <header className={cn(lead && "post-lead group/post")}>
      {picture ? (
        <PostPicture
          className="post-wide"
          href={href}
          id={post.id}
          picture={picture}
          priority
        >
          <div className="post-notch">{writer}</div>
        </PostPicture>
      ) : (
        <div className="pt-6 md:pt-10">{writer}</div>
      )}
      <div className="post-columns mt-5 md:mt-6">
        <Title className={titleClasses(post.title)}>
          {href ? (
            <PostLink
              className="text-ink group-hover/post:text-accent"
              href={href}
            >
              {post.title}
            </PostLink>
          ) : (
            post.title
          )}
        </Title>
        <div className="grid content-start gap-4 lg:pt-2.5">
          {post.summary ? (
            <p className="text-lede leading-relaxed text-pretty text-ink/80">
              {post.summary}
            </p>
          ) : null}
          {children}
        </div>
      </div>
    </header>
  );
}
