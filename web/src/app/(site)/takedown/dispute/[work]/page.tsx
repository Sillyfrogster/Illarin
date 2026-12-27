import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { DisputeForm } from "@/components/takedown/DisputeForm";
import { fetchWork } from "@/lib/api/query";
import { ownSession } from "@/lib/own-session";
import { signInHref } from "@/lib/sign-in";
import { readClaim } from "@/lib/takedown-read";
import { isWorkId, workHref } from "@/lib/work-url";

export const metadata = {
  robots: { follow: false, index: false },
  title: "Dispute a claim",
};

export default async function DisputePage({
  params,
}: PageProps<"/takedown/dispute/[work]">) {
  const { work: id } = await params;
  if (!isWorkId(id)) notFound();
  const account = (await ownSession())?.user;
  if (!account) redirect(signInHref(`/takedown/dispute/${id}`));
  const [claim, work] = await Promise.all([
    readClaim(id),
    fetchWork(id, (await cookies()).toString()),
  ]);
  if (!claim || !work) notFound();
  if (claim.state !== "down") redirect(workHref(id, work.name));
  return (
    <DisputeForm
      claim={claim}
      work={{
        adult: Boolean(work.isNsfw),
        cover: work.media.find((one) => one.isCover)?.thumbUrl,
        creator: work.creator,
        id,
        name: work.name,
        type: work.type,
      }}
    />
  );
}
