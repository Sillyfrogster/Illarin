import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Home } from "@/components/home/Home";
import { sharedMetadata } from "@/lib/link-address";
import { SITE_CARD, SITE_DESCRIPTION } from "@/lib/site-metadata";

const HOME_TITLE = "Illarin · Characters for AI roleplay";

import { DiscordCard } from "@/components/layout/DiscordCard";

export const metadata = {
  ...sharedMetadata({
    description: SITE_DESCRIPTION,
    picture: SITE_CARD.url,
    title: HOME_TITLE,
    url: "/",
  }),
  title: { absolute: HOME_TITLE },
};

export default async function HomePage() {
  if ((await cookies()).has("illarin_session")) redirect("/browse");
  return (
    <>
      <DiscordCard page="" />
      <Home />
    </>
  );
}
