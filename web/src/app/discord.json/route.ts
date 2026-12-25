import { answerDiscord, siteLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export const GET = async () => answerDiscord(await siteLink());
