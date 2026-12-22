import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Shell } from "@/components/layout/Shell";
import {
  type BrowsePage,
  type BrowseWork,
  fetchProfile,
  fetchWork,
  fetchWorks,
} from "@/lib/api/query";
import { buildBrowseHref } from "@/lib/browse-url";
import { cn, focusRing } from "@/lib/cn";
import { coverTones } from "@/lib/cover-tones";
import { DEFAULT_DRESS } from "@/lib/dress";
import { TYPE_PLURALS, WORK_TYPES } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { stageView } from "@/lib/work-view";
import { BrowseCard, NameCover } from "./BrowseCard";
import { CARDS } from "./cards";
import { Lead } from "./Lead";

const ORDER = [...WORK_TYPES].sort(
  (a, b) => Number(a === "pack") - Number(b === "pack"),
);

const WORDY = new Set(["preset", "extension", "pack"]);

export async function BrowseFront({ cookie }: { cookie: string }) {
  const [popular, ...lists] = await Promise.all([
    fetchWorks(
      { type: "character", sort: "downloads", limit: 24 },
      cookie,
    ).catch(() => null),
    ...ORDER.map((type) =>
      fetchWorks({ type, limit: 24 }, cookie)
        .then((page) => ({ type, page }))
        .catch(() => null),
    ),
  ]);
  const rows = lists
    .filter((one) => one !== null)
    .filter((one) => one.page.total > 0);
  const picks = await Promise.all(
    (popular?.items ?? [])
      .filter((one) => one.cover && !one.isNsfw && one.blurb.length > 40)
      .slice(0, 4)
      .map(async (one) => {
        const work = await fetchWork(one.id, cookie);
        if (!work) return null;
        const cover = work.media.find((image) => image.isCover);
        return {
          dress: DEFAULT_DRESS,
          view: stageView(work, await coverTones(cover?.thumbUrl)),
        };
      }),
  );
  const everything = rows.flatMap((row) => row.page.items);

  return (
    <>
      <h1 className="sr-only">Browse</h1>
      <Lead picks={picks.filter((one) => one !== null)} />
      {rows.map(({ page, type }) => (
        <Row
          href={buildBrowseHref({ type })}
          key={type}
          title={TYPE_PLURALS[type]}
          total={page.total}
        >
          {WORDY.has(type) ? (
            <ul className="m-0 grid list-none gap-x-8 gap-y-3 p-0 md:grid-cols-2 xl:grid-cols-3">
              {sorted(page)
                .slice(0, 6)
                .map((work) => (
                  <WordRow key={work.id} work={work} />
                ))}
            </ul>
          ) : (
            <ul className={cn(CARDS, "[&>li:nth-child(n+5)]:max-xl:hidden")}>
              {sorted(page)
                .slice(0, 5)
                .map((work) => (
                  <BrowseCard
                    key={work.id}
                    preference={page.nsfwPreference}
                    work={work}
                  />
                ))}
            </ul>
          )}
        </Row>
      ))}
      <Makers cookie={cookie} works={everything} />
    </>
  );
}

function sorted(page: BrowsePage): BrowseWork[] {
  const seen = new Map<string, number>();
  const score = (work: BrowseWork) => {
    const again = seen.get(work.creator) ?? 0;
    seen.set(work.creator, again + 1);
    return again * 2 + (work.cover ? 0 : 3) + (work.blurb.length > 8 ? 0 : 2);
  };
  return page.items
    .map((work, at) => ({ at, score: score(work), work }))
    .sort((a, b) => a.score - b.score || a.at - b.at)
    .map((one) => one.work);
}

function Row({
  children,
  href,
  title,
  total,
}: {
  children: ReactNode;
  href?: string;
  title: string;
  total?: number;
}) {
  return (
    <Shell as="section" className="pt-14 lg:pt-16">
      <div className="mb-5 flex items-baseline justify-between gap-4">
        <h2 className="text-section font-semibold text-ink">{title}</h2>
        {href ? (
          <Link
            className={cn(
              "group/all flex items-center gap-1.5 rounded-chip text-ui font-medium text-mute hover:text-ink",
              focusRing,
            )}
            href={href}
          >
            See all {total}{" "}
            <ArrowRight
              aria-hidden="true"
              className="size-4 transition-transform duration-150 group-hover/all:translate-x-0.5"
            />
          </Link>
        ) : null}
      </div>
      {children}
    </Shell>
  );
}

function WordRow({ work }: { work: BrowseWork }) {
  return (
    <li>
      <Link
        className={cn(
          "group/word -mx-2 flex gap-4 rounded-art p-2 transition-colors duration-150 hover:bg-fill",
          focusRing,
        )}
        href={workHref(work.id, work.name)}
      >
        <span className="relative size-24 shrink-0 overflow-hidden rounded-control bg-inset">
          {work.cover ? (
            // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
            <img
              alt=""
              className="size-full object-cover object-top"
              loading="lazy"
              src={work.cover.url}
            />
          ) : (
            <NameCover id={work.id} name={work.name} type="" />
          )}
        </span>
        <span className="min-w-0 self-center">
          <span className="line-clamp-1 text-article font-semibold text-ink group-hover/word:text-accent">
            {work.name}
          </span>
          <span className="mt-0.5 line-clamp-2 text-ui leading-snug text-ink/75">
            {work.blurb.replace(/[*#]/g, "")}
          </span>
          <span className="mt-1 block text-meta text-mute">{work.creator}</span>
        </span>
      </Link>
    </li>
  );
}

async function Makers({
  cookie,
  works,
}: {
  cookie: string;
  works: BrowseWork[];
}) {
  const byCreator = new Map<string, BrowseWork[]>();
  for (const work of works)
    if (work.cover && !work.isNsfw)
      byCreator.set(work.creator, [
        ...(byCreator.get(work.creator) ?? []),
        work,
      ]);
  const chosen = [...byCreator]
    .filter(([, made]) => made.length > 2)
    .slice(0, 4);
  const profiles = await Promise.all(
    chosen.map(([handle]) => fetchProfile(handle, cookie).catch(() => null)),
  );
  if (!chosen.length) return null;
  return (
    <Row title="Creators">
      <ul className="m-0 grid list-none gap-5 p-0 sm:grid-cols-2 xl:grid-cols-4">
        {chosen.map(([handle, made], at) => (
          <li key={handle}>
            <Link
              className={cn(
                "group/maker block rounded-art bg-plane p-4 transition-colors duration-150 hover:bg-fill",
                focusRing,
              )}
              href={`/@${handle}`}
            >
              <span className="flex h-40 gap-1.5 overflow-hidden rounded-control">
                {made.slice(0, 3).map((work) => (
                  // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                  <img
                    alt=""
                    className="h-full min-w-0 flex-1 object-cover object-top transition-[flex-grow] duration-300 ease-(--ease-wipe) first:grow-[1.6] group-hover/maker:first:grow"
                    key={work.id}
                    loading="lazy"
                    src={work.cover?.url}
                  />
                ))}
              </span>
              <span className="mt-3.5 flex items-baseline justify-between gap-3">
                <span className="truncate text-article font-semibold text-ink group-hover/maker:text-accent">
                  {profiles[at]?.displayName || handle}
                </span>
                <span className="shrink-0 text-meta text-mute">
                  {profiles[at]?.works ?? made.length} works
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Row>
  );
}
