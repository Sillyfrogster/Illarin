import { cookies } from "next/headers";
import { AppReads } from "@/components/home/AppReads";
import { PublishBand } from "@/components/home/Closing";
import { HomeOpening } from "@/components/home/HomeOpening";
import { HomeTypes } from "@/components/home/HomeTypes";
import { Shell } from "@/components/layout/Shell";
import { fetchWorks } from "@/lib/api/query";
import { WORK_TYPES } from "@/lib/work-types";

const PER_TYPE = 12;

/** HOME_TYPES leaves out packs, which only Lumiverse reads. */
const HOME_TYPES = WORK_TYPES.filter((type) => type !== "pack");

export default async function HomePage() {
  const cookie = (await cookies()).toString();
  const found = await Promise.all(
    HOME_TYPES.map((type) =>
      fetchWorks(
        { type, sort: "downloads", limit: PER_TYPE },
        cookie,
        AbortSignal.timeout(6000),
      )
        .then((page) => ({ type, page }))
        .catch(() => null),
    ),
  );
  const lists = found
    .filter((list) => list !== null)
    .filter((list) => list.page.total > 0);
  const covered = lists.map((list) =>
    list.page.items.filter((work) => work.cover && !work.isNsfw),
  );
  const works = Array.from({ length: PER_TYPE }, (_, at) =>
    covered.flatMap((items) => items[at] ?? []),
  )
    .flat()
    .slice(0, 8);
  const opened = new Set(works.map((work) => work.id));

  return (
    <>
      <HomeOpening works={works} />
      <HomeTypes leaveOut={opened} lists={lists} />
      <Shell as="section" className="pt-chapter">
        <AppReads />
      </Shell>
      <PublishBand />
    </>
  );
}
