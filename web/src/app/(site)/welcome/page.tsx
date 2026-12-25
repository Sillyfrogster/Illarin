import { redirect } from "next/navigation";
import { Welcome } from "@/components/account/Welcome";
import { fetchApps } from "@/lib/api/query";
import { safeInternalReturnPath } from "@/lib/internal-return";
import { ownSession } from "@/lib/own-session";
import { uploadCovers } from "@/lib/popular-works";

export const metadata = { title: "Welcome" };

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string | string[] }>;
}) {
  const [session, { returnTo }] = await Promise.all([
    ownSession(),
    searchParams,
  ]);
  if (!session?.user) redirect("/sign-in");
  const [apps, covers] = await Promise.all([
    fetchApps().catch(() => []),
    uploadCovers(),
  ]);
  return (
    <Welcome
      account={session.user}
      apps={apps}
      covers={covers}
      returnTo={safeInternalReturnPath(returnTo)}
    />
  );
}
