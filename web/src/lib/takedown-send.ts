import { markBrowserMutation } from "./api/browser-mutation";
import type {
  NewRequest,
  Place,
  RequestChange,
  StaffChange,
  StaffRequest,
} from "./takedowns";

export const UNSENT = "That didn’t send. Check your connection and try again.";

async function call<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; value?: T }> {
  const headers = new Headers();
  markBrowserMutation(method, headers);
  try {
    const answer = await fetch(`/takedowns${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers,
      keepalive: method === "PUT",
      method,
    });
    return {
      status: answer.status,
      value: answer.ok ? await answer.json() : undefined,
    };
  } catch {
    return { status: 0 };
  }
}

export async function findPlace(
  link: string,
): Promise<Place | null | undefined> {
  const { value } = await call<{ place?: Place }>(
    "GET",
    `?link=${encodeURIComponent(link)}`,
  );
  return value ? (value.place ?? null) : undefined;
}

export const sendTakedownRequest = (request: NewRequest) =>
  call<{ key: string; number: number }>("POST", "", request);

export const sendRequestChange = async (
  number: number,
  key: string,
  change: RequestChange,
) => Boolean((await call("POST", `/${number}`, { change, key })).value);

export const sendDispute = async (dispute: {
  address: string;
  name: string;
  phone: string;
  work: string;
}) => Boolean((await call("POST", "/dispute", dispute)).value);

export async function readStaffRequests(): Promise<StaffRequest[]> {
  const { value } = await call<{ requests: StaffRequest[] }>("GET", "");
  return value?.requests ?? [];
}

export const sendStaffChange = async (number: number, change: StaffChange) =>
  (await call("PUT", `/${number}`, change)).value
    ? {}
    : { error: "Someone may have decided it already. Look at it again." };
