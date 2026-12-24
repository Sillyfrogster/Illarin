import "server-only";
import { cookies } from "next/headers";
import { api } from "@/lib/api/client";
import type { SessionState } from "@/lib/api/shapes";

export async function ownSession(): Promise<SessionState | undefined> {
  const { data } = await api<SessionState>("GET", "/v1/auth/session", {
    cache: "no-store",
    headers: { cookie: (await cookies()).toString() },
  });
  return data;
}
