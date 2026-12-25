import { answerPicture, siteLink } from "@/lib/shared-link";

export const dynamic = "force-dynamic";

export const GET = async (request: Request) =>
  answerPicture(request, await siteLink());
