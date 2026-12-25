import { answerDiscord, postLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return answerDiscord(await postLink((await params).slug));
}
