import { notFound } from "next/navigation";
import { RequestPage } from "@/components/takedown/RequestPage";
import { readRequest } from "@/lib/takedown-store";

export async function generateMetadata({
  params,
}: PageProps<"/takedown/[number]">) {
  return {
    robots: { follow: false, index: false },
    title: `Takedown request ${(await params).number}`,
  };
}

export default async function TakedownRequestPage({
  params,
  searchParams,
}: PageProps<"/takedown/[number]">) {
  const { key } = await searchParams;
  const request =
    typeof key === "string"
      ? await readRequest(Number((await params).number), key)
      : undefined;
  if (!request || typeof key !== "string") notFound();
  return (
    <RequestPage key={request.completeAt} request={request} secret={key} />
  );
}
