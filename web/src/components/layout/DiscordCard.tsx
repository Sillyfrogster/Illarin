import { siteAddress } from "@/lib/site-address";

// https://docs.discord.com/developers/link-previews/component-embeds
export function DiscordCard({ page }: { page: string }) {
  return (
    <link
      href={siteAddress(`${page}/discord.json`)}
      rel="discord:component-embed"
      type="application/json"
    />
  );
}
