"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import {
  ArrowUpRight,
  ExternalLink,
  Eye,
  type LucideIcon,
  RotateCcw,
  ShieldOff,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type Case,
  type CaseDetails,
  type CaseReport,
  type CaseShow,
  readCase,
  readCases,
  sendAdult,
} from "@/lib/api/staff";
import { count } from "@/lib/report";
import { useLate } from "@/lib/use-late";
import { workHref } from "@/lib/work-url";
import { Decide } from "./Decide";
import { FileParts } from "./FileParts";
import { useHeld } from "./held";
import {
  ago,
  Block,
  Board,
  Face,
  Facts,
  Filters,
  Find,
  Inspector,
  isSetup,
  kindOf,
  onDate,
  Past,
  ShowMore,
  subjectHref,
  Table,
  Tag,
  Thumb,
  type Tone,
  Waiting,
} from "./parts";
import { Deed, Deeds } from "./Reason";
import { Request } from "./Request";
import {
  ABOUT,
  CLOSED,
  HOW_MANY,
  LOOKS,
  nameOf,
  OUTCOMES,
  PASSED,
  RESULT,
  WAITED,
  WHY,
} from "./reports-table";
import { asRow, inTurn, type Row, useRequests } from "./requests";
import { useOpen } from "./use-open";

export function Reports() {
  const { closing, isHeld } = useHeld();
  const { close, open, setOpen } = useOpen();
  const [show, setShow] = useState<CaseShow | "takedowns">("open");
  const requests = useRequests();
  const [typed, setTyped] = useState("");
  const find = useLate(typed);
  const query = useInfiniteQuery({
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      readCases(
        { find, show: show === "takedowns" ? "open" : show },
        pageParam,
        signal,
      ),
    queryKey: ["staff", "cases", show, find],
    getNextPageParam: (last, pages) =>
      last.more ? pages.flatMap((one) => one.cases).length : undefined,
  });
  const counts = query.data?.pages[0].counts;
  const asked = {
    again: [],
    done: requests.done,
    open: requests.open,
    profiles: [],
    takedowns: [...requests.open, ...requests.asked],
    urgent: requests.open.filter((one) => one.about === "picture"),
  }[show].filter(({ id, places, sender }) => {
    const words = [
      id,
      sender.name,
      sender.email,
      ...places.map(
        ({ link, work }) => `${work?.name} ${work?.creator} ${link}`,
      ),
    ];
    return (
      !isHeld(id) &&
      words.join(" ").toLowerCase().includes(find.trim().toLowerCase())
    );
  });
  const cases: Row[] =
    show === "takedowns"
      ? []
      : (query.data?.pages ?? [])
          .flatMap((page) => page.cases)
          .filter((one) => one.outcome || !isHeld(one.id));
  const both = [...asked.map(asRow), ...cases];
  const rows = show === "open" ? inTurn(both) : both;
  if (show === "done")
    rows.sort((one, other) =>
      (other.closedAt ?? "").localeCompare(one.closedAt ?? ""),
    );
  const request = requests.all.find((one) => one.id === open);

  function next() {
    const at = rows.findIndex((one) => one.id === open);
    setOpen((rows[at + 1] ?? rows[at - 1])?.id);
  }

  return (
    <Board
      inspector={
        request ? (
          <Request key={open} onClose={close} onDone={next} one={request} />
        ) : open && !open.startsWith("T-") ? (
          <Report id={open} key={open} onClose={close} onDone={next} />
        ) : null
      }
      toolbar={
        <>
          <Filters
            label="Which reports"
            onChoose={(to) => {
              setShow(to);
              close();
            }}
            options={[
              {
                count:
                  counts &&
                  Math.max(0, counts.open + requests.open.length - closing),
                label: "Open",
                value: "open",
              },
              {
                count: requests.open.length + requests.asked.length,
                label: "Takedowns",
                value: "takedowns",
              },
              {
                count:
                  counts &&
                  counts.urgent +
                    requests.open.filter((one) => one.about === "picture")
                      .length,
                label: "Urgent",
                value: "urgent",
              },
              { count: counts?.again, label: "Look again", value: "again" },
              { count: counts?.profiles, label: "Profiles", value: "profiles" },
              { label: "Finished", value: "done" },
            ]}
            value={show}
          />
          <Find label="Work or person" onChange={setTyped} value={typed} />
        </>
      }
    >
      {query.data ? (
        <Table
          columns={
            show === "done"
              ? [ABOUT, WHY, RESULT, CLOSED]
              : [ABOUT, WHY, PASSED, HOW_MANY, WAITED]
          }
          empty={
            find
              ? "Nothing matches that."
              : show === "done"
                ? "Nothing is finished yet."
                : "Nothing is waiting."
          }
          here={open}
          idOf={(one) => one.id}
          label="Reports"
          nameOf={nameOf}
          onOpen={setOpen}
          rows={rows}
        />
      ) : (
        <Waiting error={query.error} retry={query.refetch} />
      )}
      {query.hasNextPage && show !== "takedowns" ? (
        <ShowMore
          busy={query.isFetchingNextPage}
          onMore={() => query.fetchNextPage()}
        />
      ) : null}
    </Board>
  );
}

function Report({
  id,
  onClose,
  onDone,
}: {
  id: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [side, setSide] = useState<"report" | "file" | "before">("report");
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readCase(id, signal),
    queryKey: ["staff", "case", id],
    retry: false,
  });
  if (!data)
    return (
      <Inspector
        label="Report"
        onClose={onClose}
        picture={null}
        sub={null}
        title="Report"
      >
        <Waiting error={error} retry={refetch} />
      </Inspector>
    );
  const one = data.case;
  const { handle, work } = one;
  return (
    <Inspector
      foot={
        one.outcome ? (
          <Finished data={data} />
        ) : (
          <Decide data={data} onDone={onDone} />
        )
      }
      label={`Report about ${nameOf(one)}`}
      onClose={onClose}
      picture={
        work ? (
          <Thumb className="h-16 w-12" cover={work.cover} type={work.type} />
        ) : (
          <Face
            className="size-12 text-lede"
            handle={handle}
            url={one.avatarUrl ?? null}
          />
        )
      }
      sub={
        work ? (
          <>
            {kindOf(work)} by{" "}
            {handle ? <Person handle={handle} /> : "someone who left"}
          </>
        ) : (
          <Person handle={handle}>@{handle}</Person>
        )
      }
      title={
        work?.deleted ? (
          nameOf(one)
        ) : (
          <Link
            className="group inline-flex items-center gap-1.5 text-ink hover:text-accent"
            href={work ? subjectHref(work) : `/@${handle}`}
            target="_blank"
          >
            {nameOf(one)}
            <ArrowUpRight
              aria-hidden="true"
              className="size-4 text-mute group-hover:text-accent"
            />
            <span className="sr-only">, opens in a new tab</span>
          </Link>
        )
      }
    >
      <div className="mb-4">
        <Filters
          label="What to look at"
          onChoose={setSide}
          options={[
            { label: "Report", value: "report" },
            ...(work && !isSetup(work)
              ? [{ label: "File", value: "file" as const }]
              : []),
            {
              count: data.record.length,
              label: "Before",
              value: "before",
            },
          ]}
          value={side}
        />
      </div>
      {side === "report" ? (
        <>
          <Said data={data} />
          {work ? (
            <Block title={isSetup(work) ? "The setup" : "The work"}>
              <Facts
                rows={[
                  [
                    "Published",
                    data.publishedAt ? onDate(data.publishedAt) : "",
                  ],
                  ...(isSetup(work)
                    ? []
                    : ([
                        ["Downloads", count.format(data.downloads)],
                        [
                          "Adult",
                          data.adultByStaff
                            ? "Marked by staff"
                            : work.adult
                              ? "Marked"
                              : "Not marked",
                        ],
                      ] as [string, string][])),
                  ...(work.deleted
                    ? ([["Now", "Deleted by its creator"]] as [
                        string,
                        string,
                      ][])
                    : []),
                ]}
              />
            </Block>
          ) : data.biography ? (
            <Block title="Biography">
              <p className="text-ui leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-ink/85">
                {data.biography}
              </p>
            </Block>
          ) : null}
        </>
      ) : side === "file" && work ? (
        <FileParts id={work.id} />
      ) : (
        <Past entries={data.record} />
      )}
    </Inspector>
  );
}

function Person({
  children,
  handle,
}: {
  children?: ReactNode;
  handle: string;
}) {
  return (
    <Link
      className="text-ink underline-offset-4 hover:underline"
      href={`/staff/people?open=${handle}`}
    >
      {children ?? handle}
    </Link>
  );
}

function Finished({ data }: { data: CaseDetails }) {
  const { hold, isHeld } = useHeld();
  const one: Case = data.case;
  const { work } = one;
  const removable =
    one.outcome === "marked_adult" &&
    data.adultByStaff &&
    work &&
    !isHeld(work.id);
  return (
    <div className="grid gap-3">
      <p className="text-ui text-mute">
        <span className="font-medium text-ink">
          {one.outcome ? OUTCOMES[one.outcome] : null}
        </span>
        {one.closedBy ? ` by ${one.closedBy}` : null}
        {one.closedAt ? ` on ${onDate(one.closedAt)}` : null}
      </p>
      {removable ? (
        <Deeds>
          <Deed
            icon={Eye}
            onClick={() =>
              hold({
                about: work.id,
                said: `${work.name} isn’t marked as adult anymore.`,
                send: () => sendAdult(work.id, false),
              })
            }
          >
            Remove adult mark
          </Deed>
        </Deeds>
      ) : null}
    </div>
  );
}

function Said({ data }: { data: CaseDetails }) {
  const { asked, passed, said, takenDown } = data;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {passed ? (
        <Note
          {...passed}
          icon={ArrowUpRight}
          label="Passed this to the admins"
          tone="blue"
        />
      ) : null}
      {asked ? (
        <Note
          {...asked}
          icon={RotateCcw}
          label="Asked to look again"
          tone="blue"
        />
      ) : null}
      {takenDown ? (
        <Note
          {...takenDown}
          icon={ShieldOff}
          label="Took it down"
          tone="grey"
        />
      ) : null}
      {said.map((one) => (
        <Note {...one} {...LOOKS[one.reason]} key={`${one.by}-${one.at}`} />
      ))}
    </ul>
  );
}

function Note({
  at,
  by,
  icon,
  label,
  note,
  original,
  originalWork,
  tone,
}: {
  at: string;
  by: string;
  icon: LucideIcon;
  label: string;
  note: string;
  tone: Tone;
} & Partial<Pick<CaseReport, "original" | "originalWork">>) {
  return (
    <li className="rounded-control bg-fill p-3">
      <div className="flex items-center gap-2 text-meta text-mute">
        <Face className="size-5 text-[0.625rem]" handle={by} />
        {by ? <Person handle={by} /> : "Someone who left"}
        <span className="ml-auto">{ago(at)}</span>
      </div>
      <div className="mt-2.5">
        <Tag icon={icon} tone={tone}>
          {label}
        </Tag>
      </div>
      {note ? (
        <p className="mt-2 text-ui leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] text-ink">
          {note}
        </p>
      ) : null}
      {originalWork ? (
        <Button
          render={
            <Link
              href={workHref(originalWork.id, originalWork.name)}
              target="_blank"
            />
          }
          className="mt-3 h-auto w-full justify-start bg-plane p-2"
        >
          <Thumb
            className="h-12 w-9"
            cover={originalWork.cover}
            type={originalWork.type}
          />
          <span className="min-w-0 text-left leading-snug">
            <span className="block truncate">{originalWork.name}</span>
            <span className="block text-meta font-normal text-mute">
              The original, by {originalWork.creator}
            </span>
          </span>
        </Button>
      ) : original ? (
        <a
          className="mt-2 flex items-center gap-1.5 text-ui text-accent hover:underline"
          href={original}
          rel="noopener noreferrer nofollow"
          target="_blank"
        >
          <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{original}</span>
          <span className="sr-only">, the original, opens in a new tab</span>
        </a>
      ) : null}
    </li>
  );
}
