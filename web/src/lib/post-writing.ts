import type { Post, PostMedia } from "@/lib/api/query";
import { normalizedSlug } from "@/lib/post-link";

export type DraftHeader = { mediaId: string; alt: string; caption: string };

export type Draft = {
  categoryId: string;
  title: string;
  summary: string;
  // empty while the address follows the title
  slug: string;
  body: string;
  header: DraftHeader | null;
  linkCardMediaId: string | null;
};

export type Missing = { field: string; words: string };

function followsTitle(post: Post): boolean {
  if (post.publishedAt) return false;
  const named = normalizedSlug(post.title);
  return (
    !post.slug || post.slug.replace(/-\d+$/, "") === named.replace(/-\d+$/, "")
  );
}

export function draftFromPost(post: Post): Draft {
  return {
    categoryId: post.category.id,
    title: post.title,
    summary: post.summary,
    slug: followsTitle(post) ? "" : post.slug,
    body: post.body,
    header: post.header
      ? {
          mediaId: post.header.mediaId,
          alt: post.header.alt,
          caption: post.header.caption ?? "",
        }
      : null,
    linkCardMediaId: post.linkCardMediaId ?? null,
  };
}

export function missingFrom(draft: Draft): Missing[] {
  return [
    draft.title.trim() ? null : { field: "post-title", words: "A title" },
    draft.summary.trim()
      ? null
      : { field: "post-summary", words: "A short description" },
    draft.body.trim()
      ? null
      : { field: "post-words", words: "The post itself" },
    draft.header && !draft.header.alt.trim()
      ? {
          field: "post-picture-alt",
          words: "What the picture shows, for people who can’t see it",
        }
      : null,
  ].filter((one) => one !== null);
}

export function isUntouched(post: Post): boolean {
  return (
    post.status === "draft" &&
    !post.deletion &&
    !post.title &&
    !post.summary &&
    !post.body.trim() &&
    !post.header
  );
}

export function mergedMedia(
  held: PostMedia[],
  saved: PostMedia[],
): PostMedia[] {
  const known = new Set(saved.map((one) => one.id));
  return [...saved, ...held.filter((one) => !known.has(one.id))];
}
