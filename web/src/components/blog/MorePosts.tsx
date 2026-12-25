import type { PostSummary } from "@/lib/api/query";
import { postPath } from "@/lib/blog-paths";
import { bylineName } from "@/lib/byline";
import { readableDate } from "@/lib/dates";
import { PostLink } from "./PostLink";
import { PostPicture } from "./PostPicture";

export function MorePosts({ posts }: { posts: PostSummary[] }) {
  if (!posts.length) return <div />;
  return (
    <section>
      <h2 className="text-section font-semibold tracking-[-0.02em] text-ink">
        More posts
      </h2>
      <ul className="m-0 mt-6 grid max-w-[44rem] list-none gap-8 p-0">
        {posts.map((post) => (
          <li
            className="post-row group/post grid-cols-[minmax(0,1fr)_9rem]! items-center gap-6! max-md:grid-cols-[minmax(0,1fr)_6.5rem]!"
            key={post.id}
          >
            <div className="min-w-0">
              <h3 className="text-name-s font-semibold tracking-[-0.015em] text-balance [overflow-wrap:anywhere]">
                <PostLink
                  className="text-ink outline-none! group-hover/post:text-accent before:absolute before:-inset-2 before:z-1 before:rounded-control focus-visible:before:ring-2 focus-visible:before:ring-accent"
                  href={postPath(post.slug)}
                >
                  {post.title}
                </PostLink>
              </h3>
              <p className="mt-1.5 text-ui text-mute">
                {bylineName(post.byline)} ·{" "}
                <time className="whitespace-nowrap" dateTime={post.publishedAt}>
                  {readableDate(post.publishedAt)}
                </time>
              </p>
            </div>
            {post.picture ? (
              <PostPicture
                className="order-none! aspect-16/10 rounded-art!"
                href={postPath(post.slug)}
                id={post.id}
                picture={{ ...post.picture, alt: post.pictureAlt }}
              />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
