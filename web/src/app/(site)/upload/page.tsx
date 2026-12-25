import { cookies } from "next/headers";
import { api } from "@/lib/api/client";
import type { SessionState } from "@/lib/api/shapes";
import { uploadCovers } from "@/lib/popular-works";
import { pageMetadata } from "@/lib/site-metadata";
import { UploadFlow } from "./UploadFlow";

export const metadata = pageMetadata(
  "Upload",
  "Upload a character, lorebook, preset, theme, pack or extension.",
);

export default async function UploadPage() {
  const { data: session } = await api<SessionState>("GET", "/v1/auth/session", {
    headers: { cookie: (await cookies()).toString() },
    cache: "no-store",
  });
  return <UploadFlow covers={await uploadCovers(session?.user?.handle)} />;
}
