"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { Shell } from "@/components/layout/Shell";
import { ANY_APP } from "@/components/preferences/PreferenceChoices";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { WorkOwnerMenu } from "@/components/work/WorkOwnerMenu";
import {
  type BrowseCursor,
  type BrowseFilters,
  type BrowsePage,
  fetchWorks,
  type NsfwPreference,
  saveAppPreference,
  saveNsfwPreference,
  workKeys,
} from "@/lib/api/query";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import {
  readSessionPreference,
  writeSessionPreference,
} from "@/lib/nsfw-preference";
import { tagSearchHref } from "@/lib/tag-search";
import { BrowseCard } from "./BrowseCard";
import { BrowseSearch } from "./BrowseSearch";
import { BrowseLoading, Message } from "./BrowseStates";
import { CARDS } from "./cards";
import { FilterLine } from "./FilterLine";
import { TypeIndex } from "./TypeIndex";
import { useBrowseNavigation } from "./use-browse-navigation";

const PAGE = 24;

export function BrowseSurface({
  basePath = "/browse",
  creator,
  filters,
  heading,
  initialPage,
  search,
  showHeading = false,
}: {
  basePath?: string;
  creator?: string;
  filters: BrowseFilters;
  heading: string;
  initialPage: BrowsePage | null;
  search?: {
    hint?: string;
    label: string;
    placeholder: string;
    tags?: boolean;
  };
  showHeading?: boolean;
}) {
  const queryClient = useQueryClient();
  const { account } = useAuth();
  const { navigate, pending } = useBrowseNavigation(basePath);
  const panel = useId();

  const [preferenceOverride, setPreferenceOverride] =
    useState<NsfwPreference>();
  const [trouble, setTrouble] = useState("");
  const [saving, setSaving] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [adultOpen, setAdultOpen] = useState(false);
  const [dismissedSuppression, setDismissedSuppression] = useState<string>();

  useEffect(() => {
    if (account !== null) {
      setPreferenceOverride(undefined);
      return;
    }
    setPreferenceOverride(readSessionPreference());
  }, [account]);

  const query = useInfiniteQuery({
    queryKey: workKeys.list(filters, preferenceOverride, creator),
    queryFn: ({ pageParam }) =>
      fetchWorks({
        ...filters,
        creator,
        limit: PAGE,
        nsfw: preferenceOverride,
        ...pageParam,
      }),
    initialPageParam: null as BrowseCursor | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    initialData:
      initialPage && preferenceOverride === undefined
        ? { pages: [initialPage], pageParams: [null] }
        : undefined,
  });

  const pages = query.data?.pages;
  const overview = pages?.[0];
  const works = useMemo(
    () => pages?.flatMap((page) => page.items) ?? [],
    [pages],
  );
  const preference =
    preferenceOverride ?? overview?.nsfwPreference ?? "blurred";
  const narrowedTo = overview?.apps.find((app) => app.value === overview.app);
  const asking = !creator && overview?.app === null && !answered;
  const suppressionKey =
    overview?.nsfwPreference === "hidden" && overview.suppressed > 0
      ? `${JSON.stringify(filters)}:${overview.suppressed}`
      : undefined;

  async function save(write: () => Promise<void>, failed: string) {
    if (account === undefined || saving) return false;
    setTrouble("");
    setSaving(true);
    try {
      await write();
      return true;
    } catch {
      setTrouble(failed);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function setApp(app: string) {
    setAnswered(true);
    const saved = await save(async () => {
      await saveAppPreference(app, Boolean(account));
      await queryClient.invalidateQueries({ queryKey: workKeys.all });
    }, "Your app could not be saved. Try again.");
    if (!saved) setAnswered(false);
  }

  async function setPreference(next: NsfwPreference) {
    await save(async () => {
      if (account) {
        await saveNsfwPreference(next);
        await queryClient.invalidateQueries({ queryKey: workKeys.all });
      } else {
        writeSessionPreference(next);
        setPreferenceOverride(next);
      }
    }, "That preference could not be saved. Try again.");
  }

  return (
    <Shell
      aria-labelledby={`${panel}-heading`}
      as="section"
      className={cn("pb-chapter", creator ? "pt-4" : "pt-6 lg:pt-8")}
    >
      {showHeading ? (
        <h1
          className="mb-5 text-display font-semibold tracking-[-0.02em] text-ink"
          id={`${panel}-heading`}
        >
          {heading}
        </h1>
      ) : (
        <h2 className="sr-only" id={`${panel}-heading`}>
          {heading}
        </h2>
      )}
      <div className="flex flex-col-reverse gap-3 md:flex-row md:items-center md:justify-between md:gap-10">
        <div
          className={cn(
            "min-w-0 flex-1",
            !creator && filters.type && !filters.q && "lg:hidden",
          )}
        >
          <TypeIndex
            basePath={basePath}
            filters={filters}
            navigate={navigate}
            overview={overview}
          />
        </div>
        {search ? (
          <div className="w-full md:w-64 xl:w-80">
            <BrowseSearch
              hint={search.hint}
              id={`${panel}-search`}
              label={search.label}
              onSearch={(q) => navigate({ ...filters, q })}
              placeholder={search.placeholder}
              tags={search.tags}
              value={filters.q ?? ""}
            />
          </div>
        ) : null}
      </div>
      <div className="sticky top-(--site-header-offset) z-20 -mx-(--gutter) mt-3 bg-field px-(--gutter) py-2 transition-[top] duration-240 ease-(--ease-wipe)">
        <FilterLine
          adultOpen={adultOpen}
          asking={asking}
          filters={filters}
          locked={account === undefined || saving}
          navigate={navigate}
          overview={overview}
          preference={preference}
          setAdultOpen={setAdultOpen}
          setApp={creator ? null : (app) => void setApp(app)}
          setPreference={(next) => void setPreference(next)}
        />
      </div>
      {trouble ? (
        <p className="font-ui text-meta text-stop" role="alert">
          {trouble}
        </p>
      ) : null}

      <div
        aria-busy={pending || query.isFetching || undefined}
        className={cn(
          "mt-5 transition-opacity duration-160 motion-reduce:transition-none",
          creator &&
            (pending || (query.isFetching && !query.isFetchingNextPage)) &&
            "opacity-60",
        )}
      >
        {suppressionKey && suppressionKey !== dismissedSuppression ? (
          <output className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-plate bg-deep px-5 py-4">
            <span className="font-ui text-ui text-ink">
              {overview.suppressed === 1
                ? "1 matching work is hidden by your adult content setting."
                : `${overview.suppressed} matching works are hidden by your adult content setting.`}
            </span>
            <Button onClick={() => setAdultOpen(true)} size="compact">
              Change adult content
            </Button>
            <Tooltip content="Dismiss">
              <Button
                aria-label="Dismiss"
                className="ml-auto"
                onClick={() => setDismissedSuppression(suppressionKey)}
                size="icon"
                variant="ghost"
              >
                <X aria-hidden="true" />
              </Button>
            </Tooltip>
          </output>
        ) : null}

        {query.isPending ? <BrowseLoading /> : null}

        {query.isError && !works.length ? (
          <Message
            action={
              <Button onClick={() => void query.refetch()} variant="primary">
                Try again
              </Button>
            }
            body="Check your connection, then try again."
            title="Browse could not load"
          />
        ) : null}

        {!query.isPending && !query.isError && overview?.total === 0 ? (
          <Nothing
            app={
              narrowedTo &&
              !filters.type &&
              !filters.q &&
              !filters.facet?.length
                ? narrowedTo.label
                : undefined
            }
            clear={() => navigate({})}
            creator={creator}
            everything={() => void setApp(ANY_APP)}
            show={() => void setPreference("shown")}
            state={overview.emptyState}
            suppressed={overview.suppressed}
          />
        ) : null}

        {showHeading && works.length ? (
          <h2 className="sr-only">Works</h2>
        ) : null}
        {!creator && !filters.q ? <Subjects works={works} /> : null}
        {works.length && !creator ? (
          <ul className={CARDS}>
            {works.map((work, index) => (
              <BrowseCard
                eager={index < 5}
                key={work.id}
                mixed={!filters.type}
                preference={preference}
                work={work}
              />
            ))}
          </ul>
        ) : null}
        {works.length && creator ? (
          <ul className={CARDS}>
            {works.map((work, index) => (
              <BrowseCard
                action={
                  basePath === "/work" && account?.handle === creator ? (
                    <WorkOwnerMenu work={work} />
                  ) : undefined
                }
                byline={false}
                eager={index < 5}
                key={work.id}
                mixed={!filters.type}
                preference={preference}
                work={work}
              />
            ))}
          </ul>
        ) : null}

        {query.hasNextPage ? (
          <div className="mt-14 flex flex-col items-center gap-3">
            {query.isFetchNextPageError ? (
              <p className="font-ui text-meta text-stop" role="alert">
                More works could not load. Try again.
              </p>
            ) : null}
            <Button
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
              variant="secondary"
            >
              {query.isFetchingNextPage ? "Loading" : "Show more"}
            </Button>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function Subjects({ works }: { works: BrowsePage["items"] }) {
  const counts = new Map<string, { label: string; total: number }>();
  for (const work of works)
    for (const tag of work.tags) {
      const held = counts.get(tag.value);
      counts.set(tag.value, {
        label: held?.label ?? tag.label,
        total: (held?.total ?? 0) + 1,
      });
    }
  const shared = [...counts]
    .filter(([, tag]) => tag.total > 1)
    .sort(([, a], [, b]) => b.total - a.total)
    .slice(0, 12);
  if (shared.length < 3) return null;
  return (
    <ul className="m-0 mb-7 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0 text-ui">
      {shared.map(([value, tag]) => (
        <li key={value}>
          <Link
            className="text-mute hover:text-accent"
            href={tagSearchHref(value)}
          >
            #{tag.label.toLowerCase()}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Nothing({
  app,
  clear,
  creator,
  everything,
  show,
  state,
  suppressed,
}: {
  app?: string;
  clear: () => void;
  creator?: string;
  everything: () => void;
  show: () => void;
  state: BrowsePage["emptyState"];
  suppressed: number;
}) {
  if (state === "nothing_published") {
    return creator ? (
      <Message title="Nothing published yet" />
    ) : (
      <Message
        body="Upload a character or a lorebook and it shows up here."
        title="Nothing published yet"
      />
    );
  }

  if (state === "suppressed") {
    return (
      <Message
        action={
          <Button onClick={show} variant="primary">
            Show adult content
          </Button>
        }
        body={
          suppressed === 1
            ? "1 matching work is hidden by your adult content setting."
            : `${suppressed} matching works are hidden by your adult content setting.`
        }
        title="Matching works are hidden"
      />
    );
  }

  if (app) {
    return (
      <Message
        action={
          <Button onClick={everything} variant="primary">
            Show every app
          </Button>
        }
        title={`Nothing for ${app} yet`}
      />
    );
  }

  return (
    <Message
      action={
        <Button onClick={clear} variant="primary">
          Clear filters
        </Button>
      }
      body="Try a different search or remove filters."
      title="No matches"
    />
  );
}
