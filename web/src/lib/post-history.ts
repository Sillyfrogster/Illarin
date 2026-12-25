import type { PostAction, PostRevision } from "@/lib/api/query";

export type HistoryEntry =
  | { kind: "edition"; at: string; revision: PostRevision }
  | { kind: "note"; at: string; action: PostAction };

const keptBy = new Set([
  "post.checkpointed",
  "post.published",
  "post.scheduled",
]);

export function historyStream(
  revisions: PostRevision[],
  actions: PostAction[],
): HistoryEntry[] {
  const editions: HistoryEntry[] = revisions.map((revision) => ({
    kind: "edition",
    at: revision.capturedAt,
    revision,
  }));
  const notes: HistoryEntry[] = actions
    .filter((action) => !keptBy.has(action.action))
    .map((action) => ({ kind: "note", at: action.at, action }));
  return [...editions, ...notes].sort(
    (one, other) => Date.parse(other.at) - Date.parse(one.at),
  );
}

export function noteWords(done: PostAction): string {
  switch (done.action) {
    case "post.created":
      return "started this post";
    case "post.revision.restored":
      return "went back to an earlier copy";
    case "post.address.corrected":
      return "changed the address";
    case "post.byline.corrected":
      return "changed the name on the post";
    case "post.schedule.replaced":
      return "changed what goes live, or when";
    case "post.schedule.cancelled":
      return "called off the schedule";
    case "post.schedule.stopped":
      return "The post didn’t go live on time";
    case "post.unpublished":
      return "unpublished the post";
    case "post.republished":
      return "published the post again";
    case "post.deleted":
      return "deleted the post";
    case "post.recovered":
      return "restored the post";
    default:
      return "changed the post";
  }
}

export function keptWords(capturedFor: string): string {
  if (capturedFor === "publish") return "Published";
  if (capturedFor === "schedule") return "Scheduled";
  return "Saved copy";
}
