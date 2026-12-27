import type {
  Claim,
  Dispute,
  Place,
  PlaceWork,
  StaffRequest as Sent,
  TakedownRequest,
} from "@/lib/api/shapes";

export type { Claim, Dispute, Place, PlaceWork, TakedownRequest };

export const HOURS_TO_ACT = 48;
export const DAYS_TO_SUE = 14;
export const CLAIMS_ALLOWED = 3;
export const MOST_PLACES = 50;

export type StaffRequest = Sent & {
  id: string;
  others: { number: number; open: boolean; result: string }[];
};

export type RequestChange =
  | { act: "add"; words: string }
  | { act: "withdraw" }
  | { act: "court"; link: string; name: string; number: string };

export type StaffChange =
  | { act: "down"; links: string[] }
  | { act: "refuse"; note: string; others: boolean }
  | { act: "ask"; note: string }
  | { act: "pass"; note: string }
  | { act: "keep"; link: string }
  | { act: "again"; link: string };

export const waitsForStaff = (one: TakedownRequest) =>
  !one.withdrawnAt &&
  ((Boolean(one.completeAt) && !one.settled) ||
    one.places.some((place) => place.state === "court"));

export const dueAt = (one: TakedownRequest) =>
  one.completeAt
    ? new Date(Date.parse(one.completeAt) + HOURS_TO_ACT * 3_600_000)
    : undefined;

export const withoutScheme = (link: string) =>
  link.replace(/^https?:[/]{2}/, "");

export const placeName = ({ link, profile, work }: Place) =>
  work?.name ?? (profile ? `@${profile}` : withoutScheme(link));

export function resultOf(one: TakedownRequest): string {
  const states = new Set(one.places.map((place) => place.state));
  if (one.withdrawnAt) return "Taken back";
  if (states.has("court")) return "Went to court";
  if (states.has("disputed")) return "Disputed";
  if (states.has("down") || states.has("final")) return "Taken down";
  if (states.has("back")) return "Came back";
  return one.settled ? "Refused" : one.completeAt ? "Waiting" : "Needs more";
}

const EMAIL = /^\S+@\S+\.\S+$/;
export const isEmail = (typed: string) => EMAIL.test(typed.trim());
export const sameName = (one: string, other: string) =>
  one.trim().replace(/\s+/g, " ").toLowerCase() ===
  other.trim().replace(/\s+/g, " ").toLowerCase();

export const withOthers = (all: Sent[]): StaffRequest[] =>
  all.map((one) => ({
    ...one,
    id: `T-${one.number}`,
    others: all
      .filter(
        ({ number, sender }) =>
          number !== one.number &&
          sender.email.toLowerCase() === one.sender.email.toLowerCase(),
      )
      .map((other) => ({
        number: other.number,
        open: Boolean(other.completeAt) && !other.settled && !other.withdrawnAt,
        result: resultOf(other),
      })),
  }));
