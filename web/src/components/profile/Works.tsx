"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useId, useMemo } from "react";
import { BrowseCard } from "@/components/browse/BrowseCard";
import { BrowseSearch } from "@/components/browse/BrowseSearch";
import { useBrowseNavigation } from "@/components/browse/use-browse-navigation";
import { Button } from "@/components/ui/button";
import { Scroller } from "@/components/ui/scroller";
import { SubtleTabs } from "@/components/ui/subtle-tabs";
import { WorkOwnerMenu } from "@/components/work/WorkOwnerMenu";
import { Section } from "@/components/work-page/Section";
import { type BrowseCursor, fetchWorks, workKeys } from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { buildBrowseHref } from "@/lib/browse-url";
import { cn } from "@/lib/cn";
import { useAnswerAge } from "@/lib/use-answer-age";
import { TYPE_PLURALS, WORK_TYPES } from "@/lib/work-types";
import { useProfile } from "./profile-context";

const PAGE = 24;
const FEW = 8;
const SEARCHED = 12;

const PROFILE_CARDS =
  "m-0 grid list-none grid-cols-2 gap-x-4 gap-y-9 p-0 @2xl:grid-cols-3 @4xl:gap-x-5 @5xl:grid-cols-4 @6xl:grid-cols-5";

export function Works() {
  const { account } = useAuth();
  const { answer, pending: answering } = useAnswerAge();
  const { filters, first, narrowed, profile, showcase, updated } = useProfile();
  const basePath = `/@${profile.handle}`;
  const { navigate, pending } = useBrowseNavigation(basePath);
  const search = useId();
  const query = useInfiniteQuery({
    queryKey: workKeys.list(filters, undefined, profile.handle),
    queryFn: ({ pageParam }) =>
      fetchWorks({
        ...filters,
        creator: profile.handle,
        limit: PAGE,
        before: pageParam?.before,
        beforeId: pageParam?.beforeId,
      }),
    initialPageParam: null as BrowseCursor | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    initialData: first ? { pages: [first], pageParams: [null] } : undefined,
  });
  const pages = query.data?.pages;
  const overview = pages?.[0];
  const works = useMemo(
    () =>
      (pages?.flatMap((page) => page.items) ?? []).filter(
        (one) =>
          one.ownerState !== "draft" &&
          (narrowed || !showcase.some((shown) => shown.id === one.id)),
      ),
    [narrowed, pages, showcase],
  );
  const kinds = WORK_TYPES.filter((type) =>
    overview?.types.some((one) => one.value === type && one.count > 0),
  );
  const tabs = [
    { value: "all", label: "All", type: undefined },
    ...kinds.map((type) => ({ value: type, label: TYPE_PLURALS[type], type })),
  ];
  const settling = pending || (query.isFetching && !query.isFetchingNextPage);
  return (
    <Section
      action={
        profile.works > SEARCHED || filters.q ? (
          <div className="w-full @2xl:w-72">
            <BrowseSearch
              id={search}
              label="Search these works"
              onSearch={(q) => navigate({ ...filters, q })}
              placeholder="Search"
              value={filters.q ?? ""}
            />
          </div>
        ) : null
      }
      id="works"
      title={showcase.length && !narrowed ? "More works" : "Works"}
    >
      {kinds.length > 1 && (profile.works > FEW || narrowed) ? (
        <nav aria-label="Kind" className="-mt-2 mb-7 -ml-1 min-w-0">
          <Scroller buttonClassName="bottom-0.5">
            <SubtleTabs
              chosen={filters.type ?? "all"}
              onChoose={(key) =>
                navigate({
                  ...filters,
                  type: tabs.find((one) => one.value === key)?.type,
                })
              }
              tabs={tabs.map(({ label, type, value }) => ({
                value,
                label,
                href: buildBrowseHref({ ...filters, type }, basePath),
              }))}
            />
          </Scroller>
        </nav>
      ) : null}
      {works.length ? (
        <ul
          aria-busy={settling || undefined}
          className={cn(
            PROFILE_CARDS,
            "transition-opacity duration-160",
            settling && "opacity-60",
          )}
        >
          {works.map((work) => (
            <BrowseCard
              action={
                profile.isOwner ? <WorkOwnerMenu work={work} /> : undefined
              }
              byline={false}
              key={work.id}
              mixed={!filters.type}
              preference={overview?.nsfwPreference ?? "blurred"}
              updated={updated[work.id]}
              work={work}
            />
          ))}
        </ul>
      ) : query.isError ? (
        <Nothing words="These works could not load.">
          <Button onClick={() => void query.refetch()}>Try again</Button>
        </Nothing>
      ) : narrowed ? (
        <Nothing words="Nothing matches.">
          <Button onClick={() => navigate({})}>Show all works</Button>
        </Nothing>
      ) : overview?.suppressed ? (
        account ? (
          <Nothing words="Your adult content setting hides these works.">
            <Button asChild>
              <Link href="/settings#browse">Change the setting</Link>
            </Button>
          </Nothing>
        ) : (
          <Nothing words="These works are for people 18 and older.">
            <Button loading={answering} onClick={() => answer("yes")}>
              I&rsquo;m 18 or older
            </Button>
          </Nothing>
        )
      ) : null}
      {query.hasNextPage ? (
        <div className="mt-12 flex justify-center">
          <Button
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Show more
          </Button>
        </div>
      ) : null}
    </Section>
  );
}

function Nothing({ children, words }: { children: ReactNode; words: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4 py-6">
      <p className="text-article text-ink/85">{words}</p>
      {children}
    </div>
  );
}
