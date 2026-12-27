import { redirect } from "next/navigation";
import { Settings } from "@/components/account/Settings";
import { fetchApps } from "@/lib/api/query";
import { ownSession } from "@/lib/own-session";
import { signInHref } from "@/lib/sign-in";

const DISCORD_NOTICES: Record<
  string,
  { message: string; tone: "done" | "stop" }
> = {
  attached: {
    message: "Discord is connected. You can sign in with it.",
    tone: "done",
  },
  claimed: {
    message: "That Discord account belongs to another Illarin account.",
    tone: "stop",
  },
  "email-conflict": {
    message: "That Discord account's email belongs to another Illarin account.",
    tone: "stop",
  },
  failed: { message: "Discord wasn't connected. Try again.", tone: "stop" },
};

const PATREON_NOTICES: typeof DISCORD_NOTICES = {
  connected: { message: "Patreon is connected.", tone: "done" },
  failed: { message: "Patreon wasn't connected. Try again.", tone: "stop" },
};

export const metadata = { title: "Settings" };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    discord?: string | string[];
    patreon?: string | string[];
  }>;
}) {
  const [session, { discord, patreon }] = await Promise.all([
    ownSession(),
    searchParams,
  ]);
  if (!session?.user) redirect(signInHref("/settings"));
  return (
    <Settings
      account={session.user}
      apps={await fetchApps().catch(() => [])}
      identity={session}
      notice={
        DISCORD_NOTICES[String(discord)] ?? PATREON_NOTICES[String(patreon)]
      }
    />
  );
}
