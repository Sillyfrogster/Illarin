import { TakedownForm } from "@/components/takedown/TakedownForm";
import { pageMetadata } from "@/lib/site-metadata";
import { readPlace } from "@/lib/takedown-read";
import { isWorkId } from "@/lib/work-url";

export const metadata = pageMetadata(
  "Ask for a takedown",
  "Have your own work, or a sexual picture of you, taken down from Illarin.",
);

export default async function TakedownPage({
  searchParams,
}: PageProps<"/takedown">) {
  const { about, work } = await searchParams;
  const place =
    typeof work === "string" && isWorkId(work)
      ? await readPlace(`illarin.com/a/${work}`)
      : undefined;
  return (
    <TakedownForm
      start={about === "picture" || about === "copyright" ? about : undefined}
      place={place}
    />
  );
}
