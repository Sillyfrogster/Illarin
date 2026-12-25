"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { readRecord } from "@/lib/api/staff";
import { useLate } from "@/lib/use-late";
import {
  atTime,
  Board,
  Did,
  Face,
  Filters,
  Find,
  onDate,
  ShowMore,
  Table,
  Waiting,
} from "./parts";

export function StaffRecord() {
  const [by, setBy] = useState("");
  const [typed, setTyped] = useState("");
  const find = useLate(typed);
  const query = useInfiniteQuery({
    initialPageParam: undefined as string | undefined,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      readRecord({ by, find }, pageParam, signal),
    queryKey: ["staff", "record", by, find],
    getNextPageParam: (last) =>
      last.more ? last.entries.at(-1)?.id : undefined,
  });
  const actors = query.data?.pages[0].actors ?? [];
  return (
    <Board
      toolbar={
        <>
          <Filters
            label="Whose actions"
            onChoose={setBy}
            options={[
              { label: "All staff", value: "" },
              ...actors.map((one) => ({
                count: one.count,
                label: one.handle,
                value: one.handle,
              })),
            ]}
            value={by}
          />
          <Find label="Search the record" onChange={setTyped} value={typed} />
        </>
      }
    >
      {query.data ? (
        <Table
          columns={[
            {
              cell: (one) => (
                <span className="whitespace-nowrap text-mute">
                  {onDate(one.at)}, {atTime(one.at)}
                </span>
              ),
              className: "mid w-44",
              key: "at",
              label: "When",
            },
            {
              cell: (one) => (
                <span className="flex items-center gap-2.5 py-2 leading-snug text-ink/75">
                  <Face className="size-6 text-label" handle={one.by} />
                  <span>
                    <Did one={one} />
                    <span className="narrow text-meta text-mute">
                      {onDate(one.at)}, {atTime(one.at)}
                    </span>
                  </span>
                </span>
              ),
              key: "did",
              label: "What happened",
            },
            {
              cell: (one) => (
                <span className="block max-w-xl py-2 leading-snug text-mute">
                  {one.reason}
                </span>
              ),
              className: "wide",
              key: "why",
              label: "Why",
            },
          ]}
          empty={
            by || find ? "Nothing matches that." : "Nothing on record yet."
          }
          idOf={(one) => one.id}
          label="What staff did"
          nameOf={(one) => one.workName || one.handle}
          rows={query.data.pages.flatMap((page) => page.entries)}
        />
      ) : (
        <Waiting error={query.error} retry={query.refetch} />
      )}
      {query.hasNextPage ? (
        <ShowMore
          busy={query.isFetchingNextPage}
          onMore={() => query.fetchNextPage()}
        />
      ) : null}
    </Board>
  );
}
