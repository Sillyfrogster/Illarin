import { useQuery } from "@tanstack/react-query";
import {
  Bug,
  Copy,
  Copyright,
  Drama,
  EyeOff,
  Flag,
  IdCard,
  type LucideIcon,
  Megaphone,
  MessageSquareWarning,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import type { BrowseType } from "@/lib/api/query";
import type { Outcome, ReportReason } from "@/lib/api/shapes";
import { readCases } from "@/lib/api/staff";
import { resultOf } from "@/lib/takedowns";
import { TYPE_LABELS } from "@/lib/work-types";
import { ago, type Column, Face, Tag, Thumb, type Tone } from "./parts";
import {
  asRow,
  inTurn,
  lookOfRequest,
  type Row,
  timeLeft,
  useRequests,
} from "./requests";

type Look = { icon: LucideIcon; label: string; tone: Tone };

export const LOOKS: Record<ReportReason, Look> = {
  adult: { icon: EyeOff, label: "Adult, but not marked", tone: "violet" },
  harassment: {
    icon: MessageSquareWarning,
    label: "Harassment or hate",
    tone: "rose",
  },
  harmful: { icon: Bug, label: "Harms people’s devices or data", tone: "rose" },
  impersonation: {
    icon: Drama,
    label: "Pretends to be someone else",
    tone: "amber",
  },
  minors: {
    icon: ShieldAlert,
    label: "Sexual content involving minors",
    tone: "rose",
  },
  other: { icon: Flag, label: "Something else", tone: "grey" },
  person: {
    icon: IdCard,
    label: "Private details about a real person",
    tone: "rose",
  },
  spam: { icon: Megaphone, label: "Spam or a scam", tone: "grey" },
  stolen: { icon: Copy, label: "Someone else’s work", tone: "amber" },
};

const lookOf = (one: Row): Look =>
  one.request
    ? lookOfRequest(one.request)
    : one.reason && !one.again
      ? LOOKS[one.reason]
      : !one.work
        ? { icon: Copyright, label: "Three upheld claims", tone: "violet" }
        : { icon: RotateCcw, label: "Asked to look again", tone: "blue" };

export const OUTCOMES: Record<Outcome, string> = {
  cleared: "Nothing wrong",
  closed: "Account closed",
  kept_down: "Kept down",
  marked_adult: "Marked adult",
  restored: "Restored",
  restricted: "Restricted",
  suspended: "Suspended",
  taken_down: "Taken down",
};

export function useOpenCases() {
  const requests = useRequests().open;
  const query = useQuery({
    queryFn: ({ signal }) => readCases({ find: "", show: "open" }, 0, signal),
    queryKey: ["staff", "cases", "waiting"],
    refetchInterval: 60_000,
  });
  if (!query.data) return query;
  const { cases, counts } = query.data;
  const rows = inTurn([...requests.map(asRow), ...cases]);
  const data = {
    cases: rows,
    counts: {
      ...counts,
      open: counts.open + requests.length,
      urgent:
        counts.urgent +
        requests.filter((one) => one.about === "picture").length,
    },
  };
  return { ...query, data };
}

const others = ({ request }: Row) => {
  const more = (request?.places.length ?? 1) - 1;
  return more > 0 ? ` and ${more} more` : "";
};

export const nameOf = (one: Row) =>
  one.work?.name ?? (one.displayName || one.handle);

export const ABOUT: Column<Row> = {
  cell: (one) => (
    <span className="flex min-w-0 items-center gap-3">
      {one.work ? (
        <Thumb
          cover={one.request?.about === "picture" ? undefined : one.work.cover}
          type={one.work.type as BrowseType}
        />
      ) : (
        <Face
          className="size-9"
          handle={one.handle}
          url={one.avatarUrl ?? null}
        />
      )}
      <span className="min-w-0">
        <span className="block max-w-[min(16rem,100cqw-10.5rem)] truncate leading-snug font-medium text-ink">
          {nameOf(one)}
          {others(one)}
        </span>
        <span
          className="narrow text-meta leading-snug"
          style={{ color: `var(--${lookOf(one).tone})` }}
        >
          {one.outcome ? OUTCOMES[one.outcome] : lookOf(one).label}
        </span>
        <span className="mid block truncate text-meta leading-snug text-mute">
          {one.work
            ? `${TYPE_LABELS[one.work.type as BrowseType]} by ${one.work.creator || "someone who left"}`
            : one.handle
              ? `Profile of @${one.handle}`
              : "A page on Illarin"}
        </span>
      </span>
    </span>
  ),
  key: "about",
  label: "About",
};
export const WHY: Column<Row> = {
  cell: (one) => {
    const { icon, label, tone } = lookOf(one);
    return (
      <Tag icon={icon} tone={tone}>
        {label}
      </Tag>
    );
  },
  className: "mid",
  key: "why",
  label: "Reason",
};
export const HOW_MANY: Column<Row> = {
  cell: (one) => one.reports || "",
  className: "num mid",
  key: "many",
  label: "Reports",
};
export const WAITED: Column<Row> = {
  cell: (one) => {
    const left = one.request && timeLeft(one.request);
    return left ? (
      <Tag tone={left.tone}>{left.label}</Tag>
    ) : (
      <span className="text-mute">{ago(one.openedAt)}</span>
    );
  },
  className: "num",
  key: "waited",
  label: "Waiting",
};
export const PASSED: Column<Row> = {
  cell: (one) =>
    one.passedBy ? (
      <span className="text-mute">From {one.passedBy}</span>
    ) : null,
  className: "wide",
  key: "passed",
  label: "Passed on",
};
export const RESULT: Column<Row> = {
  cell: (one) =>
    one.request
      ? resultOf(one.request)
      : one.outcome
        ? OUTCOMES[one.outcome]
        : "",
  className: "mid",
  key: "result",
  label: "Result",
};
export const CLOSED: Column<Row> = {
  cell: (one) =>
    one.closedAt ? (
      <span className="text-mute">
        {one.closedBy ? `${one.closedBy}, ` : null}
        {ago(one.closedAt)}
      </span>
    ) : null,
  className: "num",
  key: "closed",
  label: "Finished",
};
