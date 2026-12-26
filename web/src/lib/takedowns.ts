import type { BrowseType } from "@/lib/api/query";

export const HOURS_TO_ACT = 48;
export const DAYS_TO_SUE = 14;
export const CLAIMS_ALLOWED = 3;
export const MOST_PLACES = 50;
export const MOST_A_DAY = 10;

export type About = "picture" | "copyright";

export type PlaceState =
  | "waiting"
  | "up"
  | "down"
  | "disputed"
  | "court"
  | "back"
  | "final";

export type PlaceWork = {
  adult: boolean;
  cover?: string;
  creator: string;
  id: string;
  name: string;
  type: BrowseType;
};

export type Dispute = {
  address: string;
  at: string;
  name: string;
  phone: string;
  until: string;
};

export type Court = { at: string; name: string; number: string };

export type Place = {
  court?: Court;
  dispute?: Dispute;
  link: string;
  profile?: string;
  state: PlaceState;
  work?: PlaceWork;
};

export type Sender = {
  address: string;
  email: string;
  name: string;
  phone: string;
};

export type TakedownRequest = {
  about: About;
  // what the sender added after staff asked for more
  added?: string;
  asked?: { at: string; by: string; note: string };
  // when everything needed had arrived, which starts the hours to act
  completeAt?: string;
  // for a picture, the person the sender asks for when it isn't themselves
  forWhom: string;
  number: number;
  passed?: { at: string; by: string; note: string };
  places: Place[];
  sender: Sender;
  sentAt: string;
  settled?: { at: string; by: string; note: string };
  // the copied work, or which picture it is
  what: string;
  whatLink: string;
  withdrawnAt?: string;
};

export type StaffRequest = TakedownRequest & {
  // upheld claims against each creator named in the request
  claims: Record<string, number>;
  id: string;
  others: { number: number; open: boolean; result: string }[];
};

export type NewRequest = {
  about: About;
  forWhom: string;
  links: string[];
  sender: Sender;
  what: string;
  whatLink: string;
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

export type Claim = {
  claimant: string;
  // upheld claims against the creator, this one included
  count: number;
  state: PlaceState;
  until?: string;
  what: string;
  whatLink: string;
};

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
