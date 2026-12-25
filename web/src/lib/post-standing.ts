import type { Post } from "@/lib/api/query";

export type Standing =
  | "scheduled"
  | "draft"
  | "published"
  | "unpublished"
  | "deleted";

export function standingOf(post: Post): Standing {
  if (post.deletion) return "deleted";
  if (waitingSchedule(post) && post.status === "draft") return "scheduled";
  return post.status;
}

export function waitingSchedule(post: Post) {
  const state = post.schedule?.state;
  return state === "pending" || state === "publishing"
    ? post.schedule
    : undefined;
}

const NAMES: [Standing, string][] = [
  ["scheduled", "Scheduled"],
  ["draft", "Drafts"],
  ["published", "Published"],
  ["unpublished", "Unpublished"],
  ["deleted", "Deleted"],
];

const whenOf = (post: Post, standing: Standing) =>
  Date.parse(
    standing === "published"
      ? (post.publishedAt ?? post.updatedAt)
      : post.updatedAt,
  );

export function byStanding(posts: Post[]) {
  return NAMES.map(([standing, name]) => ({
    name,
    posts: posts
      .filter((one) => standingOf(one) === standing)
      .sort((one, other) =>
        standing === "scheduled"
          ? Date.parse(one.schedule?.at ?? "") -
            Date.parse(other.schedule?.at ?? "")
          : whenOf(other, standing) - whenOf(one, standing),
      ),
    standing,
  })).filter((one) => one.posts.length);
}
