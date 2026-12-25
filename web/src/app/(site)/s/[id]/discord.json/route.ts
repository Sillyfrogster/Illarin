import { answerDiscord, setupLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return answerDiscord(await setupLink((await params).id));
}
