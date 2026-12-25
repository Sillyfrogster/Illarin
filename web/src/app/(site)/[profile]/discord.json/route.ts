import { answerDiscord, profileLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ profile: string }> },
) {
  return answerDiscord(await profileLink((await params).profile));
}
