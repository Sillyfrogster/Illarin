import { useQuery } from "@tanstack/react-query";
import {
  Bug,
  Copy,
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
import { type Case, readCases } from "@/lib/api/staff";
import { TYPE_LABELS } from "@/lib/work-types";
import { ago, type Column, Face, Tag, Thumb, type Tone } from "./parts";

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

const lookOf = (one: Case): Look =>
  one.reason && !one.again
    ? LOOKS[one.reason]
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

export const useOpenCases = () =>
  useQuery({
    queryFn: ({ signal }) => readCases({ find: "", show: "open" }, 0, signal),
    queryKey: ["staff", "cases", "waiting"],
    refetchInterval: 60_000,
  });

export const nameOf = (one: Case) =>
  one.work?.name ?? (one.displayName || one.handle);

export const ABOUT: Column<Case> = {
  cell: (one) => (
    <span className="flex min-w-0 items-center gap-3">
      {one.work ? (
        <Thumb cover={one.work.cover} type={one.work.type as BrowseType} />
      ) : (
        <Face
          className="size-9"
          handle={one.handle}
          url={one.avatarUrl ?? null}
        />
      )}
      <span className="min-w-0">
        <span className="block max-w-64 truncate leading-snug font-medium text-ink">
          {nameOf(one)}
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
            : `Profile of @${one.handle}`}
        </span>
      </span>
    </span>
  ),
  key: "about",
  label: "About",
};
export const WHY: Column<Case> = {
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
export const HOW_MANY: Column<Case> = {
  cell: (one) => one.reports || "",
  className: "num mid",
  key: "many",
  label: "Reports",
};
export const WAITED: Column<Case> = {
  cell: (one) => <span className="text-mute">{ago(one.openedAt)}</span>,
  className: "num",
  key: "waited",
  label: "Waiting",
};
export const PASSED: Column<Case> = {
  cell: (one) =>
    one.passedBy ? (
      <span className="text-mute">From {one.passedBy}</span>
    ) : null,
  className: "wide",
  key: "passed",
  label: "Passed on",
};
export const RESULT: Column<Case> = {
  cell: (one) => (one.outcome ? OUTCOMES[one.outcome] : ""),
  className: "mid",
  key: "result",
  label: "Result",
};
export const CLOSED: Column<Case> = {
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
