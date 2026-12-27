import { ask } from "./api/request";
import type {
  DisputeForm,
  FoundPlace,
  RequestForm,
  SentRequest,
  StaffRequests,
} from "./api/shapes";
import {
  type RequestChange,
  type StaffChange,
  type TakedownRequest,
  withOthers,
} from "./takedowns";

export const REQUEST_KEY_HEADER = "X-Takedown-Key";

export async function findPlace(link: string) {
  const { value } = await ask<FoundPlace>("GET", "/takedowns/place", {
    query: { link },
  });
  return value ? (value.place ?? null) : undefined;
}

export const sendTakedownRequest = (body: RequestForm) =>
  ask<SentRequest>("POST", "/takedowns", { body });

export function sendRequestChange(
  number: TakedownRequest["number"],
  key: string,
  change: RequestChange,
) {
  const headers = { [REQUEST_KEY_HEADER]: key };
  const path = `/takedowns/${number}`;
  if (change.act === "withdraw") return ask("DELETE", path, { headers });
  const { act, ...body } = change;
  return ask("POST", `${path}/${act === "add" ? "answer" : "court"}`, {
    body,
    headers,
  });
}

export const sendDispute = (work: string, body: DisputeForm) =>
  ask("POST", `/works/${work}/claim/dispute`, { body });

export async function readStaffRequests() {
  const { error, value } = await ask<StaffRequests>("GET", "/staff/requests");
  if (!value) throw new Error(error);
  return withOthers(value.requests);
}

function decisionOf(change: StaffChange): [string, object] {
  switch (change.act) {
    case "down":
      return ["down", { links: change.links }];
    case "refuse":
      return ["refused", { others: change.others, reason: change.note }];
    case "ask":
      return ["asked", { reason: change.note }];
    case "pass":
      return ["passed", { reason: change.note }];
    default:
      return ["court", { found: change.act === "keep", link: change.link }];
  }
}

export function sendStaffChange(number: number, change: StaffChange) {
  const [part, body] = decisionOf(change);
  return ask("PUT", `/staff/requests/${number}/${part}`, {
    body,
    keepalive: true,
  });
}
