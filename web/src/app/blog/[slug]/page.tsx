import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { Article } from "@/components/blog/Article";
import { DiscordCard } from "@/components/layout/DiscordCard";
import { fetchPublishedPost } from "@/lib/api/query";
import { postMetadata, postStructuredData } from "@/lib/blog-metadata";
import { postPath } from "@/lib/blog-paths";
import { readPostWorks, worksIn } from "@/lib/post-works";
import { metadataFor, siteUrl } from "@/lib/site-metadata";

const loadPost = cache(async (slug: string) =>
  fetchPublishedPost(decodeURIComponent(slug)),
);

export async function generateMetadata({
  params,
}: PageProps<"/blog/[slug]">): Promise<Metadata> {
  return metadataFor(loadPost((await params).slug), postMetadata);
}

export default async function PostPage({ params }: PageProps<"/blog/[slug]">) {
  const requested = (await params).slug;
  const post = await loadPost(requested);
  if (!post) notFound();
  if (decodeURIComponent(requested) !== post.slug) {
    permanentRedirect(postPath(post.slug));
  }
  return (
    <>
      <DiscordCard page={postPath(post.slug)} />
      <script type="application/ld+json">{postStructuredData(post)}</script>
      <Article
        post={post}
        works={
          await readPostWorks(worksIn(post.body, siteUrl), {
            cookie: (await cookies()).toString(),
          })
        }
      />
    </>
  );
}
