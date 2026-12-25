import { ArrowLeft } from "lucide-react";
import { ArticleBody } from "@/components/blog/ArticleBody";
import { ArticleContents } from "@/components/blog/ArticleContents";
import { shellClasses } from "@/components/layout/Shell";
import { CreatorCard } from "@/components/profile/CreatorCard";
import { CopyButton } from "@/components/ui/copy-button";
import type { PublicPost } from "@/lib/api/query";
import { postPermalink } from "@/lib/blog-address";
import { BLOG_HOME } from "@/lib/blog-paths";
import { cn, focusRing } from "@/lib/cn";
import { postContents } from "@/lib/post-contents";
import { postCover } from "@/lib/post-cover";
import type { PostWorks as Held } from "@/lib/post-works";
import { siteUrl } from "@/lib/site-metadata";
import { MorePosts } from "./MorePosts";
import { PostLink } from "./PostLink";
import { PostPageActions } from "./PostPageActions";
import { PostTop } from "./PostTop";
import { PostWorks } from "./PostWorks";

export function Article({ post, works }: { post: PublicPost; works: Held }) {
  const contents = postContents(post.body);
  const caption = post.header?.caption;
  return (
    <article className={cn(shellClasses, "pb-chapter")}>
      <div className="flex min-h-control items-center justify-between gap-4 pt-4 pb-2">
        <PostLink
          back
          className={cn(
            "-ml-1 inline-flex min-h-control items-center gap-2 rounded-chip px-1 text-ui font-medium text-mute hover:text-ink",
            focusRing,
          )}
          href={BLOG_HOME}
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Blog
        </PostLink>
        <PostPageActions id={post.id} />
      </div>
      <div className="pt-3">
        <PostTop picture={postCover(post)} post={post}>
          {caption ? <p className="text-meta text-mute">{caption}</p> : null}
        </PostTop>
      </div>
      <div className="post-columns mt-8 items-start">
        <div className="min-w-0 max-lg:order-1">
          <ArticleBody
            body={post.body}
            media={post.media}
            site={siteUrl}
            showWorks={(ids) => <PostWorks held={works} ids={ids} />}
          />
        </div>
        <aside className="grid gap-6 lg:sticky lg:top-[calc(var(--header-height)+2rem)]">
          {contents.length ? <ArticleContents entries={contents} /> : null}
          <CopyButton
            className="w-fit max-lg:hidden"
            label="Copy the link to this post"
            text={postPermalink(post.slug)}
          >
            Copy link
          </CopyButton>
        </aside>
      </div>
      <footer className="post-columns mt-20 items-start gap-y-14! max-md:mt-14">
        <MorePosts posts={post.related} />
        {post.byline.historical ? null : (
          <div className="w-full max-w-[21.5rem] overflow-hidden rounded-card bg-plane max-lg:-order-1">
            <CreatorCard handle={post.byline.handle} />
          </div>
        )}
      </footer>
    </article>
  );
}
