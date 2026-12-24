import { type Answer, ask } from "./request";
import type {
  People,
  Person,
  PersonDetails,
  RecordEntry,
  Report,
  ReportDay,
  ReportWork,
  RestrictedProfile,
  Record as StaffRecord,
} from "./shapes";
export type {
  People,
  Person,
  PersonDetails,
  RecordEntry,
  Report,
  ReportDay,
  ReportWork,
  StaffRecord,
};

export type PeopleSearch = {
  find: string;
  order: string;
  show: "" | "restricted" | "closing";
};
export type RecordSearch = { by: string; find: string };

async function read<T>(
  path: string,
  query?: object,
  signal?: AbortSignal,
): Promise<T> {
  const answer = await ask<T>("GET", path, { query, signal });
  if (answer.value) return answer.value;
  throw new Error(answer.error ?? "That could not be loaded.");
}

export const readReport = (days: number, signal?: AbortSignal) =>
  read<Report>("/staff/report", { days }, signal);

export const readPeople = (
  search: PeopleSearch,
  skip = 0,
  signal?: AbortSignal,
) => read<People>("/staff/people", { ...search, skip }, signal);

export const readPerson = (handle: string, signal?: AbortSignal) =>
  read<PersonDetails>(
    `/staff/people/${encodeURIComponent(handle)}`,
    undefined,
    signal,
  );

export const readRecord = (
  search: RecordSearch,
  after?: string,
  signal?: AbortSignal,
) => read<StaffRecord>("/staff/record", { ...search, after }, signal);

// keepalive lets the change reach the server when someone closes the tab during its last seconds
const change = (
  method: "PUT" | "DELETE",
  path: string,
  reason?: string,
): Promise<Answer<unknown>> =>
  ask(method, path, {
    body: reason === undefined ? undefined : { reason },
    keepalive: true,
  });

const profile = (handle: string) =>
  `/profiles/${encodeURIComponent(handle)}/restricted`;

export const sendRestriction = (handle: string, reason: string) =>
  change("PUT", profile(handle), reason) as Promise<Answer<RestrictedProfile>>;
export const sendRestored = (handle: string) =>
  change("DELETE", profile(handle));
export const sendTwoStepOff = (handle: string, reason: string) =>
  change(
    "DELETE",
    `/staff/people/${encodeURIComponent(handle)}/two-step`,
    reason,
  );
