import type { CSSProperties } from "react";
import type { BrowseWork, PostArchive, PostSummary } from "@/lib/api/query";
import { postPath } from "@/lib/blog-paths";
import { bylineName } from "@/lib/byline";
import { readPostWorks } from "@/lib/post-works";
import { ArchivePages } from "./ArchivePages";
import { PostLink } from "./PostLink";
import { PostPicture } from "./PostPicture";
import { PostTop } from "./PostTop";

const HAND = 3;
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const MONTH = new Intl.DateTimeFormat("en-US", {
  month: "long",
  timeZone: "UTC",
});

type Month = { name: string; posts: PostSummary[]; year: number };

function byMonth(posts: PostSummary[]): Month[] {
  const months: Month[] = [];
  for (const post of posts) {
    const day = new Date(post.publishedAt);
    const [name, year] = [MONTH.format(day), day.getUTCFullYear()];
    const last = months.at(-1);
    if (last?.name === name && last.year === year) last.posts.push(post);
    else months.push({ name, posts: [post], year });
  }
  return months;
}

// adult works never lend a cover here, whatever the reader's own setting
export async function Front({
  address,
  archive,
  here,
}: {
  address: string;
  archive: PostArchive;
  here?: string;
}) {
  const [lead, ...rest] = archive.page === 1 ? archive.posts : [];
  const listed = lead ? rest : archive.posts;
  const bare = listed.filter((one) => !one.picture);
  const { works } = await readPostWorks(
    [...new Set(bare.flatMap((one) => one.works.slice(0, HAND)))],
    { nsfw: "hidden" },
  );
  return (
    <div className="pt-3">
      {lead ? (
        <PostTop
          lead
          picture={
            lead.picture ? { ...lead.picture, alt: lead.pictureAlt } : null
          }
          post={lead}
        />
      ) : null}
      {archive.posts.length ? null : (
        <p className="py-section text-lede text-mute">
          {here ? `No ${here.toLowerCase()} yet.` : "No posts yet."}
        </p>
      )}
      <div className="mt-20 grid gap-16 empty:hidden max-md:mt-14">
        {byMonth(listed).map((month) => (
          <section className="post-month" key={`${month.name} ${month.year}`}>
            <h2 className="post-month-name text-section font-semibold tracking-[-0.02em] text-ink">
              {month.name}{" "}
              <span className="font-normal text-mute">{month.year}</span>
            </h2>
            <ul className="m-0 grid list-none gap-12 p-0 max-md:gap-10">
              {month.posts.map((post) => (
                <Row
                  key={post.id}
                  post={post}
                  works={post.works
                    .slice(0, HAND)
                    .flatMap((id) => works.find((one) => one.id === id) ?? [])}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <ArchivePages
        address={address}
        page={archive.page}
        pages={archive.pages}
      />
    </div>
  );
}

function Row({ post, works }: { post: PostSummary; works: BrowseWork[] }) {
  const href = postPath(post.slug);
  const covers = works.filter((one) => one.cover);
  return (
    <li className="post-row group/post">
      <div className="min-w-0 md:-mt-1">
        <h3 className="text-name-l font-semibold tracking-[-0.025em] text-balance [overflow-wrap:anywhere]">
          <PostLink
            className="text-ink outline-none! group-hover/post:text-accent before:absolute before:-inset-3 before:z-1 before:rounded-card focus-visible:before:ring-2 focus-visible:before:ring-accent"
            href={href}
          >
            {post.title}
          </PostLink>
        </h3>
        {post.summary ? (
          <p className="mt-2.5 max-w-[38rem] text-article leading-relaxed text-pretty text-ink/75">
            {post.summary}
          </p>
        ) : null}
        <p className="mt-3 text-ui text-mute">
          {bylineName(post.byline)}
          {" · "}
          <time dateTime={post.publishedAt}>
            {DAY.format(new Date(post.publishedAt))}
          </time>
        </p>
      </div>
      {post.picture ? (
        <PostPicture
          className="aspect-16/10"
          href={href}
          id={post.id}
          picture={{ ...post.picture, alt: post.pictureAlt }}
        />
      ) : covers.length ? (
        <div aria-hidden="true" className="post-hand">
          {covers.map((one, at) => (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              height={one.cover?.height}
              key={one.id}
              loading="lazy"
              src={one.cover?.url}
              style={{ "--at": at, "--many": covers.length } as CSSProperties}
              width={one.cover?.width}
            />
          ))}
        </div>
      ) : null}
    </li>
  );
}
