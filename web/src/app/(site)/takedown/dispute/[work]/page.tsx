import { notFound, redirect } from "next/navigation";
import { DisputeForm } from "@/components/takedown/DisputeForm";
import { ownSession } from "@/lib/own-session";
import { signInHref } from "@/lib/sign-in";
import { placeAt, readClaim } from "@/lib/takedown-store";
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
  const [claim, place] = await Promise.all([
    readClaim(id),
    placeAt(`illarin.com/a/${id}`),
  ]);
  if (!claim || place?.work?.creator !== account.handle) notFound();
  if (claim.state !== "down") redirect(workHref(id, place.work.name));
  return <DisputeForm claim={claim} place={place} work={place.work} />;
}
