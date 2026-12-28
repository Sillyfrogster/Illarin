import { ask } from "./request";

import type {
  Notification,
  NotificationCursor,
  NotificationList,
  NotificationType,
  StoppedNotifications,
  WorkFollow,
} from "./shapes";
export type { WorkFollow, Notification, NotificationCursor, NotificationList };

export const notificationKeys = {
  all: ["notifications"] as const,
  unread: (handle: string) => ["notifications", handle, "unread"] as const,
  inbox: (handle: string) => ["notifications", handle, "inbox"] as const,
  stopped: (handle: string) => ["notifications", handle, "stopped"] as const,
};

const UNREADABLE = "Your notifications didn't load.";

/** Reads one page of the signed-in account's inbox, newest first. */
export async function readNotifications(
  limit: number,
  cursor?: NotificationCursor | null,
  signal?: AbortSignal,
): Promise<NotificationList> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor) {
    query.set("before", cursor.before);
    query.set("beforeId", cursor.beforeId);
  }
  const answer = await ask<NotificationList>("GET", `/notifications?${query}`, {
    signal,
  });
  if (answer.value) return answer.value;
  throw new Error(answer.error ?? UNREADABLE);
}

export async function readUnreadCount(signal?: AbortSignal): Promise<number> {
  const answer = await ask<{ count: number }>("GET", "/notifications/unread", {
    signal,
  });
  if (answer.value) return answer.value.count;
  throw new Error(answer.error ?? UNREADABLE);
}

/** Takes one entry out of the inbox, keeping the request alive if the page moves on before it lands. */
export async function removeNotification(id: string): Promise<void> {
  const answer = await ask<void>(
    "DELETE",
    `/notifications/${encodeURIComponent(id)}`,
    { keepalive: true },
  );
  if (answer.error) throw new Error(answer.error);
}

export async function clearNotifications(): Promise<void> {
  const answer = await ask<void>("DELETE", "/notifications");
  if (answer.error) throw new Error(answer.error);
}

export function followWork(workId: string): Promise<WorkFollow> {
  return changeFollow(workId, "PUT");
}

export function stopFollowingWork(workId: string): Promise<WorkFollow> {
  return changeFollow(workId, "DELETE");
}

async function changeFollow(
  workId: string,
  method: "PUT" | "DELETE",
): Promise<WorkFollow> {
  const answer = await ask<WorkFollow>(
    method,
    `/works/${encodeURIComponent(workId)}/follow`,
  );
  if (answer.value) return answer.value;
  throw new Error(
    answer.error ?? "That didn't change whether you follow this.",
  );
}

export async function markAllNotificationsRead(): Promise<void> {
  const answer = await ask<void>("POST", "/notifications/read");
  if (answer.error) throw new Error(answer.error);
}

export async function readStoppedNotifications(
  signal?: AbortSignal,
): Promise<NotificationType[]> {
  const answer = await ask<StoppedNotifications>(
    "GET",
    "/notifications/stopped",
    { signal },
  );
  if (answer.value) return answer.value.types;
  throw new Error(answer.error ?? UNREADABLE);
}

export function stopNotifications(type: NotificationType, stopped: boolean) {
  return ask<void>(
    stopped ? "PUT" : "DELETE",
    `/notifications/stopped/${type}`,
  );
}
