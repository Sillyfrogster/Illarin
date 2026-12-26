"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { ArrowUpRight, Eraser, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { BrowseType } from "@/lib/api/query";
import {
  readRecord,
  readSharedFiles,
  readTakedowns,
  sendRestoredWork,
  type Takedown,
  type TakedownShow,
} from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { useLate } from "@/lib/use-late";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { Erase, whereShared } from "./Erase";
import { useHeld } from "./held";
import {
  ago,
  Block,
  Board,
  Facts,
  Filters,
  Find,
  Inspector,
  onDate,
  Past,
  ShowMore,
  Table,
  Tag,
  Thumb,
  type Tone,
  Waiting,
} from "./parts";
import { Deed, Deeds } from "./Reason";
import { useOpen } from "./use-open";

const STEPS: Record<Takedown["step"], { label: string; tone: Tone }> = {
  asked: { label: "Asked to look again", tone: "blue" },
  final: { label: "Final", tone: "grey" },
  open: { label: "Can ask once", tone: "amber" },
};
const kindOf = ({ work }: Takedown) =>
  `${TYPE_LABELS[work.type as BrowseType]} by ${work.creator || "someone who left"}`;

export function TakenDown() {
  const { isHeld } = useHeld();
  const { close, open, setOpen } = useOpen();
  const [show, setShow] = useState<TakedownShow>("all");
  const [typed, setTyped] = useState("");
  const find = useLate(typed);
  const query = useInfiniteQuery({
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      readTakedowns({ find, show }, pageParam, signal),
    queryKey: ["staff", "takedowns", show, find],
    getNextPageParam: (last, pages) =>
      last.more ? pages.flatMap((one) => one.works).length : undefined,
  });
  const first = query.data?.pages[0];
  const rows = (query.data?.pages ?? [])
    .flatMap((page) => page.works)
    .filter((one) => !isHeld(one.work.id));
  const shown = rows.find((one) => one.work.id === open);
  return (
    <Board
      inspector={
        shown ? <Work key={shown.work.id} one={shown} onClose={close} /> : null
      }
      toolbar={
        <>
          <Filters
            label="Which works"
            onChoose={setShow}
            options={[
              { count: first?.all, label: "All", value: "all" },
              { count: first?.asked, label: "Look again", value: "asked" },
              { count: first?.final, label: "Final", value: "final" },
            ]}
            value={show}
          />
          <Find label="Work or person" onChange={setTyped} value={typed} />
        </>
      }
    >
      {query.data ? (
        <Table
          columns={[
            {
              cell: (one) => (
                <span className="flex min-w-0 items-center gap-3">
                  <Thumb
                    cover={one.work.cover}
                    type={one.work.type as BrowseType}
                  />
                  <span className="min-w-0">
                    <span className="block max-w-56 truncate leading-snug font-medium">
                      {one.work.name}
                    </span>
                    <span className="block max-w-56 truncate text-meta leading-snug text-mute">
                      {kindOf(one)}
                    </span>
                  </span>
                </span>
              ),
              key: "work",
              label: "Work",
            },
            {
              cell: (one) => (
                <span className="line-clamp-1 text-mute">{one.reason}</span>
              ),
              className: "wide",
              key: "why",
              label: "Reason",
            },
            {
              cell: (one) => (
                <Tag tone={STEPS[one.step].tone}>{STEPS[one.step].label}</Tag>
              ),
              className: "mid",
              key: "state",
              label: "Status",
            },
            {
              cell: (one) => <span className="text-mute">{one.by}</span>,
              className: "mid",
              key: "by",
              label: "By",
            },
            {
              cell: (one) => <span className="text-mute">{ago(one.at)}</span>,
              className: "num",
              key: "at",
              label: "Taken down",
            },
          ]}
          empty={
            find
              ? "Nothing matches that."
              : show === "asked"
                ? "Nobody is waiting for another look."
                : "No work is taken down."
          }
          here={open}
          idOf={(one) => one.work.id}
          label="Works taken down"
          nameOf={(one) => one.work.name}
          onOpen={setOpen}
          rows={rows}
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

function Work({ one, onClose }: { one: Takedown; onClose: () => void }) {
  const { hold } = useHeld();
  const { work } = one;
  const isAdmin = useAuth().account?.role === "admin";
  const [erasing, setErasing] = useState(false);
  const shared = useQuery({
    queryFn: ({ signal }) => readSharedFiles(work.id, signal),
    queryKey: ["staff", "shared", work.id],
  });
  const past = useQuery({
    queryFn: ({ signal }) => readRecord({ work: work.id }, undefined, signal),
    queryKey: ["staff", "record", "work", work.id],
  });
  return (
    <Inspector
      foot={
        erasing && shared.data ? (
          <Erase
            onCancel={() => setErasing(false)}
            onErased={onClose}
            shared={shared.data}
            work={work}
          />
        ) : (
          <Deeds>
            {one.caseId ? (
              <Button
                render={<Link href={`/staff/reports?open=${one.caseId}`} />}
                className="justify-start"
                variant="primary"
              >
                <RotateCcw aria-hidden="true" />
                Look again
              </Button>
            ) : (
              <Deed
                icon={RotateCcw}
                onClick={() => {
                  hold({
                    about: work.id,
                    said: `${work.name} is back.`,
                    send: () => sendRestoredWork(work.id),
                  });
                  onClose();
                }}
              >
                Restore
              </Deed>
            )}
            {isAdmin && shared.data ? (
              <Deed icon={Eraser} onClick={() => setErasing(true)}>
                Erase for good
              </Deed>
            ) : null}
          </Deeds>
        )
      }
      label={work.name}
      onClose={onClose}
      picture={
        <Thumb
          className="h-16 w-12"
          cover={work.cover}
          type={work.type as BrowseType}
        />
      }
      sub={kindOf(one)}
      title={
        work.deleted ? (
          work.name
        ) : (
          <Link
            className="group inline-flex items-center gap-1.5 text-ink hover:text-accent"
            href={workHref(work.id, work.name)}
            target="_blank"
          >
            {work.name}
            <ArrowUpRight
              aria-hidden="true"
              className="size-4 text-mute group-hover:text-accent"
            />
            <span className="sr-only">, opens in a new tab</span>
          </Link>
        )
      }
    >
      <Tag tone={STEPS[one.step].tone}>{STEPS[one.step].label}</Tag>
      <Block title={`What ${work.creator || "the creator"} reads`}>
        <p className="text-ui leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-ink">
          {one.reason}
        </p>
      </Block>
      <Block title="Details">
        <Facts
          rows={[
            ["Taken down", onDate(one.at)],
            ["By", one.by || "Someone no longer here"],
            [
              "Also used in",
              shared.data?.length
                ? shared.data.map(whereShared).join(". ")
                : shared.data
                  ? "Nowhere else"
                  : (shared.error?.message ?? "Checking…"),
            ],
          ]}
        />
      </Block>
      <Block title="What staff did">
        {past.data ? (
          <Past entries={past.data.entries} />
        ) : (
          <Waiting error={past.error} retry={past.refetch} />
        )}
      </Block>
    </Inspector>
  );
}
