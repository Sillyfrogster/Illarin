"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { CopyButton } from "@/components/ui/copy-button";
import {
  type ErrorShow,
  type Failure,
  readErrors,
  sendFixed,
} from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { useLate } from "@/lib/use-late";
import { DayBars } from "./charts";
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
  since,
  Table,
  Tag,
  Waiting,
} from "./parts";
import { Deed, Deeds } from "./Reason";
import { useOpen } from "./use-open";

const total = (one: Failure) => one.days.reduce((all, day) => all + day, 0);

export const useOpenErrors = () => {
  const isAdmin = useAuth().account?.role === "admin";
  return useQuery({
    enabled: isAdmin,
    queryFn: ({ signal }) => readErrors({ find: "", show: "open" }, signal),
    queryKey: ["staff", "errors", "open", ""],
    refetchInterval: 60_000,
  });
};

export function Errors() {
  const { hold, isHeld } = useHeld();
  const { close, open, setOpen } = useOpen();
  const [show, setShow] = useState<ErrorShow>("open");
  const [typed, setTyped] = useState("");
  const find = useLate(typed);
  const query = useQuery({
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => readErrors({ find, show }, signal),
    queryKey: ["staff", "errors", show, find],
  });
  const rows = (query.data?.failures ?? []).filter((one) => !isHeld(one.id));
  const shown = rows.find((one) => one.id === open);
  return (
    <Board
      inspector={
        shown ? (
          <Inspector
            foot={
              shown.fixed ? undefined : (
                <Deeds>
                  <Deed
                    icon={Check}
                    onClick={() => {
                      hold({
                        about: shown.id,
                        said: "Marked as fixed. It comes back if it happens again.",
                        send: () => sendFixed(shown.id),
                      });
                      close();
                    }}
                  >
                    Mark as fixed
                  </Deed>
                </Deeds>
              )
            }
            label={shown.what}
            onClose={close}
            picture={null}
            sub={shown.page || shown.place}
            title={shown.what}
          >
            <Block title="Why">
              <div className="flex items-start gap-2 rounded-control bg-fill p-3">
                <code className="min-w-0 flex-1 font-mono text-meta leading-relaxed [overflow-wrap:anywhere] text-ink">
                  {shown.why}
                </code>
                <CopyButton label="Copy the reason" text={shown.why} />
              </div>
            </Block>
            <Block title="Details">
              <Facts
                rows={[
                  ["In 30 days", total(shown).toLocaleString("en-US")],
                  ["In 24 hours", shown.days.at(-1) ?? 0],
                  ["Page", shown.page || "Not known"],
                  ["Request", shown.place],
                  ["First", onDate(shown.first)],
                  ["Last", since(shown.last)],
                  [
                    "Codes",
                    <span className="font-mono" key="codes">
                      {shown.codes.join(", ")}
                    </span>,
                  ],
                ]}
              />
            </Block>
          </Inspector>
        ) : null
      }
      toolbar={
        <>
          <Filters
            label="Which errors"
            onChoose={setShow}
            options={[
              {
                count: query.data?.open,
                label: "Open",
                value: "open",
              },
              {
                count: query.data?.fixed,
                label: "Fixed",
                value: "fixed",
              },
            ]}
            value={show}
          />
          <Find
            label="Error or visitor’s code"
            onChange={setTyped}
            value={typed}
          />
        </>
      }
    >
      {query.data ? (
        <Table
          columns={[
            {
              cell: (one) => (
                <span className="block min-w-0">
                  <span className="block truncate leading-snug font-medium">
                    {one.what}
                  </span>
                  <span className="block text-meta leading-snug text-mute">
                    {one.page || one.place}
                  </span>
                </span>
              ),
              key: "what",
              label: "Error",
            },
            {
              cell: (one) => <DayBars days={one.days} />,
              className: "mid",
              key: "days",
              label: "Last 30 days",
            },
            {
              cell: (one) => total(one).toLocaleString("en-US"),
              className: "num mid",
              key: "times",
              label: "Times",
              sort: total,
            },
            {
              cell: (one) =>
                one.days.at(-1) ? (
                  <Tag tone="rose">{one.days.at(-1)}</Tag>
                ) : (
                  <span className="text-mute">0</span>
                ),
              className: "num wide",
              key: "today",
              label: "24 hours",
              sort: (one) => one.days.at(-1) ?? 0,
            },
            {
              cell: (one) => <span className="text-mute">{ago(one.last)}</span>,
              className: "num",
              key: "last",
              label: "Last",
              sort: (one) => one.last,
            },
          ]}
          empty={
            find
              ? "No error in the last 30 days matches that."
              : show === "open"
                ? "Nothing is broken."
                : "Nothing was marked as fixed."
          }
          here={open}
          idOf={(one) => one.id}
          label="Errors"
          nameOf={(one) => one.what}
          onOpen={setOpen}
          rows={rows}
        />
      ) : (
        <Waiting error={query.error} retry={query.refetch} />
      )}
    </Board>
  );
}
