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

const DECISIONS = {
  again: "court",
  ask: "asked",
  down: "down",
  keep: "court",
  pass: "passed",
  refuse: "refused",
};

function decisionOf(change: StaffChange) {
  switch (change.act) {
    case "down":
      return { links: change.links };
    case "refuse":
      return { others: change.others, reason: change.note };
    case "ask":
    case "pass":
      return { reason: change.note };
    default:
      return { found: change.act === "keep", link: change.link };
  }
}

export const sendStaffChange = (number: number, change: StaffChange) =>
  ask("PUT", `/staff/requests/${number}/${DECISIONS[change.act]}`, {
    body: decisionOf(change),
    keepalive: true,
  });
