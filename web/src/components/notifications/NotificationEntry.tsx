import {
  Clock,
  Eraser,
  Eye,
  EyeOff,
  Flag,
  LockKeyhole,
  LockKeyholeOpen,
  type LucideIcon,
  Megaphone,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip } from "@/components/ui/tooltip";
import type { Notification } from "@/lib/api/notifications";
import { cn } from "@/lib/cn";
import { readableMoment } from "@/lib/dates";
import { arrivedAgo, notificationWords } from "@/lib/notification-inbox";
import { SendUpdates } from "./SendUpdates";

const TAKEN_TONE = "bg-stop-wash text-stop";
const GIVEN_BACK_TONE = "bg-accent-wash text-accent";
const NEWS_TONE = "bg-deep text-ink";

const MARKS = {
  work_taken_down: { icon: LockKeyhole, tone: TAKEN_TONE },
  work_restored: { icon: LockKeyholeOpen, tone: GIVEN_BACK_TONE },
  work_updated: { icon: Sparkles, tone: NEWS_TONE },
  work_published: { icon: Megaphone, tone: NEWS_TONE },
  profile_restricted: { icon: ShieldOff, tone: TAKEN_TONE },
  profile_restored: { icon: ShieldCheck, tone: GIVEN_BACK_TONE },
  work_kept_down: { icon: LockKeyhole, tone: TAKEN_TONE },
  work_erased: { icon: Eraser, tone: TAKEN_TONE },
  work_marked_adult: { icon: EyeOff, tone: NEWS_TONE },
  work_unmarked_adult: { icon: Eye, tone: GIVEN_BACK_TONE },
  report_acted: { icon: Flag, tone: NEWS_TONE },
  report_cleared: { icon: Flag, tone: NEWS_TONE },
  github_release_held: { icon: Clock, tone: NEWS_TONE },
} satisfies Record<Notification["type"], { icon: LucideIcon; tone: string }>;

/** One inbox entry, tinted while unread, that opens what it is about and can be removed. */
export function NotificationEntry({
  entry,
  now,
  onOpen,
  onRemove,
}: {
  entry: Notification;
  now: Date;
  onOpen: (entry: Notification) => void;
  onRemove: (entry: Notification) => void;
}) {
  const words = notificationWords(entry);
  const unread = !entry.readAt;
  const mark = MARKS[entry.type];
  const Icon = mark.icon;
  const work = entry.work;
  const sends = entry.sendTo ?? [];
  const row = cn(
    "flex gap-3.5 pt-3 pr-11 pl-3 outline-offset-[-2px]",
    sends.length > 0 ? "pb-1.5" : "pb-3",
  );
  const body = (
    <>
      <span
        className={cn(
          "mt-0.5 grid size-9 shrink-0 place-items-center rounded-control",
          mark.tone,
          !unread && "opacity-70",
        )}
      >
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block text-ui leading-snug wrap-anywhere",
            unread ? "text-ink" : "text-mute",
          )}
        >
          {words.lead}{" "}
          <span
            className={cn("font-medium", unread ? "text-ink" : "text-ink/80")}
          >
            {words.subject}
          </span>
        </span>
        {words.detail ? (
          <span className="mt-1 block font-prose text-meta text-mute wrap-anywhere">
            {words.detail}
          </span>
        ) : null}
        <time
          className="mt-1.5 block text-label text-mute tabular-nums"
          dateTime={entry.createdAt}
          title={readableMoment(entry.createdAt)}
        >
          {arrivedAgo(entry.createdAt, now)}
        </time>
      </span>
      {unread ? (
        <span className="mt-2 flex shrink-0 items-start">
          <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
          <span className="sr-only">Unread</span>
        </span>
      ) : null}
    </>
  );

  return (
    <li
      className={cn(
        "group/entry relative rounded-control transition-colors duration-160 motion-reduce:transition-none",
        unread ? "bg-accent-wash/45 hover:bg-accent-wash/80" : "hover:bg-deep",
      )}
    >
      {words.href ? (
        <Link href={words.href} onClick={() => onOpen(entry)} className={row}>
          {body}
        </Link>
      ) : (
        <div className={row}>{body}</div>
      )}
      {work && sends.length > 0 ? (
        <SendUpdates workId={work.id} apps={sends} />
      ) : null}
      <Tooltip content="Remove">
        <Button
          aria-label="Remove this notification"
          className="absolute top-2 right-2 opacity-0 group-hover/entry:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
          onClick={() => onRemove(entry)}
          size="icon-compact"
          variant="ghost"
        >
          <X aria-hidden="true" />
        </Button>
      </Tooltip>
    </li>
  );
}

/** Stands in for an entry while the inbox loads. */
export function NotificationEntrySkeleton() {
  return (
    <li aria-hidden="true" className="flex gap-3.5 px-3 py-3">
      <Skeleton className="size-9 shrink-0" />
      <span className="flex-1">
        <Skeleton className="h-3.5 w-3/4 rounded-full" />
        <Skeleton className="mt-2.5 h-3 w-1/2 rounded-full" />
        <Skeleton className="mt-2.5 h-2.5 w-16 rounded-full" />
      </span>
    </li>
  );
}
