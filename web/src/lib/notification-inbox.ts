import type { Notification, NotificationList } from "@/lib/api/notifications";
import { workHistoryHref, workHref } from "@/lib/work-url";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const BADGE_CEILING = 99;

const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });

const reportDay = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
});

const PROFILE_SETTINGS = "/settings/profile";

export type NotificationWords = {
  lead: string;
  subject: string;
  detail: string;
  href: string | null;
};

/** Says what an entry is about. A staff decision always reads as Illarin staff and never as the person who made it. */
export function notificationWords(entry: Notification): NotificationWords {
  const workName = entry.work?.name ?? "One of your works";
  const workPage = entry.work ? workHref(entry.work.id, entry.work.name) : null;
  switch (entry.type) {
    case "work_taken_down":
      return {
        lead: "Illarin staff took down",
        subject: workName,
        detail: entry.reason ?? "",
        href: workPage,
      };
    case "work_restored":
      return {
        lead: "Illarin staff restored",
        subject: workName,
        detail: "Anyone can open it again.",
        href: workPage,
      };
    case "work_updated":
      return {
        lead: updateLead(entry),
        subject: workName,
        detail: updateDetail(entry),
        href: entry.work
          ? workHistoryHref(
              entry.work.id,
              entry.work.name,
              entry.update?.number,
            )
          : null,
      };
    case "work_published":
      return {
        lead: `${entry.creator?.name || `@${entry.creator?.handle ?? "someone"}`} published`,
        subject: workName,
        detail: "",
        href: workPage,
      };
    case "profile_restricted":
      return {
        lead: "Illarin staff restricted",
        subject: "your profile",
        detail: entry.reason ?? "",
        href: PROFILE_SETTINGS,
      };
    case "profile_restored":
      return {
        lead: "Illarin staff restored",
        subject: "your profile",
        detail: "You can edit it again.",
        href: PROFILE_SETTINGS,
      };
    case "work_kept_down":
      return {
        lead: "Illarin staff looked again at",
        subject: workName,
        detail: `It stays down. ${entry.reason ?? ""}`,
        href: workPage,
      };
    case "work_erased":
      return {
        lead: "Illarin staff erased",
        subject: entry.erasedName || workName,
        detail: `Every version and picture is gone. ${entry.reason ?? ""}`,
        href: null,
      };
    case "work_marked_adult":
      return {
        lead: "Illarin staff put an adult mark on",
        subject: workName,
        detail: "People who hide adult content don’t see it anymore.",
        href: workPage,
      };
    case "work_unmarked_adult":
      return {
        lead: "Illarin staff removed the adult mark from",
        subject: workName,
        detail: "You can change it yourself again.",
        href: workPage,
      };
    case "report_acted":
    case "report_cleared":
      return {
        lead: "Illarin staff looked at",
        subject: `your report from ${reportDay.format(new Date(entry.reportedAt ?? entry.createdAt))}`,
        detail:
          entry.type === "report_acted"
            ? "We took action."
            : "We didn’t find anything against the rules.",
        href: null,
      };
    case "github_release_held":
      return {
        lead: "GitHub release waiting for",
        subject: workName,
        detail: "It goes out once you publish or discard your changes.",
        href: workPage ? `${workPage}?edit` : null,
      };
  }
}

/** Says how many versions a folded entry stands for. */
function updateLead(entry: Notification): string {
  const arrivals = entry.update?.count ?? 1;
  return arrivals > 1 ? `${arrivals} new versions of` : "New version of";
}

function updateDetail(entry: Notification): string {
  const update = entry.update;
  if (!update) return "";
  const label = update.versionLabel ? `, ${update.versionLabel}` : "";
  return `Version ${update.number}${label}: ${update.summary}`;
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

export function unreadBadge(count: number): string | null {
  if (count <= 0) return null;
  return count > BADGE_CEILING ? `${BADGE_CEILING}+` : String(count);
}

export function unreadLabel(count: number): string {
  return count > 0 ? `Notifications, ${count} unread` : "Notifications";
}

export function markedRead(
  page: NotificationList,
  id: string,
  at: string,
): NotificationList {
  return {
    ...page,
    items: page.items.map((item) =>
      item.id === id && !item.readAt ? { ...item, readAt: at } : item,
    ),
  };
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

export function removed(page: NotificationList, id: string): NotificationList {
  return { ...page, items: page.items.filter((item) => item.id !== id) };
}
