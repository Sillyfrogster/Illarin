import { takedownPath } from "@/lib/takedown";
import { type Answer, ask } from "./request";
import type {
  AlertChannel,
  Case,
  CaseDetails,
  CaseReport,
  Cases,
  CaseWork,
  Failure,
  Failures,
  Health,
  LimitHit,
  People,
  Person,
  PersonDetails,
  RecordEntry,
  Report,
  ReportDay,
  RestrictedProfile,
  SharedFile,
  Record as StaffRecord,
  SupportedPerson,
  SupportList,
  Takedown,
  Takedowns,
  Team,
  Member as TeamMember,
  File as WorkFile,
} from "./shapes";
export type {
  AlertChannel,
  Case,
  CaseDetails,
  CaseReport,
  Failure,
  LimitHit,
  Takedown,
  TeamMember,
  WorkFile,
  Person,
  RecordEntry,
  Report,
  ReportDay,
  SharedFile,
  SupportedPerson,
  SupportList,
};

export type PeopleSearch = {
  find: string;
  order: string;
  show: "" | "restricted" | "suspended" | "closed" | "closing" | "limited";
};
type RecordSearch = { by?: string; find?: string; work?: string };
export type CaseShow = "open" | "urgent" | "again" | "profiles" | "done";
export type ErrorShow = "open" | "fixed";
export type TakedownShow = "all" | "asked" | "final";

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

export const readCases = (
  search: { find: string; show: CaseShow },
  skip = 0,
  signal?: AbortSignal,
) => read<Cases>("/staff/cases", { ...search, skip }, signal);

export const readCase = (id: string, signal?: AbortSignal) =>
  read<CaseDetails>(`/staff/cases/${id}`, undefined, signal);

export const readTakedowns = (
  search: { find: string; show: TakedownShow },
  skip = 0,
  signal?: AbortSignal,
) => read<Takedowns>("/staff/takedowns", { ...search, skip }, signal);

export const readErrors = (
  search: { find: string; show: ErrorShow },
  signal?: AbortSignal,
) => read<Failures>("/staff/errors", search, signal);

export const readHealth = (signal?: AbortSignal) =>
  read<Health>("/staff/health", undefined, signal);

export const readTeam = (signal?: AbortSignal) =>
  read<Team>("/staff/team", undefined, signal);

export const readSupport = (signal?: AbortSignal) =>
  read<SupportList>("/staff/support", undefined, signal);

export const readFile = (id: string, signal?: AbortSignal) =>
  read<WorkFile>(`/staff/works/${id}/file`, undefined, signal);

// keepalive lets the change reach the server when someone closes the tab during its last seconds
const change = (
  method: "PUT" | "DELETE",
  path: string,
  reason?: string,
  more?: object,
): Promise<Answer<unknown>> =>
  ask(method, path, {
    body: reason === undefined ? undefined : { reason, ...more },
    keepalive: true,
  });

const profile = (handle: string) =>
  `/profiles/${encodeURIComponent(handle)}/restricted`;

export const sendRestriction = (handle: string, reason: string) =>
  change("PUT", profile(handle), reason) as Promise<Answer<RestrictedProfile>>;
export const sendRestored = (handle: string) =>
  change("DELETE", profile(handle));

const person = (handle: string, part: string) =>
  `/staff/people/${encodeURIComponent(handle)}/${part}`;

export const sendTwoStepOff = (handle: string, reason: string) =>
  change("DELETE", person(handle, "two-step"), reason);
export const sendSuspension = (handle: string, reason: string, days: number) =>
  change("PUT", person(handle, "suspension"), reason, { days });
export const sendSuspensionEnded = (handle: string) =>
  change("DELETE", person(handle, "suspension"));
export const sendClosing = (handle: string, reason: string, noCopy: boolean) =>
  change("PUT", person(handle, "closing"), reason, { noCopy });
export const sendReopened = (handle: string) =>
  change("DELETE", person(handle, "closing"));

export type StaffRole = TeamMember["role"];
export const sendRole = (handle: string, role: StaffRole) =>
  change("PUT", person(handle, role));
export const sendRoleRemoved = (handle: string, role: StaffRole) =>
  change("DELETE", person(handle, role));

export const sendSupport = (handle: string, reason: string, months: number) =>
  change("PUT", person(handle, "support"), reason, { months });
export const sendSupportEnded = (handle: string, reason: string) =>
  change("DELETE", person(handle, "support"), reason);

export type AlertVia = "discord" | "email";
export const sendAlertAddress = (
  kind: AlertChannel["kind"],
  via: AlertVia,
  address: string,
) => ask("PUT", `/staff/alerts/${kind}/${via}`, { body: { address } });
export const sendAlertTest = (kind: AlertChannel["kind"], via: AlertVia) =>
  ask("POST", `/staff/alerts/${kind}/${via}/test`);

type Subject = Pick<CaseWork, "id" | "type">;

export const sendTakedown = (work: Subject, reason: string) =>
  change("PUT", takedownPath(work), reason);
export const sendRestoredWork = (work: Subject) =>
  change("DELETE", takedownPath(work));
export const sendKeptDown = (work: Subject, reason: string) =>
  change("PUT", `${takedownPath(work)}/final`, reason);
export const readSharedFiles = (id: string, signal?: AbortSignal) =>
  read<SharedFile[]>(`/staff/works/${id}/shared`, undefined, signal);
export const sendErased = (id: string, name: string, reason: string) =>
  ask("DELETE", `/staff/works/${id}`, { body: { name, reason } });
export const sendAdult = (id: string, adult: boolean) =>
  change(adult ? "PUT" : "DELETE", `/works/${id}/adult`);
export const sendCleared = (id: string) =>
  change("PUT", `/staff/cases/${id}/cleared`);
export const sendPassed = (id: string, note: string) =>
  change("PUT", `/staff/cases/${id}/passed`, note);
export const sendFixed = (id: string) =>
  change("PUT", `/staff/errors/${id}/fixed`);
