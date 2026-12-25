import { answerPicture, postLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  return answerPicture(request, await postLink((await params).slug));
}
