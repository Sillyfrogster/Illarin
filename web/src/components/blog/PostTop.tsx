import type { ReactNode } from "react";
import type { PostByline } from "@/lib/api/query";
import { postPath } from "@/lib/blog-paths";
import { cn } from "@/lib/cn";
import { readCover } from "@/lib/cover-tones";
import type { PostCover } from "@/lib/post-cover";
import { PostLink } from "./PostLink";
import { PostPicture } from "./PostPicture";
import { titleBand } from "./post-title";
import { Writer } from "./Writer";

const TITLE = {
  short: "text-hero",
  medium: "text-[clamp(2.125rem,3.8vw,3.75rem)]/[1.08]",
  long: "text-[clamp(1.75rem,3vw,2.75rem)]/[1.12]",
} as const;

// the newest post stands on the front page with this same top, so opening it moves nothing
export async function PostTop({
  children,
  lead = false,
  picture,
  post,
}: {
  children?: ReactNode;
  lead?: boolean;
  picture: PostCover | null;
  post: {
    byline: PostByline;
    id: string;
    publishedAt: string;
    slug: string;
    summary: string;
    title: string;
  };
}) {
  const focus = picture ? (await readCover(picture.url)).focus : undefined;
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
          picture={{ ...picture, focus }}
          priority
        >
          <div className="post-notch">{writer}</div>
        </PostPicture>
      ) : (
        <div className="pt-6 md:pt-10">{writer}</div>
      )}
      <div className="post-columns mt-5 md:mt-6">
        <Title
          className={cn(
            "font-semibold tracking-[-0.035em] text-balance text-ink [overflow-wrap:anywhere]",
            TITLE[titleBand(post.title)],
          )}
        >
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
