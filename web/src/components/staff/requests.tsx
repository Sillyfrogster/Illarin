import { useQuery } from "@tanstack/react-query";
import { Copyright, Gavel, ImageOff, MailQuestion } from "lucide-react";
import type { Case } from "@/lib/api/staff";
import { readStaffRequests } from "@/lib/takedown-send";
import {
  dueAt,
  placeName,
  type StaffRequest,
  waitsForStaff,
} from "@/lib/takedowns";
import type { Tone } from "./parts";

export type Row = Case & { request?: StaffRequest };

export const isCourt = (one: StaffRequest) =>
  one.places.some((place) => place.state === "court");

export const asRow = (request: StaffRequest): Row => {
  const [first] = request.places;
  const work = first?.work;
  const waiting = waitsForStaff(request);
  return {
    again: false,
    closedAt: waiting
      ? undefined
      : (request.withdrawnAt ?? request.settled?.at),
    closedBy: waiting ? undefined : request.settled?.by,
    displayName: first?.profile ?? (first ? placeName(first) : ""),
    handle: work?.creator ?? first?.profile ?? "",
    id: request.id,
    openedAt:
      request.places.find((one) => one.state === "court")?.court?.at ??
      request.completeAt ??
      request.sentAt,
    passedBy: request.passed?.by,
    reports: 0,
    request,
    urgent: request.about === "picture",
    work: work && { ...work, deleted: false },
  };
};

const byDue = (one: StaffRequest, other: StaffRequest) =>
  Number(other.about === "picture" && !isCourt(other)) -
    Number(one.about === "picture" && !isCourt(one)) ||
  (dueAt(one)?.getTime() ?? Number.POSITIVE_INFINITY) -
    (dueAt(other)?.getTime() ?? Number.POSITIVE_INFINITY);

const HURRY = 12 * 3_600_000;

// what can hurt someone, or is nearly late, comes before the claims that still have time
function rank({ request, urgent }: Row) {
  if (urgent) return request ? 0 : 1;
  const due = request && !isCourt(request) && dueAt(request)?.getTime();
  if (due && due - Date.now() < HURRY) return 0;
  return request ? 2 : 3;
}

export const inTurn = (rows: Row[]) =>
  rows.toSorted((one, other) => rank(one) - rank(other));

export function useRequests() {
  const { data = [] } = useQuery({
    queryFn: readStaffRequests,
    queryKey: ["staff", "requests"],
    refetchInterval: 60_000,
  });
  return {
    all: data,
    asked: data.filter((one) => !one.completeAt && !one.withdrawnAt),
    done: data.filter(
      (one) => one.withdrawnAt || (one.settled && !waitsForStaff(one)),
    ),
    open: data.filter(waitsForStaff).toSorted(byDue),
  };
}

export function lookOfRequest(one: StaffRequest) {
  if (isCourt(one) && !one.withdrawnAt)
    return { icon: Gavel, label: "Went to court", tone: "blue" as Tone };
  if (!one.completeAt && !one.withdrawnAt)
    return {
      icon: MailQuestion,
      label: "Waiting for its sender",
      tone: "grey" as Tone,
    };
  return one.about === "picture"
    ? {
        icon: ImageOff,
        label: "Sexual picture of someone",
        tone: "rose" as Tone,
      }
    : { icon: Copyright, label: "Copyright claim", tone: "violet" as Tone };
}

export function timeLeft(one: StaffRequest) {
  const due = dueAt(one)?.getTime();
  if (!due || isCourt(one)) return;
  const minutes = Math.round((due - Date.now()) / 60_000);
  const size = Math.abs(minutes);
  const length =
    size < 60 ? `${Math.max(1, size)}m` : `${Math.floor(size / 60)}h`;
  return {
    label: minutes < 0 ? `${length} late` : `${length} left`,
    share: Math.min(1, Math.max(0, minutes / (48 * 60))),
    tone: (minutes < 0 ? "rose" : minutes < 720 ? "amber" : "grey") as Tone,
  };
}
