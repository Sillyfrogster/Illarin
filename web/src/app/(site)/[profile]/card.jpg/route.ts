import { answerPicture, profileLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ profile: string }> },
) {
  return answerPicture(request, await profileLink((await params).profile));
}
