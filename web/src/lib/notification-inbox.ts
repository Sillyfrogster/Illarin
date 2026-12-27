import type { Notification, NotificationList } from "@/lib/api/notifications";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const COUNTED = 99;

const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

// unseen news from one creator or setup is one message
export function gathered(items: Notification[]): Notification[][] {
  const groups = new Map<string, Notification[]>();
  for (const item of items) {
    const day = item.readAt
      ? new Date(item.createdAt).toDateString()
      : "unseen";
    const together =
      item.type === "work_published"
        ? item.by?.handle
        : item.type === "work_in_setup"
          ? item.setup?.id
          : undefined;
    const key = together ? `${together} ${day}` : item.id;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()];
}

/** Says how long ago an entry arrived, in words for the past week and as a date before that. */
export function arrivedAgo(value: string, now: Date): string {
  const arrived = new Date(value);
  const elapsed = Math.max(0, now.getTime() - arrived.getTime());
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR)
    return relative.format(-Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < DAY)
    return relative.format(-Math.floor(elapsed / HOUR), "hour");
  if (elapsed < WEEK) return relative.format(-Math.floor(elapsed / DAY), "day");
  return arrived.toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: arrived.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function shownCount(count: number): string {
  return count > COUNTED ? `${COUNTED}+` : String(count);
}

export function bellLabel(count: number): string {
  return count > 0 ? `Notifications, ${count} new` : "Notifications";
}

export function allMarkedRead(
  page: NotificationList,
  at: string,
): NotificationList {
  return {
    ...page,
    items: page.items.map((item) =>
      item.readAt ? item : { ...item, readAt: at },
    ),
  };
}

export function removed(
  page: NotificationList,
  ids: string[],
): NotificationList {
  return {
    ...page,
    items: page.items.filter((item) => !ids.includes(item.id)),
  };
}
