import "server-only";
import { cookies } from "next/headers";
import { api } from "./api/client";
import type { FoundPlace } from "./api/shapes";
import { REQUEST_KEY_HEADER } from "./takedown-send";
import type { Claim, TakedownRequest } from "./takedowns";

async function read<T>(path: string, headers?: HeadersInit, query?: object) {
  const { data } = await api<T>("GET", `/v1${path}`, {
    cache: "no-store",
    headers,
    query,
  });
  return data;
}

export const readRequest = (number: string, key: string) =>
  read<TakedownRequest>(`/takedowns/${encodeURIComponent(number)}`, {
    [REQUEST_KEY_HEADER]: key,
  });

export const readPlace = async (link: string) =>
  (await read<FoundPlace>("/takedowns/place", undefined, { link }))?.place;

export const readClaim = async (work: string) =>
  read<Claim>(`/works/${work}/claim`, { cookie: (await cookies()).toString() });
