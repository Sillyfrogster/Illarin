"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell } from "@/components/layout/Shell";
import { ANY_APP } from "@/components/preferences/PreferenceChoices";
import { Button } from "@/components/ui/button";
import { type AgeAnswer, readAge, rememberAge } from "@/lib/age";
import {
  type BrowseCursor,
  type BrowseFilters,
  type BrowsePage,
  fetchWorks,
  type NsfwPreference,
  type SuggestedCreator,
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
import { TYPE_PLURALS, WORK_TYPES } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { BrowseLoading, Message } from "./BrowseStates";
import { Creators } from "./Creators";
import { FilterLine } from "./FilterLine";
import { Kinds } from "./Kinds";
import { useBrowseNavigation } from "./use-browse-navigation";
import { WorkList } from "./WorkList";

const PAGE = 24;

const count = (works: number) =>
  works === 0 ? "No works" : works === 1 ? "1 work" : `${works} works`;

export function BrowseSurface({
  creators,
  filters,
  initialPage,
}: {
  creators: SuggestedCreator[];
  filters: BrowseFilters;
  initialPage: BrowsePage | null;
}) {
  const queryClient = useQueryClient();
  const { account } = useAuth();
  const { navigate: open, pending } = useBrowseNavigation("/browse");
  const top = useRef<HTMLDivElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const before = useRef<number>(undefined);

  const [preferenceOverride, setPreferenceOverride] =
    useState<NsfwPreference>();
  const [trouble, setTrouble] = useState("");
  const [saving, setSaving] = useState(false);
  const [adultOpen, setAdultOpen] = useState(false);
  const [age, setAge] = useState<AgeAnswer>();

  useEffect(() => {
    setPreferenceOverride(
      account === null ? readSessionPreference() : undefined,
    );
    setAge(account === null ? readAge() : "yes");
  }, [account]);

  const query = useInfiniteQuery({
    queryKey: workKeys.list(filters, preferenceOverride),
    queryFn: ({ pageParam }) =>
      fetchWorks({
        ...filters,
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
  const settling = pending || (query.isFetching && !query.isFetchingNextPage);
  const outcome =
    pending || query.isPending || query.isPlaceholderData
      ? ""
      : works.length || !query.isError
        ? count(overview?.total ?? 0)
        : "Browse didn’t load";
  const { q, tag, type } = filters;
  const found = q ?? (type ? "" : (tag ?? []).join(", "));
  const kinds = type
    ? [type]
    : WORK_TYPES.filter((one) => works.some((work) => work.type === one));

  useEffect(() => {
    const first = before.current === undefined ? null : works[before.current];
    if (!first) return;
    before.current = undefined;
    results.current
      ?.querySelector<HTMLElement>(
        `a[href="${CSS.escape(workHref(first.id, first.name))}"]`,
      )
      ?.focus({ preventScroll: true });
  }, [works]);

  // a new list starts at its first work, even when the reader changed it from far down the old one
  function navigate(next: BrowseFilters) {
    const from = top.current?.getBoundingClientRect().top ?? 0;
    if (from < 0) top.current?.scrollIntoView();
    before.current = undefined;
    open(next);
  }

  async function save(write: () => Promise<void>, failed: string) {
    if (account === undefined || saving) return;
    setTrouble("");
    setSaving(true);
    try {
      await write();
    } catch {
      setTrouble(failed);
    } finally {
      setSaving(false);
    }
  }

  const setApp = (app: string) =>
    save(async () => {
      await saveAppPreference(app, Boolean(account));
      await queryClient.invalidateQueries({ queryKey: workKeys.all });
    }, "Your app wasn't saved. Try again.");

  const asksAge = (choice: NsfwPreference) =>
    age !== "yes" &&
    (choice === "shown" || (choice === "blurred" && age === "no"));

  const setPreference = (next: NsfwPreference) =>
    save(async () => {
      if (account) {
        await saveNsfwPreference(next);
        await queryClient.invalidateQueries({ queryKey: workKeys.all });
      } else {
        if (asksAge(next)) {
          rememberAge("yes");
          setAge("yes");
        }
        writeSessionPreference(next);
        setPreferenceOverride(next);
      }
    }, "Your adult content setting wasn't saved. Try again.");

  return (
    <Shell
      aria-labelledby="browse-heading"
      as="section"
      className="pt-3 pb-chapter lg:pt-5"
    >
      <h1
        className={
          found ? "mb-3 text-section font-semibold text-ink" : "sr-only"
        }
        id="browse-heading"
      >
        {found ? `“${found}”` : type ? TYPE_PLURALS[type] : "Browse"}
      </h1>
      {q && creators.length ? (
        <Creators className="mb-5" creators={creators} />
      ) : null}

      <div className="scroll-mt-(--header-height)" ref={top} />
      <div
        data-under-header
        className="bar-fade sticky top-(--site-header-offset) z-20 -mx-(--gutter) flex flex-wrap items-center justify-between gap-x-6 gap-y-1 bg-field px-(--gutter) py-2 transition-[top] duration-240 ease-(--ease-wipe) max-lg:flex-col max-lg:flex-nowrap max-lg:items-stretch max-[21rem]:static"
      >
        <Kinds filters={filters} navigate={navigate} overview={overview} />
        <FilterLine
          adultOpen={adultOpen}
          asksAge={asksAge}
          filters={filters}
          locked={account === undefined || saving}
          navigate={navigate}
          overview={overview}
          preference={preference}
          setAdultOpen={setAdultOpen}
          setApp={(app) => void setApp(app)}
          setPreference={(next) => void setPreference(next)}
          settled={!query.isPlaceholderData}
        />
      </div>
      {trouble ? (
        <p className="text-meta text-stop" role="alert">
          {trouble}
        </p>
      ) : null}

      <output className="sr-only">{outcome}</output>

      <div
        aria-busy={settling || undefined}
        className="mt-4 lg:mt-5"
        ref={results}
      >
        {query.isPending ? <BrowseLoading type={type} /> : null}

        {query.isError && !works.length ? (
          <Message
            action={
              <Button onClick={() => void query.refetch()} variant="primary">
                Try again
              </Button>
            }
            body="Check your connection, then try again."
            title="Browse didn’t load"
          />
        ) : null}

        {!query.isPending && !query.isError && overview?.total === 0 ? (
          <Nothing
            clear={() => navigate({ type })}
            everything={() => void setApp(ANY_APP)}
            filters={filters}
            overview={overview}
            show={() => setAdultOpen(true)}
          />
        ) : null}

        {kinds.map((kind) => (
          <section
            className={cn(
              "transition-opacity duration-160 not-first:mt-14",
              settling && "opacity-60",
            )}
            key={kind}
          >
            <h2
              className={
                type ? "sr-only" : "mb-5 text-section font-semibold text-ink"
              }
            >
              {TYPE_PLURALS[kind]}
            </h2>
            <WorkList
              preference={preference}
              type={type}
              works={works.filter((work) => work.type === kind)}
            />
          </section>
        ))}
        {query.hasNextPage ? (
          <div className="mt-14 flex flex-col items-center gap-3">
            {query.isFetchNextPageError ? (
              <p className="text-meta text-stop" role="alert">
                More works didn’t load. Try again.
              </p>
            ) : null}
            <Button
              loading={query.isFetchingNextPage}
              onClick={() => {
                before.current = works.length;
                void query.fetchNextPage();
              }}
            >
              Show more
            </Button>
          </div>
        ) : null}
      </div>
    </Shell>
  );
}

function Nothing({
  clear,
  everything,
  filters,
  overview,
  show,
}: {
  clear: () => void;
  everything: () => void;
  filters: BrowseFilters;
  overview: BrowsePage;
  show: () => void;
}) {
  const { app, apps, emptyState, suppressed } = overview;
  const appName = apps.find((one) => one.id === app)?.label;

  if (emptyState === "nothing_published")
    return (
      <Message
        body="Upload a character or a lorebook and it shows up here."
        title="Nothing published yet"
      />
    );
  if (emptyState === "suppressed")
    return (
      <Message
        action={
          <Button onClick={show} variant="primary">
            Change the setting
          </Button>
        }
        body={
          suppressed === 1
            ? "Your adult content setting hides 1 work."
            : `Your adult content setting hides ${suppressed} works.`
        }
        title="Only adult work matches"
      />
    );
  if (appName)
    return (
      <Message
        action={
          <Button onClick={everything} variant="primary">
            Look in every app
          </Button>
        }
        title={`Nothing for ${appName} matches`}
      />
    );
  return (
    <Message
      action={
        <Button onClick={clear} variant="primary">
          Clear filters
        </Button>
      }
      body={
        filters.tag?.length && filters.tag.length > 1
          ? "No work has all of these tags."
          : undefined
      }
      title={filters.q ? `Nothing matches “${filters.q}”` : "Nothing matches"}
    />
  );
}
