"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Layers,
  type LucideIcon,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { TypeMark } from "@/components/browse/TypeMark";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { type BrowseType, fetchProfile } from "@/lib/api/query";
import type { CaseWork } from "@/lib/api/shapes";
import type { RecordEntry } from "@/lib/api/staff";
import { cn, focusRing } from "@/lib/cn";
import { portraitGround } from "@/lib/portrait-tone";
import { setupHref } from "@/lib/setups";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";

const DATE = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
});
const TIME = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

export function ago(when: string): string {
  const at = Date.parse(when);
  const minutes = Math.max(0, Math.round((Date.now() - at) / 60_000));
  if (minutes < 60) return `${Math.max(1, minutes)}m`;
  if (minutes < 60 * 36) return `${Math.round(minutes / 60)}h`;
  if (minutes < 60 * 24 * 14) return `${Math.round(minutes / 1440)}d`;
  return DATE.format(at);
}
export const since = (when: string) =>
  ago(when).replace(/^\d+[mhd]$/, "$& ago");
export const onDate = (at: string) => DATE.format(Date.parse(at));
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
  year: "numeric",
});
// the server keeps these days in UTC
export const onDay = (day: string) => DAY.format(Date.parse(day));
export const atTime = (at: string) => TIME.format(Date.parse(at));
function useFace(handle: string) {
  return useQuery({
    enabled: Boolean(handle),
    queryFn: () => fetchProfile(handle),
    queryKey: ["staff", "profile", handle],
    retry: false,
    staleTime: 60_000,
  });
}

// without a url the picture is looked up, which suits the few people on staff
export function Face({
  className,
  handle,
  url,
}: {
  className?: string;
  handle: string;
  url?: string | null;
}) {
  const { data } = useFace(url === undefined ? handle : "");
  const src = url ?? data?.avatar?.url;
  return (
    <Avatar className={cn("size-8 shrink-0 rounded-chip text-meta", className)}>
      {src ? <AvatarImage alt="" src={src} /> : null}
      <AvatarFallback
        aria-hidden="true"
        className={portraitGround(handle)}
        delay={src ? 600 : 0}
      >
        {(handle || "?").slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

type Subject = Pick<CaseWork, "id" | "name" | "type">;

export const isSetup = ({ type }: Pick<Subject, "type">) => type === "setup";

export const kindOf = ({ type }: Pick<Subject, "type">) =>
  isSetup({ type }) ? "Setup" : TYPE_LABELS[type as BrowseType];

export const subjectHref = (one: Subject) =>
  (isSetup(one) ? setupHref : workHref)(one.id, one.name);

export function Thumb({
  className,
  cover,
  type,
}: {
  className?: string;
  cover?: string;
  type: string;
}) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center overflow-hidden rounded-chip bg-fill",
        className,
      )}
    >
      {cover ? (
        // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
        <img alt="" className="size-full object-cover object-top" src={cover} />
      ) : isSetup({ type }) ? (
        <Layers aria-hidden="true" className="size-1/2 text-mute" />
      ) : (
        <TypeMark className="size-1/2 text-mute" type={type as BrowseType} />
      )}
    </span>
  );
}

export type Tone = "rose" | "amber" | "violet" | "blue" | "green" | "grey";

export function Tag({
  children,
  icon: Icon,
  tone,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  tone: Tone;
}) {
  return (
    <span
      className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-chip px-2 text-meta font-medium whitespace-nowrap"
      data-tone={tone}
    >
      {Icon ? <Icon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      <span className="truncate">{children}</span>
    </span>
  );
}

export function Panel({
  action,
  children,
  className,
  title,
}: {
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  title?: ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-art bg-plane",
        className,
      )}
    >
      {title ? (
        <header className="flex min-h-12 shrink-0 items-center justify-between gap-4 px-4">
          <h2 className="text-ui font-semibold text-ink">{title}</h2>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export const PanelLink = ({
  children,
  href,
}: {
  children: ReactNode;
  href: string;
}) => (
  <Link
    className={cn(
      "rounded-chip text-meta font-medium text-accent underline-offset-4 hover:underline",
      focusRing,
    )}
    href={href}
  >
    {children}
  </Link>
);

export function Find({
  className,
  label,
  onChange,
  value,
}: {
  className?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <label
      className={cn(
        "flex h-control w-60 max-w-full items-center gap-2.5 max-sm:w-full rounded-control bg-fill px-3 text-mute focus-within:text-ink focus-within:ring-1 focus-within:ring-accent",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-4 shrink-0" />
      <input
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-ui text-ink outline-none! placeholder:text-mute"
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        type="search"
        value={value}
      />
    </label>
  );
}

export function Filters<T extends string>({
  label,
  onChoose,
  options,
  value,
}: {
  label: string;
  onChoose: (value: T) => void;
  options: readonly { count?: number; label: string; value: T }[];
  value: T;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: A fieldset would add a border and a legend to a row of buttons.
    <div
      aria-label={label}
      className="flex max-w-full gap-0.5 overflow-x-auto [scrollbar-width:none]"
      role="group"
    >
      {options.map((one) => (
        <button
          aria-pressed={one.value === value}
          className={cn(
            "flex h-control-compact shrink-0 items-center gap-1.5 rounded-chip px-2.5 text-meta font-medium transition-colors duration-80",
            focusRing,
            one.value === value
              ? "bg-fill-hover text-ink"
              : "text-mute hover:text-ink",
          )}
          key={one.value}
          onClick={() => onChoose(one.value)}
          type="button"
        >
          {one.label}
          {one.count === undefined ? null : (
            <span className="text-mute">{one.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export type Column<T> = {
  cell: (row: T) => ReactNode;
  // `mid` and `wide` columns leave first when the list gets narrow
  className?: string;
  key: string;
  label: string;
  // `true` when the server sorts the rows
  sort?: true | ((row: T) => number | string);
};

export function Table<T>({
  columns,
  empty,
  here,
  idOf,
  label,
  nameOf,
  onOpen,
  onOrder,
  order,
  rows,
}: {
  columns: Column<T>[];
  empty: string;
  here?: string;
  idOf: (row: T) => string;
  label: string;
  nameOf: (row: T) => string;
  onOpen?: (id: string) => void;
  // the column the server sorted by, with a minus in front for largest first
  onOrder?: (order: string) => void;
  order?: string;
  rows: T[];
}) {
  const [own, setOwn] = useState("");
  const chosen = order ?? own;
  const setChosen = onOrder ?? setOwn;
  const by = chosen
    ? { down: chosen.startsWith("-"), key: chosen.replace(/^-/, "") }
    : null;
  const body = useRef<HTMLTableSectionElement>(null);
  const sort = columns.find((one) => one.key === by?.key)?.sort;
  const sorted =
    typeof sort === "function"
      ? rows.toSorted((a, b) => {
          const [one, two] = [sort(a), sort(b)];
          const order = one < two ? -1 : one > two ? 1 : 0;
          return by?.down ? -order : order;
        })
      : rows;

  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !onOpen) return;
    const buttons = [
      ...(body.current?.querySelectorAll<HTMLElement>("[data-open]") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const next = buttons[at + step];
    if (at < 0 || !next) return;
    event.preventDefault();
    next.focus();
    if (here) onOpen(next.dataset.open ?? "");
  }

  if (!rows.length)
    return <p className="px-4 py-10 text-center text-ui text-mute">{empty}</p>;
  return (
    <table aria-label={label} className="staff-table">
      <thead>
        <tr>
          {columns.map((one) => (
            <th
              aria-sort={
                by?.key === one.key
                  ? by.down
                    ? "descending"
                    : "ascending"
                  : undefined
              }
              className={one.className}
              key={one.key}
              scope="col"
            >
              {one.sort ? (
                <button
                  className={cn(
                    "inline-flex items-center gap-1 rounded-chip hover:text-ink",
                    focusRing,
                  )}
                  onClick={() =>
                    setChosen(
                      by?.key !== one.key
                        ? `-${one.key}`
                        : by.down
                          ? one.key
                          : "",
                    )
                  }
                  type="button"
                >
                  {one.label}
                  {by?.key === one.key ? (
                    by.down ? (
                      <ArrowDown aria-hidden="true" className="size-3" />
                    ) : (
                      <ArrowUp aria-hidden="true" className="size-3" />
                    )
                  ) : null}
                </button>
              ) : (
                one.label
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody onKeyDown={onKeyDown} ref={body}>
        {sorted.map((row) => {
          const id = idOf(row);
          return (
            <tr
              data-here={id === here}
              data-row={onOpen ? "" : undefined}
              key={id}
              onClick={() => onOpen?.(id)}
            >
              {columns.map((one, at) => (
                <td className={one.className} key={one.key}>
                  {at === 0 && onOpen ? (
                    <button
                      aria-label={`Open ${nameOf(row)}`}
                      className={cn(
                        "block w-full min-w-0 rounded-chip text-left",
                        focusRing,
                      )}
                      data-open={id}
                      type="button"
                    >
                      {one.cell(row)}
                    </button>
                  ) : (
                    one.cell(row)
                  )}
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Board({
  children,
  inspector,
  toolbar,
}: {
  children: ReactNode;
  inspector?: ReactNode;
  toolbar: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 gap-3 p-3 pt-0 md:p-4 md:pt-0">
      <Panel className="min-h-0 flex-1">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          {toolbar}
        </div>
        <div className="staff-list min-h-0 flex-1 overflow-y-auto">
          {children}
        </div>
      </Panel>
      {inspector}
    </div>
  );
}

// on a small screen the panel covers the page, so the page behind it is made inert
export function Inspector({
  children,
  foot,
  label,
  onClose,
  picture,
  sub,
  title,
}: {
  children: ReactNode;
  foot?: ReactNode;
  label: string;
  onClose: () => void;
  picture: ReactNode;
  sub: ReactNode;
  title: ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const typing = (event.target as HTMLElement).closest(
        "input, textarea, [role=dialog]",
      );
      if (event.key === "Escape" && !typing) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const here = panel.current;
    if (!here) return;
    const over = window.matchMedia("(max-width: 1100px)");
    const from = document.activeElement as HTMLElement | null;
    const behind = [
      here.previousElementSibling,
      here.closest(".staff-main")?.querySelector(":scope > header"),
      here.closest(".staff")?.querySelector(":scope > aside"),
    ];
    const cover = (on: boolean) => {
      for (const one of behind) one?.toggleAttribute("inert", on);
      if (on) here.focus();
    };
    const onResize = () => cover(over.matches);
    if (over.matches) cover(true);
    over.addEventListener("change", onResize);
    return () => {
      over.removeEventListener("change", onResize);
      cover(false);
      if (over.matches) from?.focus();
    };
  }, []);
  return (
    <aside
      aria-label={label}
      className="staff-inspect outline-none"
      ref={panel}
      tabIndex={-1}
    >
      <header className="flex shrink-0 items-start gap-3.5 p-4">
        {picture}
        <div className="min-w-0 flex-1">
          <h2 className="text-article leading-snug font-semibold [overflow-wrap:anywhere] text-ink">
            {title}
          </h2>
          <p className="mt-0.5 text-meta text-mute">{sub}</p>
        </div>
        <Button
          aria-label="Close"
          className="-mt-1 -mr-1"
          onClick={onClose}
          size="icon-compact"
          variant="ghost"
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-5">{children}</div>
      {foot ? (
        <footer className="shrink-0 border-t border-rule/60 p-4">{foot}</footer>
      ) : null}
    </aside>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid gap-2.5 text-ui">
      {rows.map(([name, value]) => (
        <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3" key={name}>
          <dt className="text-mute">{name}</dt>
          <dd className="[overflow-wrap:anywhere] text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const Block = ({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) => (
  <section className="mt-6 first:mt-0">
    <h3 className="mb-2.5 text-meta font-medium text-mute">{title}</h3>
    {children}
  </section>
);

const SAYS: { [action in RecordEntry["action"]]: [string, string?] } = {
  add_admin: ["made", "an admin"],
  add_moderator: ["made", "a moderator"],
  change_alerts: ["changed where alerts go"],
  remove_admin: ["took the admin role from"],
  remove_moderator: ["took the moderator role from"],
  close_account: ["closed the account of"],
  erase_work: ["erased", "for good"],
  end_support: ["ended the support of"],
  end_suspension: ["ended the suspension of"],
  give_support: ["gave"],
  reopen_account: ["reopened the account of"],
  suspend: ["suspended"],
  clear: ["found nothing wrong with"],
  keep_down: ["kept", "down for good"],
  mark_adult: ["marked", "as adult"],
  pass_on: ["passed", "to the admins"],
  restore_profile: ["restored the profile of"],
  restore_work: ["restored"],
  restrict_profile: ["restricted"],
  take_down: ["took down"],
  turn_off_two_step: ["turned off two-step sign-in for"],
  unmark_adult: ["removed the adult mark from"],
  accept_court_case: ["kept", "down for a court case"],
  ask_sender: ["asked for more about the request to take down"],
  pass_request: ["passed the request to take down", "to the admins"],
  refuse_court_case: ["found no court case about"],
  refuse_request: ["refused to take down"],
  settle_request: ["settled the request to take down"],
};

function howLong({ at, until }: RecordEntry): string {
  if (!until) return "until an admin ends it";
  const days = Math.round((Date.parse(until) - Date.parse(at)) / 86_400_000);
  return days === 1 ? "for 1 day" : `for ${days} days`;
}

const WHAT = "font-medium text-ink underline-offset-4 hover:underline";

export function Did({ one }: { one: RecordEntry }) {
  const [before, always] = SAYS[one.action];
  const after =
    one.action === "suspend"
      ? howLong(one)
      : one.action === "give_support"
        ? `support until ${one.until ? onDay(one.until) : "it’s ended"}`
        : always;
  const work = Boolean(one.workName);
  const name = work ? one.workName : one.handle && `@${one.handle}`;
  const href = work
    ? one.setupId
      ? setupHref(one.setupId, one.workName)
      : one.workId && workHref(one.workId, one.workName)
    : one.handle && `/staff/people?open=${one.handle}`;
  return (
    <>
      <span className="font-medium text-ink">
        {one.by || "Someone no longer here"}
      </span>{" "}
      {before}{" "}
      {one.action === "change_alerts" ? null : href ? (
        <Link className={WHAT} href={href}>
          {name}
        </Link>
      ) : (
        <span className="font-medium text-ink">
          {name || "a deleted account"}
        </span>
      )}
      {after ? ` ${after}` : null}
    </>
  );
}

export function Past({ entries }: { entries: RecordEntry[] }) {
  if (!entries.length)
    return <p className="text-ui text-mute">Nothing on record.</p>;
  return (
    <ul className="m-0 grid list-none gap-3.5 p-0">
      {entries.map((one) => (
        <li className="flex items-start gap-2.5 text-ui" key={one.id}>
          <Face className="size-6 text-label" handle={one.by} />
          <span className="min-w-0 flex-1 leading-snug text-ink/75">
            <Did one={one} />
            {one.reason ? (
              <span className="mt-0.5 block text-meta leading-normal [overflow-wrap:anywhere] text-mute">
                {one.reason}
              </span>
            ) : null}
          </span>
          <span className="shrink-0 text-meta text-mute">{ago(one.at)}</span>
        </li>
      ))}
    </ul>
  );
}

export function Waiting({
  error,
  retry,
}: {
  error: Error | null;
  retry: () => void;
}) {
  return (
    <output className="grid place-items-center gap-3 px-4 py-10 text-ui text-mute">
      {error ? error.message : "Loading…"}
      {error ? (
        <Button onClick={retry} size="compact">
          Try again
        </Button>
      ) : null}
    </output>
  );
}

export function ShowMore({
  busy,
  onMore,
}: {
  busy: boolean;
  onMore: () => void;
}) {
  return (
    <div className="flex justify-center border-t border-rule/40 p-3">
      <Button disabled={busy} onClick={onMore} size="compact" variant="ghost">
        {busy ? "Loading…" : "Show more"}
      </Button>
    </div>
  );
}
