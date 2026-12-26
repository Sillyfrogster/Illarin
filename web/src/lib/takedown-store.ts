import "server-only";
import { readFile, rename, writeFile } from "node:fs/promises";
import { headers } from "next/headers";
import { BROWSER_MUTATION_HEADER } from "@/lib/api/browser-mutation";
import { api } from "@/lib/api/client";
import type { WorkDetail } from "@/lib/api/query";
import { ownSession } from "./own-session";
import { siteUrl } from "./site-metadata";
import {
  type Claim,
  DAYS_TO_SUE,
  type Dispute,
  MOST_A_DAY,
  MOST_PLACES,
  type NewRequest,
  type Place,
  type RequestChange,
  resultOf,
  type StaffChange,
  type StaffRequest,
  type TakedownRequest,
  waitsForStaff,
  withoutScheme,
} from "./takedowns";
import { readWorkLink } from "./work-url";

// the API has no takedown requests, so they live in this file and nobody can send one without it
type Kept = { key: string; request: TakedownRequest };

const FILE = process.env.TAKEDOWNS_FILE;
export const keepsTakedowns = Boolean(FILE);
let turn: Promise<unknown> = Promise.resolve();

async function readAll(): Promise<Kept[]> {
  if (!FILE) return [];
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch {
    return [];
  }
}

function inTurn<T>(act: (kept: Kept[]) => T | Promise<T>): Promise<T> {
  const next = turn.then(async () => {
    const kept = await readAll();
    const answer = await act(kept);
    if (FILE) {
      await writeFile(`${FILE}.new`, JSON.stringify(kept, null, 2));
      await rename(`${FILE}.new`, FILE);
    }
    return answer;
  });
  turn = next.catch(() => {});
  return next;
}

const now = () => new Date().toISOString();

export async function placeAt(typed: string): Promise<Place | undefined> {
  let address: URL;
  try {
    address = new URL(`https://${withoutScheme(typed.trim())}`);
  } catch {
    return;
  }
  const home = new URL(siteUrl);
  if (
    address.host !== home.host &&
    !/^(www\.)?illarin\.com$/.test(address.host)
  )
    return;
  const link = `${home.origin}${address.pathname}${address.search}`;
  const profile = address.pathname.match(/^\/@([a-z0-9._]+)\/?$/i)?.[1];
  const id = readWorkLink(link, home.origin);
  if (!id) return { link, profile, state: "waiting" };
  const { data } = await api<WorkDetail>("GET", `/v1/works/${id}`, {
    cache: "no-store",
    headers: { cookie: (await headers()).get("cookie") ?? "" },
  });
  if (!data) return { link, state: "waiting" };
  return {
    link: `${home.origin}/a/${id}`,
    state: "waiting",
    work: {
      adult: Boolean(data.isNsfw),
      cover: data.media.find((one) => one.isCover)?.thumbUrl,
      creator: data.creator,
      id,
      name: data.name,
      type: data.type,
    },
  };
}

export async function sendRequest(sent: NewRequest) {
  const places = await Promise.all(
    sent.links.slice(0, MOST_PLACES).map(placeAt),
  );
  return inTurn((kept) => {
    const day = Date.now() - 86_400_000;
    const today = kept.filter(
      ({ request }) =>
        request.sender.email === sent.sender.email &&
        Date.parse(request.sentAt) > day,
    );
    if (today.length >= MOST_A_DAY) return "often";
    const at = now();
    const request: TakedownRequest = {
      about: sent.about,
      completeAt: at,
      forWhom: sent.forWhom,
      number: Math.max(1000, ...kept.map((one) => one.request.number)) + 1,
      places: places.filter((one) => one !== undefined),
      sender: sent.sender,
      sentAt: at,
      what: sent.what,
      whatLink: sent.whatLink,
    };
    const key = crypto.randomUUID();
    kept.push({ key, request });
    return { key, number: request.number };
  });
}

export async function readRequest(number: number, key: string) {
  const found = (await readAll()).find((one) => one.request.number === number);
  return found?.key === key ? found.request : undefined;
}

export const changeRequest = (
  number: number,
  key: string,
  change: RequestChange,
) =>
  inTurn((kept) => {
    const request = kept.find(
      (one) => one.request.number === number && one.key === key,
    )?.request;
    if (!request) return false;
    if (change.act === "add") {
      request.added = change.words;
      request.completeAt = now();
      return true;
    }
    if (change.act === "withdraw") {
      request.withdrawnAt = now();
      return true;
    }
    const place = request.places.find((one) => one.link === change.link);
    if (place?.state !== "disputed") return false;
    place.state = "court";
    place.court = { at: now(), name: change.name, number: change.number };
    return true;
  });

async function claimed(work: string) {
  for (const one of (await readAll()).toReversed()) {
    const place = one.request.places.find(
      (each) =>
        each.work?.id === work &&
        ["down", "disputed", "court", "final"].includes(each.state),
    );
    if (place && one.request.about === "copyright")
      return { place, request: one.request };
  }
}

const upheld = (kept: Kept[], creator: string) =>
  kept.filter(
    ({ request }) =>
      request.about === "copyright" &&
      request.places.some(
        (place) =>
          place.work?.creator === creator &&
          ["down", "disputed", "court", "final"].includes(place.state),
      ),
  ).length;

export async function readClaim(work: string): Promise<Claim | undefined> {
  const found = await claimed(work);
  if (!found) return;
  const { place, request } = found;
  return {
    claimant: request.sender.name,
    count: upheld(await readAll(), place.work?.creator ?? ""),
    state: place.state,
    until: place.dispute?.until,
    what: request.what,
    whatLink: request.whatLink,
  };
}

export const disputeClaim = (
  work: string,
  sent: Pick<Dispute, "address" | "name" | "phone">,
) =>
  inTurn((kept) => {
    for (const { request } of kept)
      for (const place of request.places)
        if (
          place.work?.id === work &&
          place.state === "down" &&
          request.about === "copyright"
        ) {
          const until = Date.now() + DAYS_TO_SUE * 86_400_000;
          place.state = "disputed";
          place.dispute = {
            ...sent,
            at: now(),
            until: new Date(until).toISOString(),
          };
          return true;
        }
    return false;
  });

export async function staffAsks() {
  const account = (await ownSession())?.user;
  return account?.role === "admin" || account?.role === "moderator"
    ? account.handle
    : undefined;
}

export async function staffRequests(): Promise<StaffRequest[]> {
  const kept = await readAll();
  return kept.map(({ request }) => ({
    ...request,
    claims: Object.fromEntries(
      request.places.flatMap(({ work }) =>
        work ? [[work.creator, upheld(kept, work.creator)]] : [],
      ),
    ),
    id: `T-${request.number}`,
    others: kept
      .filter(
        (one) =>
          one.request.number !== request.number &&
          one.request.sender.email === request.sender.email,
      )
      .map((one) => ({
        number: one.request.number,
        open: waitsForStaff(one.request),
        result: resultOf(one.request),
      })),
  }));
}

// the browser's own proof is passed on, so another site can't take a work down through this one
async function moveWork(id: string, reason?: string) {
  const from = await headers();
  const { response } = await api(
    reason ? "PUT" : "DELETE",
    `/v1/works/${id}/takedown`,
    {
      body: reason ? { reason } : undefined,
      headers: {
        cookie: from.get("cookie") ?? "",
        origin: from.get("origin") ?? "",
        [BROWSER_MUTATION_HEADER]: from.get(BROWSER_MUTATION_HEADER) ?? "",
      },
    },
  );
  return response.ok || response.status === 404;
}

const reasonFor = (request: TakedownRequest) =>
  request.about === "picture"
    ? "It has a sexual picture of a real person who didn’t agree to it."
    : `${request.sender.name} says it uses their work: ${request.what}`.slice(
        0,
        500,
      );

export const decideRequest = (
  number: number,
  by: string,
  change: StaffChange,
) =>
  inTurn(async (kept) => {
    const request = kept.find((one) => one.request.number === number)?.request;
    if (!request) return false;
    const at = now();
    switch (change.act) {
      case "ask":
        request.asked = { at, by, note: change.note };
        request.completeAt = undefined;
        request.added = undefined;
        return true;
      case "pass":
        request.passed = { at, by, note: change.note };
        return true;
      case "refuse": {
        const refused = kept.filter(
          (one) =>
            one.request === request ||
            (change.others &&
              one.request.sender.email === request.sender.email &&
              one.request.completeAt &&
              !one.request.settled),
        );
        for (const one of refused) {
          one.request.settled = { at, by, note: change.note };
          for (const place of one.request.places) place.state = "up";
        }
        return true;
      }
      case "down":
        for (const place of request.places) {
          const down = change.links.includes(place.link);
          if (down && place.work)
            if (!(await moveWork(place.work.id, reasonFor(request))))
              return false;
          place.state = down ? "down" : "up";
        }
        request.settled = { at, by, note: "" };
        return true;
      default: {
        const place = request.places.find((one) => one.link === change.link);
        if (place?.state !== "court") return false;
        place.state = change.act === "keep" ? "final" : "disputed";
        if (change.act === "again") place.court = undefined;
        return true;
      }
    }
  });
