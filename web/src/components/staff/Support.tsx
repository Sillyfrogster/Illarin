"use client";

import { useQuery } from "@tanstack/react-query";
import { CircleStop, HeartHandshake } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { SupportButterfly } from "@/components/support/SupportButterfly";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import {
  readPerson,
  readSupport,
  type SupportedPerson,
  type SupportList,
  sendSupport,
  sendSupportEnded,
} from "@/lib/api/staff";
import { monthsOf } from "@/lib/support";
import { useHeld } from "./held";
import {
  Block,
  Board,
  Face,
  Facts,
  Inspector,
  onDay,
  Past,
  since,
  Table,
  Tag,
  Waiting,
} from "./parts";
import { Deed, Deeds, Reason } from "./Reason";
import { useOpen } from "./use-open";

const LENGTHS = [
  { label: "1", value: "1" },
  { label: "3", value: "3" },
  { label: "6", value: "6" },
  { label: "12", value: "12" },
  { label: "Until ended", value: "0" },
] as const;

const NOTE = "Private note";
const about = (handle: string) => `support ${handle}`;

function monthsAfter(from: string | undefined, months: number): string {
  const start = new Date(from ?? Date.now());
  const [year, month] = [start.getUTCFullYear(), start.getUTCMonth() + months];
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(start.getUTCDate(), last);
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

function Tags({ one }: { one: SupportedPerson }) {
  return (
    <span className="flex flex-wrap gap-1.5 py-1.5">
      {one.paid ? <Tag tone="violet">Paid</Tag> : null}
      {one.given ? (
        <Tag tone="blue">
          {one.until ? `Given until ${onDay(one.until)}` : "Given until ended"}
        </Tag>
      ) : null}
      {one.paid || one.given ? null : <Tag tone="grey">Stopped</Tag>}
      {one.closed ? <Tag tone="rose">Closed</Tag> : null}
      {one.suspended ? <Tag tone="amber">Suspended</Tag> : null}
    </span>
  );
}

export function Support() {
  const { isHeld } = useHeld();
  const { close, open, setOpen } = useOpen();
  const [next, setNext] = useState<SupportedPerson>();
  const [giving, setGiving] = useState(false);
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readSupport(signal),
    queryKey: ["staff", "support"],
    retry: false,
  });
  if (!data) return <Waiting error={error} retry={refetch} />;
  const waiting = next && isHeld(about(next.handle)) ? next : undefined;
  const people = waiting
    ? [waiting, ...data.people.filter((one) => one.handle !== waiting.handle)]
    : data.people;
  const show = (handle: string, give = false) => {
    setGiving(give);
    setOpen(handle);
  };
  return (
    <Board
      inspector={
        open ? (
          <OneSupporter
            giving={giving}
            handle={open}
            held={Boolean(waiting && waiting.handle === open)}
            key={`${open} ${giving}`}
            onChange={setNext}
            onClose={close}
            one={people.find((one) => one.handle === open)}
          />
        ) : null
      }
      toolbar={
        <>
          <Give onGive={(handle) => show(handle, true)} />
          <PatreonPage list={data} />
        </>
      }
    >
      <Table
        columns={[
          {
            cell: (one) => (
              <span className="flex min-w-0 items-center gap-3 py-2">
                <Face
                  className="size-9"
                  handle={one.handle}
                  url={one.avatarUrl ?? null}
                />
                <span className="min-w-0">
                  <span className="block max-w-56 truncate leading-snug font-medium">
                    {one.displayName || one.handle}
                  </span>
                  {one.displayName ? (
                    <span className="block truncate text-meta leading-snug text-mute">
                      @{one.handle}
                    </span>
                  ) : null}
                  <span className="narrow">
                    <Tags one={one} />
                  </span>
                </span>
              </span>
            ),
            key: "handle",
            label: "Person",
            sort: (one) => one.handle,
          },
          {
            cell: (one) => <Tags one={one} />,
            className: "mid",
            key: "support",
            label: "Support",
          },
          {
            cell: (one) => (
              <span className="text-mute">
                {one.named ? "Named" : "Not named"}
              </span>
            ),
            className: "wide",
            key: "named",
            label: "Support page",
          },
          {
            cell: (one) => one.months,
            className: "num",
            key: "months",
            label: "Months",
            sort: (one) => one.months,
          },
        ]}
        empty="Nobody has supported Illarin yet."
        here={open}
        idOf={(one) => one.handle}
        label="Supporters"
        nameOf={(one) => one.handle}
        onOpen={show}
        rows={people}
      />
    </Board>
  );
}

const QUIET_AFTER = 2 * 86_400_000;

function PatreonPage({ list }: { list: SupportList }) {
  const failed = useSearchParams().get("patreon") === "failed";
  const quiet =
    list.patreonReadAt &&
    Date.now() - Date.parse(list.patreonReadAt) > QUIET_AFTER;
  const working = list.patreonPage && !quiet && !failed;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-mute">
      {failed ? (
        <span className="text-stop" role="alert">
          Patreon wasn’t connected. Sign in there as the owner of Illarin’s
          page.
        </span>
      ) : list.patreonReadAt ? (
        `Patreon was read ${since(list.patreonReadAt)}`
      ) : list.patreonPage ? (
        "Patreon hasn’t been read yet"
      ) : (
        "Illarin’s Patreon page isn’t connected"
      )}
      {working ? null : (
        <Button render={<a href="/api/v1/auth/patreon?for=page" />}>
          {list.patreonPage ? "Connect Patreon again" : "Connect Patreon"}
        </Button>
      )}
    </div>
  );
}

function Give({ onGive }: { onGive: (handle: string) => void }) {
  const [handle, setHandle] = useState("");
  const name = handle.trim().replace(/^@/, "").toLowerCase();
  return (
    <form
      className="flex w-full gap-2 sm:w-auto"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (!name) return;
        onGive(name);
        setHandle("");
      }}
    >
      <Input
        aria-label="Handle of someone to give support"
        autoCapitalize="none"
        className="sm:w-60"
        onChange={(event) => setHandle(event.target.value)}
        placeholder="Handle"
        value={handle}
      />
      <Button
        className="shrink-0"
        disabled={!name}
        type="submit"
        variant="primary"
      >
        Give support
      </Button>
    </form>
  );
}

function OneSupporter({
  giving,
  handle,
  held,
  onChange,
  onClose,
  one,
}: {
  giving: boolean;
  handle: string;
  held: boolean;
  onChange: (next: SupportedPerson) => void;
  onClose: () => void;
  one?: SupportedPerson;
}) {
  const { hold } = useHeld();
  const [step, setStep] = useState<"" | "give" | "end">(giving ? "give" : "");
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readPerson(handle, signal),
    queryKey: ["staff", "person", handle],
    retry: false,
  });
  const always = one?.given && !one.until;
  const past = data?.record.filter(
    ({ action }) => action === "give_support" || action === "end_support",
  );

  function change(changed: Partial<SupportedPerson>) {
    onChange({
      avatarUrl: data?.person.avatarUrl,
      closed: Boolean(data?.person.closed),
      displayName: data?.person.displayName ?? "",
      given: false,
      handle,
      months: 1,
      named: true,
      paid: false,
      suspended: Boolean(data?.person.suspended),
      ...one,
      ...changed,
    });
    setStep("");
  }

  return (
    <Inspector
      foot={
        !data || held ? undefined : step === "end" ? (
          <Reason
            action="End support"
            hint="Only you can read it. They keep the months they had."
            label={NOTE}
            onCancel={() => setStep("")}
            onReason={(why) => {
              change({ given: false, until: undefined });
              hold({
                about: about(handle),
                said: `The support you gave ${handle} has ended.`,
                send: () => sendSupportEnded(handle, why),
              });
            }}
            stop
          />
        ) : step === "give" && !always ? (
          <GiveMonths
            more={one?.given}
            onCancel={() => setStep("")}
            onGive={(why, months) => {
              const until = months
                ? monthsAfter(one?.until, months)
                : undefined;
              change({ given: true, until });
              hold({
                about: about(handle),
                said: until
                  ? `${handle} has support until ${onDay(until)}.`
                  : `${handle} has support until you end it.`,
                send: () => sendSupport(handle, why, months),
              });
            }}
          />
        ) : (
          <Deeds>
            {always ? null : (
              <Deed icon={HeartHandshake} onClick={() => setStep("give")}>
                {one?.given ? "Give more" : "Give support"}
              </Deed>
            )}
            {one?.given ? (
              <Deed icon={CircleStop} onClick={() => setStep("end")}>
                End support
              </Deed>
            ) : null}
          </Deeds>
        )
      }
      label={handle}
      onClose={onClose}
      picture={
        <Face
          className="size-12 text-lede"
          handle={handle}
          url={data?.person.avatarUrl ?? null}
        />
      }
      sub={`@${handle}`}
      title={
        <Link
          className="text-ink hover:text-accent"
          href={`/staff/people?open=${handle}`}
        >
          {data?.person.displayName || handle}
        </Link>
      }
    >
      {data ? (
        <>
          {one ? (
            <>
              <Tags one={one} />
              <Block title="Support">
                <Facts
                  rows={[
                    [
                      "Butterfly",
                      <span className="flex items-center gap-2" key="months">
                        <SupportButterfly className="w-7" months={one.months} />
                        {monthsOf(one.months)}
                      </span>,
                    ],
                    ["Support page", one.named ? "Named" : "Not named"],
                  ]}
                />
                {one.paid ? (
                  <p className="mt-3 text-meta text-mute">
                    What they pay is ended on Patreon.
                  </p>
                ) : null}
              </Block>
            </>
          ) : (
            <p className="text-ui text-mute">They haven’t had support yet.</p>
          )}
          {past?.length ? (
            <Block title="What you gave">
              <Past entries={past} />
            </Block>
          ) : null}
        </>
      ) : (
        <Waiting error={error} retry={refetch} />
      )}
    </Inspector>
  );
}

function GiveMonths({
  more = false,
  onCancel,
  onGive,
}: {
  more?: boolean;
  onCancel: () => void;
  onGive: (why: string, months: number) => void;
}) {
  const [months, setMonths] = useState<(typeof LENGTHS)[number]["value"]>("1");
  return (
    <Reason
      action={more ? "Give more" : "Give support"}
      hint="Only you can read it."
      label={NOTE}
      onCancel={onCancel}
      onReason={(why) => onGive(why, Number(months))}
    >
      <div className="grid min-w-0 gap-2">
        <p className="text-ui font-medium text-ink" id="months-to-give">
          Months
        </p>
        <Segmented
          aria-labelledby="months-to-give"
          className="w-full [&>[role=radio]]:min-w-0 [&>[role=radio]]:flex-auto [&>[role=radio]]:px-2"
          onValueChange={setMonths}
          options={LENGTHS}
          value={months}
        />
      </div>
    </Reason>
  );
}
