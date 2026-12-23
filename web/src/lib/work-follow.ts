import type { WorkFollow } from "@/lib/api/notifications";

type OfferStorage = Pick<Storage, "getItem" | "setItem">;

const NOT_NOW_PREFIX = "watch-offer-not-now:v1:";

export type FollowWords = {
  following: boolean;
  name: string;
  detail: string;
  action: string;
};

export function followWords(follow: WorkFollow, typeName: string): FollowWords {
  switch (follow.state) {
    case "following":
      return {
        following: true,
        name: "Following",
        detail: `You get a notification when this ${typeName} updates.`,
        action: "Unfollow",
      };
    case "stopped":
      return {
        following: false,
        name: "Not following",
        detail: `You unfollowed this ${typeName}.`,
        action: "Follow",
      };
    case "none":
      return {
        following: false,
        name: "Not following",
        detail: `Get a notification when this ${typeName} updates.`,
        action: "Follow",
      };
  }
}

/** Says whether to offer to follow after a download or send. */
export function offersFollow(
  follow: WorkFollow | undefined,
  notNow: boolean,
): boolean {
  return follow?.state === "none" && !notNow;
}

/** Remembers "not now" in this browser only, because a refusal kept by Illarin would record the download. */
export function rememberNotNow(workId: string, storage?: OfferStorage): void {
  try {
    (storage ?? localStorage).setItem(NOT_NOW_PREFIX + workId, "1");
  } catch {}
}

export function saidNotNow(workId: string, storage?: OfferStorage): boolean {
  try {
    return (storage ?? localStorage).getItem(NOT_NOW_PREFIX + workId) === "1";
  } catch {
    return false;
  }
}
