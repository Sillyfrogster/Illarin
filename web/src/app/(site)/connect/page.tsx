import { cookies } from "next/headers";
import { LinkPage } from "@/components/connect/LinkPage";
import { fetchWork } from "@/lib/api/query";
import { safeInternalReturnPath } from "@/lib/internal-return";
import { uploadCovers } from "@/lib/popular-works";
import { pageMetadata } from "@/lib/site-metadata";
import { TYPE_LABELS } from "@/lib/work-types";
import { isWorkId, workHref } from "@/lib/work-url";

export const metadata = pageMetadata(
  "Link an app",
  "Link SillyTavern, Lumiverse or another app to your account.",
);

async function workAt(path: string | undefined) {
  const [, route, id] = path?.split(/[/?#]/) ?? [];
  if (route !== "a" || !id || !isWorkId(id)) return null;
  return fetchWork(id, (await cookies()).toString()).catch(() => null);
}

export default async function ConnectPage({
  searchParams,
}: PageProps<"/connect">) {
  const query = await searchParams;
  const request = typeof query.request === "string" ? query.request : undefined;
  const returnTo = safeInternalReturnPath(query.returnTo);
  const work = await workAt(returnTo);
  const cover = work?.media.find((one) => one.isCover);
  const here = new URLSearchParams();
  if (request) here.set("request", request);
  if (returnTo) here.set("returnTo", returnTo);
  return (
    <LinkPage
      back={work && returnTo ? { href: returnTo, name: work.name } : undefined}
      fromSettings={returnTo?.startsWith("/settings")}
      covers={
        work && cover
          ? [
              {
                cover: cover.detailUrl,
                creator: work.creator,
                href: workHref(work.id, work.name),
                id: work.id,
                kind: TYPE_LABELS[work.type],
                name: work.name,
              },
            ]
          : await uploadCovers()
      }
      request={request}
      returnTo={here.size ? `/connect?${here}` : "/connect"}
    />
  );
}
