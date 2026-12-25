import { answerPicture, workLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return answerPicture(request, await workLink((await params).id));
}
