import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api } from "@/lib/api/client";
import type { SessionState } from "@/lib/api/shapes";

export default async function YourWork() {
  const { data: session, error } = await api<SessionState>(
    "GET",
    "/v1/auth/session",
    {
      headers: { cookie: (await cookies()).toString() },
      cache: "no-store",
    },
  );
  if (error) throw new Error("Could not read your account");
  redirect(
    session?.user
      ? `/@${session.user.handle}`
      : `/sign-in?returnTo=${encodeURIComponent("/work")}`,
  );
}
