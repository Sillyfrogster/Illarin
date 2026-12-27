"use client";

import {
  Clock,
  Ellipsis,
  Eraser,
  EyeOff,
  Flag,
  HeartHandshake,
  LockKeyhole,
  type LucideIcon,
  Newspaper,
  RotateCcw,
  Unplug,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import {
  followWork,
  type Notification,
  stopFollowingWork,
  stopNotifications,
} from "@/lib/api/notifications";
import { followCreator, stopFollowingCreator } from "@/lib/api/profile";
import type { BrowseType } from "@/lib/api/query";
import { postPath } from "@/lib/blog-paths";
import { cn, focusRing } from "@/lib/cn";
import { readableMoment } from "@/lib/dates";
import { arrivedAgo } from "@/lib/notification-inbox";
import { portraitGround } from "@/lib/portrait-tone";
import { setupHref, setupName } from "@/lib/setups";
import { SUPPORT_PAGE } from "@/lib/support";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHistoryHref, workHref } from "@/lib/work-url";
import { Cover } from "./Cover";
import { SendUpdates } from "./SendUpdates";

const COVERS = 5;

const STOP = "bg-stop-wash text-stop";
const GOOD = "bg-accent-wash text-accent";
const PLAIN = "bg-fill text-ink";

type Said = {
  detail?: string;
  href?: string;
  icon?: LucideIcon;
  says: ReactNode;
  tone?: string;
};

const reportDay = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
});

const lastDay = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
  year: "numeric",
});

const Name = ({ children }: { children: ReactNode }) => (
  <b className="font-semibold text-ink">{children}</b>
);

type Person = NonNullable<Notification["by"]>;
const called = (person?: Person) =>
  person ? person.name || `@${person.handle}` : "Someone";

function missed({ appName, appSaid, reason }: Notification): string {
  if (appSaid) return `${appName} says: “${appSaid}”`;
  if (reason === "expired") return `${appName} wasn’t opened for 30 days.`;
  if (reason === "unsupported") return `${appName} can’t open it.`;
  if (reason === "withdrawn") return "It was removed before it arrived.";
  return "Several tries failed.";
}

// a staff decision reads as Illarin staff and never as the person who made it
function said(entry: Notification, count: number): Said {
  const name = workDisplayName(entry.work?.name ?? entry.erasedName ?? "");
  const work = <Name>{name}</Name>;
  const page = entry.work ? workHref(entry.work.id, name) : undefined;
  const by = <Name>{called(entry.by)}</Name>;
  const byPage = entry.by ? `/@${entry.by.handle}` : undefined;
  const setup = <Name>{setupName(entry.setup?.name ?? "")}</Name>;
  const setupPage = entry.setup && setupHref(entry.setup.id, entry.setup.name);
  switch (entry.type) {
    case "work_published":
      return count > 1
        ? {
            href: byPage,
            says: (
              <>
                {by} published {count} works
              </>
            ),
          }
        : {
            href: page,
            says: (
              <>
                {by} published {work}
              </>
            ),
          };
    case "work_updated": {
      const update = entry.update;
      return {
        detail: update?.summary,
        href: entry.work
          ? workHistoryHref(entry.work.id, name, update?.number)
          : undefined,
        says:
          update && update.count > 1 ? (
            <>
              {work} has {update.count} new versions
            </>
          ) : (
            <>{work} has a new version</>
          ),
      };
    }
    case "work_recommended":
      return {
        href: byPage,
        says: (
          <>
            {by} recommends {work}
          </>
        ),
      };
    case "work_in_setup":
      return {
        href: setupPage,
        says: (
          <>
            {by} used {count > 1 ? <>{count} of your works</> : work} in {setup}
          </>
        ),
      };
    case "setup_taken_down":
      return {
        detail: entry.reason,
        href: setupPage,
        icon: LockKeyhole,
        says: <>Illarin staff took down {setup}</>,
        tone: STOP,
      };
    case "setup_kept_down":
      return {
        detail: entry.reason,
        href: setupPage,
        icon: LockKeyhole,
        says: <>Illarin staff looked again, and {setup} stays down</>,
        tone: STOP,
      };
    case "setup_restored":
      return {
        detail: "Visitors can see it again.",
        href: setupPage,
        icon: RotateCcw,
        says: <>Illarin staff restored {setup}</>,
        tone: GOOD,
      };
    case "post_published":
      return {
        href: entry.post && postPath(entry.post.slug),
        icon: Newspaper,
        says: (
          <>
            New on the blog: <Name>{entry.post?.title}</Name>
          </>
        ),
        tone: GOOD,
      };
    case "delivery_failed":
      return {
        detail: missed(entry),
        href: entry.reason === "withdrawn" ? undefined : page,
        icon: Unplug,
        says: (
          <>
            {work} didn’t reach {entry.appName}
          </>
        ),
        tone: STOP,
      };
    case "github_release_held":
      return {
        detail: "It goes out once you publish or discard your changes.",
        href: page && `${page}?edit`,
        icon: Clock,
        says: <>A GitHub release of {work} is waiting</>,
        tone: PLAIN,
      };
    case "work_taken_down":
      return {
        detail: entry.claimant
          ? "Open it to dispute the claim, or to change what they claim."
          : entry.reason,
        href: page,
        icon: LockKeyhole,
        says: entry.claimant ? (
          <>
            {work} was taken down because <Name>{entry.claimant}</Name> claims
            it’s theirs
          </>
        ) : (
          <>Illarin staff took down {work}</>
        ),
        tone: STOP,
      };
    case "work_kept_down":
      return {
        detail: entry.reason,
        href: page,
        icon: LockKeyhole,
        says: entry.claimant ? (
          <>
            {work} stays down, because <Name>{entry.claimant}</Name> went to
            court
          </>
        ) : (
          <>Illarin staff looked again, and {work} stays down</>
        ),
        tone: STOP,
      };
    case "work_restored":
      return {
        detail: entry.claimant
          ? `${entry.claimant} didn’t show us a court case within 14 days.`
          : "Visitors can see it again.",
        href: page,
        icon: RotateCcw,
        says: entry.claimant ? (
          <>{work} is back on Illarin</>
        ) : (
          <>Illarin staff restored {work}</>
        ),
        tone: GOOD,
      };
    case "work_erased":
      return {
        detail: entry.reason,
        icon: Eraser,
        says: <>Illarin staff erased {work} for good</>,
        tone: STOP,
      };
    case "work_marked_adult":
      return {
        detail: "People who hide adult works don’t see it.",
        href: page,
        icon: EyeOff,
        says: <>Illarin staff marked {work} as adult</>,
        tone: PLAIN,
      };
    case "work_unmarked_adult":
      return {
        detail: "You can change it yourself again.",
        href: page,
        icon: RotateCcw,
        says: <>Illarin staff took the adult mark off {work}</>,
        tone: GOOD,
      };
    case "profile_restricted":
      return {
        detail: entry.reason,
        href: "/settings/profile",
        icon: LockKeyhole,
        says: <>Illarin staff restricted your profile</>,
        tone: STOP,
      };
    case "profile_restored":
      return {
        detail: "You can edit it again.",
        href: "/settings/profile",
        icon: UserRound,
        says: <>Illarin staff restored your profile</>,
        tone: GOOD,
      };
    case "support_given":
      return {
        detail:
          SUPPORT_PAGE && entry.support?.named
            ? "You have everything supporters get, and your name is on the support page. Open this to take it off."
            : "You have everything supporters get.",
        href: "/settings#support",
        icon: HeartHandshake,
        says: entry.support?.until ? (
          <>
            Illarin gave you support until{" "}
            <Name>{lastDay.format(new Date(entry.support.until))}</Name>
          </>
        ) : (
          <>Illarin gave you support with no end date</>
        ),
        tone: GOOD,
      };
    case "report_acted":
    case "report_cleared":
      return {
        detail:
          entry.type === "report_acted"
            ? "We took action."
            : "We didn’t find anything against the rules.",
        icon: Flag,
        says: (
          <>
            Illarin staff looked at your report from{" "}
            {reportDay.format(new Date(entry.reportedAt ?? entry.createdAt))}
          </>
        ),
        tone: PLAIN,
      };
  }
}

export function Message({
  group,
  now,
  onLeave,
  onRemove,
  together,
}: {
  group: Notification[];
  now: Date;
  onLeave: () => void;
  onRemove: () => void;
  together: boolean;
}) {
  const [entry] = group;
  const many = group.length > 1;
  const { detail, href, icon, says, tone } = said(entry, group.length);
  const { by, sendTo, update, work } = entry;
  return (
    <article className="relative flex gap-4 rounded-art p-3 transition-colors duration-80 group-has-[a[data-whole]:hover]/message:bg-fill">
      <Pictured
        by={by}
        icon={icon}
        many={many}
        post={entry.post}
        tone={tone}
        work={work}
      />
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="pr-7 text-ui leading-snug text-ink/75 wrap-anywhere">
          {href ? (
            <Link
              className={cn(
                "rounded-chip text-inherit after:absolute after:inset-0 after:rounded-art",
                focusRing,
              )}
              data-whole=""
              href={href}
              onClick={onLeave}
            >
              {says}
            </Link>
          ) : (
            says
          )}
        </p>
        {detail ? (
          <p className="mt-1 line-clamp-4 text-meta leading-normal text-pretty text-mute wrap-anywhere">
            {detail}
          </p>
        ) : null}
        {entry.review ? (
          <p className="review message-review mt-2">{entry.review}</p>
        ) : null}
        {many ? <Covers group={group} href={href} onLeave={onLeave} /> : null}
        <p className="mt-1.5 text-label text-mute">
          {entry.type === "work_published" && !many && work ? (
            <>{TYPE_LABELS[work.type as BrowseType]} · </>
          ) : null}
          {update ? (
            <>
              Version {update.number}
              {update.versionLabel ? ` (${update.versionLabel})` : null} ·{" "}
            </>
          ) : null}
          <time
            dateTime={entry.createdAt}
            title={readableMoment(entry.createdAt)}
          >
            {arrivedAgo(entry.createdAt, now)}
          </time>
        </p>
        {work &&
        sendTo?.length &&
        !(together && entry.type === "work_updated") ? (
          <SendUpdates
            again={entry.type === "delivery_failed"}
            apps={sendTo}
            work={work}
          />
        ) : null}
      </div>
      <More entry={entry} onRemove={onRemove} />
    </article>
  );
}

function Pictured({
  by,
  icon: Icon,
  many,
  post,
  tone,
  work,
}: Pick<Notification, "by" | "post" | "work"> &
  Pick<Said, "icon" | "tone"> & { many: boolean }) {
  if (many && by) return <Portrait className="size-13 rounded-art" of={by} />;
  if (post?.picture)
    return (
      <span className="relative h-fit shrink-0">
        {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
        <img
          alt=""
          className="size-13 rounded-art object-cover"
          src={post.picture}
        />
        {by ? (
          <Portrait
            className="absolute -right-2 -bottom-2 size-7 rounded-full text-label ring-3 ring-plane"
            of={by}
          />
        ) : null}
      </span>
    );
  if (!work && Icon)
    return (
      <span
        className={cn(
          "grid size-13 shrink-0 place-items-center rounded-art",
          tone,
        )}
      >
        <Icon aria-hidden="true" className="size-5" />
      </span>
    );
  return (
    <span className="relative h-fit shrink-0">
      <Cover className="w-13" work={work} />
      {by ? (
        <Portrait
          className="absolute -right-2 -bottom-2 size-7 rounded-full text-label ring-3 ring-plane"
          of={by}
        />
      ) : Icon ? (
        <span
          className={cn(
            "absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full ring-3 ring-plane",
            tone,
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" />
        </span>
      ) : null}
    </span>
  );
}

function Portrait({ className, of }: { className: string; of: Person }) {
  return (
    <Avatar className={className}>
      {of.picture ? <AvatarImage alt="" src={of.picture} /> : null}
      <AvatarFallback
        aria-hidden="true"
        className={portraitGround(of.handle)}
        delay={of.picture ? 600 : 0}
      >
        {of.handle.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

function Covers({
  group,
  href,
  onLeave,
}: {
  group: Notification[];
  href?: string;
  onLeave: () => void;
}) {
  const shown = group.length > COVERS ? COVERS - 1 : COVERS;
  const tile = cn(
    "relative z-1 block rounded-control outline-none hover:brightness-115 focus-visible:ring-2 focus-visible:ring-accent",
  );
  return (
    <ul className="m-0 mt-2.5 mb-1 grid list-none grid-cols-5 gap-2 p-0">
      {group.slice(0, shown).map(({ id, work }) =>
        work ? (
          <li key={id}>
            <Link
              aria-label={workDisplayName(work.name)}
              className={tile}
              href={workHref(work.id, work.name)}
              onClick={onLeave}
              title={workDisplayName(work.name)}
            >
              <Cover work={work} />
            </Link>
          </li>
        ) : null,
      )}
      {group.length > COVERS && href ? (
        <li>
          <Link
            aria-label={`${group.length - shown} more`}
            className={cn(
              tile,
              "grid aspect-3/4 place-items-center bg-fill text-ui font-medium text-ink",
            )}
            href={href}
            onClick={onLeave}
          >
            +{group.length - shown}
          </Link>
        </li>
      ) : null}
    </ul>
  );
}

const TROUBLE = "That didn’t work. Try again.";

function More({
  entry,
  onRemove,
}: {
  entry: Notification;
  onRemove: () => void;
}) {
  const off = turnsOff(entry);

  async function turnOff() {
    if (!off) return;
    if (await off.change(false)) {
      toast(off.done, {
        action: {
          label: "Undo",
          onClick: () =>
            void off
              .change(true)
              .then((undone) => (undone ? undefined : toast.error(TROUBLE))),
        },
      });
    } else toast.error(TROUBLE);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            aria-label="More about this message"
            className="absolute top-2 right-2 z-1 opacity-0 group-hover/message:opacity-100 focus-visible:opacity-100 opened:opacity-100 pointer-coarse:opacity-100 pointer-coarse:top-0 pointer-coarse:right-0"
            size="icon-compact"
            variant="ghost"
          />
        }
      >
        <Ellipsis aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72">
        {off ? (
          <DropdownMenuItem onClick={() => void turnOff()}>
            <span className="truncate">{off.label}</span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onRemove}>
          Remove this message
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const STOPPABLE: Partial<Record<Notification["type"], string>> = {
  post_published: "blog posts",
  work_in_setup: "setups",
  work_recommended: "recommendations",
};

// news someone asked for can be turned off where it arrives; the rest is always sent
function turnsOff({ by, type, work }: Notification) {
  if (type === "work_published" && by)
    return {
      change: async (on: boolean) =>
        !(await (on ? followCreator : stopFollowingCreator)(by.handle)).error,
      done: `You unfollowed ${called(by)}`,
      label: `Unfollow ${called(by)}`,
    };
  if (type === "work_updated" && work)
    return {
      change: (on: boolean) =>
        (on ? followWork : stopFollowingWork)(work.id).then(
          () => true,
          () => false,
        ),
      done: `You unfollowed ${workDisplayName(work.name)}`,
      label: `Unfollow ${workDisplayName(work.name)}`,
    };
  if (type in STOPPABLE)
    return {
      change: async (on: boolean) =>
        !(await stopNotifications(type, !on)).error,
      done: `You won’t hear about ${STOPPABLE[type]}`,
      label: "Stop these",
    };
}
