"use client";

import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import {
  ArrowUpRight,
  Ban,
  EyeOff,
  KeyRound,
  LockKeyhole,
  RotateCcw,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  type LimitHit,
  type PeopleSearch,
  type Person,
  readPeople,
  readPerson,
  sendClosing,
  sendReopened,
  sendRestored,
  sendRestriction,
  sendSuspension,
  sendSuspensionEnded,
  sendTwoStepOff,
} from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { useLate } from "@/lib/use-late";
import { useHeld } from "./held";
import { Close, Suspend } from "./Lock";
import {
  ago,
  Block,
  Board,
  Face,
  Facts,
  Filters,
  Find,
  Inspector,
  onDate,
  Past,
  ShowMore,
  Table,
  Tag,
  type Tone,
  Waiting,
} from "./parts";
import { Deed, Deeds, Reason } from "./Reason";
import { useOpen } from "./use-open";

const DAY = 86_400_000;
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY).toISOString();

function daysLeft(until: string): string {
  const days = Math.max(1, Math.ceil((Date.parse(until) - Date.now()) / DAY));
  return days === 1 ? "1 day" : `${days} days`;
}

function standing(one: Person): { label: string; tone: Tone } {
  if (one.closed?.until)
    return {
      label: `Closed, erased in ${daysLeft(one.closed.until)}`,
      tone: "rose",
    };
  if (one.closing) return { label: "Deleting account", tone: "rose" };
  if (one.suspended)
    return {
      label: one.suspended.until
        ? `Suspended, ${daysLeft(one.suspended.until)} left`
        : "Suspended",
      tone: "amber",
    };
  if (one.restricted) return { label: "Restricted", tone: "amber" };
  if (one.owner) return { label: "Owner", tone: "violet" };
  if (one.role === "admin") return { label: "Admin", tone: "violet" };
  if (one.role === "moderator") return { label: "Moderator", tone: "violet" };
  return { label: "Active", tone: "grey" };
}

const LIMITS: { [action in LimitHit["action"]]: string } = {
  follows: "Follows",
  pictures: "Pictures",
  reports: "Reports",
  saves: "Saves",
  uploads: "Uploads",
};

const overLimits = (one: Person) =>
  one.limits
    .map(
      ({ action, times }) =>
        `${LIMITS[action]}, ${times === 1 ? "once" : `${times} times`}`,
    )
    .join(". ");

export function People() {
  const { account } = useAuth();
  const { withHeld } = useHeld();
  const { close, open, setOpen } = useOpen();
  const [show, setShow] = useState<PeopleSearch["show"]>("");
  const [order, setOrder] = useState("-joined");
  const [typed, setTyped] = useState("");
  const find = useLate(typed);
  const query = useInfiniteQuery({
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      readPeople({ find, order, show }, pageParam, signal),
    queryKey: ["staff", "people", find, order, show],
    getNextPageParam: (last, pages) =>
      last.more ? pages.flatMap((one) => one.people).length : undefined,
  });
  const first = query.data?.pages[0];
  const rows = (query.data?.pages ?? [])
    .flatMap((page) => page.people)
    .map(withHeld);
  return (
    <Board
      inspector={
        open ? <OnePerson handle={open} key={open} onClose={close} /> : null
      }
      toolbar={
        <>
          <Filters
            label="Which people"
            onChoose={setShow}
            options={[
              { count: first?.everyone, label: "Everyone", value: "" },
              {
                count: first?.restricted,
                label: "Restricted",
                value: "restricted",
              },
              {
                count: first?.suspended,
                label: "Suspended",
                value: "suspended",
              },
              { count: first?.closed, label: "Closed", value: "closed" },
              {
                count: first?.closing,
                label: "Deleting account",
                value: "closing",
              },
              {
                count: first?.limited,
                label: "Over limits",
                value: "limited",
              },
            ]}
            value={show}
          />
          <Find
            label={
              account?.role === "admin"
                ? "Handle, name or email"
                : "Handle or name"
            }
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
                <span className="flex min-w-0 items-center gap-3">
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
                  </span>
                </span>
              ),
              key: "handle",
              label: "Person",
              sort: true,
            },
            {
              cell: (one) => (
                <Tag tone={standing(one).tone}>{standing(one).label}</Tag>
              ),
              key: "state",
              label: "Status",
            },
            {
              cell: (one) => one.works,
              className: "num mid",
              key: "works",
              label: "Works",
              sort: true,
            },
            {
              cell: (one) =>
                one.reports || <span className="text-mute">0</span>,
              className: "num mid",
              key: "reports",
              label: "Reports",
              sort: true,
            },
            {
              cell: (one) => (
                <span className="text-mute">{one.twoStep ? "On" : "Off"}</span>
              ),
              className: "wide",
              key: "two-step",
              label: "Two-step",
            },
            {
              cell: (one) => (
                <span className="text-mute">{onDate(one.joinedAt)}</span>
              ),
              className: "num wide",
              key: "joined",
              label: "Joined",
              sort: true,
            },
          ]}
          empty={find ? "Nobody matches that." : "Nobody is here."}
          here={open}
          idOf={(one) => one.handle}
          label="People"
          nameOf={(one) => one.handle}
          onOpen={setOpen}
          onOrder={setOrder}
          order={order}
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

function OnePerson({
  handle,
  onClose,
}: {
  handle: string;
  onClose: () => void;
}) {
  const { account } = useAuth();
  const { withHeld } = useHeld();
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readPerson(handle, signal),
    queryKey: ["staff", "person", handle],
    retry: false,
  });
  const person = data ? withHeld(data.person) : null;
  const restricted = person?.restricted;
  const why =
    person?.closed ??
    person?.suspended ??
    (restricted && {
      at: restricted.restrictedAt,
      by: restricted.restrictedBy,
      reason: restricted.reason,
    });
  return (
    <Inspector
      foot={
        person && account?.role === "admin" && handle !== account.handle ? (
          <Decisions person={person} />
        ) : undefined
      }
      label={handle}
      onClose={onClose}
      picture={
        <Face
          className="size-12 text-lede"
          handle={handle}
          url={person?.avatarUrl ?? null}
        />
      }
      sub={`@${handle}`}
      title={
        <Link
          className="group inline-flex items-center gap-1.5 text-ink hover:text-accent"
          href={`/@${handle}`}
          target="_blank"
        >
          {person?.displayName || handle}
          <ArrowUpRight
            aria-hidden="true"
            className="size-4 text-mute group-hover:text-accent"
          />
          <span className="sr-only">, opens in a new tab</span>
        </Link>
      }
    >
      {person && data ? (
        <>
          <Tag tone={standing(person).tone}>{standing(person).label}</Tag>
          {why ? (
            <Block title={`What ${handle} reads`}>
              <p className="text-ui leading-relaxed [overflow-wrap:anywhere] text-ink">
                {why.reason}
              </p>
              <p className="mt-1 text-meta text-mute">
                {why.by ? `${why.by}, ` : null}
                {ago(why.at)}
              </p>
            </Block>
          ) : null}
          <Block title="Account">
            <Facts
              rows={[
                ["Joined", onDate(person.joinedAt)],
                ["Works", person.works],
                ["Reports", person.reports],
                ...(person.limits.length
                  ? ([["Over limits", overLimits(person)]] as [
                      string,
                      string,
                    ][])
                  : []),
                ...(account?.role === "admin"
                  ? ([["Email", person.email || "None"]] as [string, string][])
                  : []),
                ["Two-step", person.twoStep ? "On" : "Off"],
              ]}
            />
          </Block>
          <Block title="What staff did">
            <Past entries={data.record} />
          </Block>
        </>
      ) : (
        <Waiting error={error} retry={refetch} />
      )}
    </Inspector>
  );
}

function Decisions({ person }: { person: Person }) {
  const { account } = useAuth();
  const { hold } = useHeld();
  const [step, setStep] = useState<
    "" | "restrict" | "two-step" | "suspend" | "close"
  >("");
  const { handle } = person;

  const lock = (reason: string, until?: string) => ({
    at: new Date().toISOString(),
    by: account?.handle ?? "",
    reason,
    until,
  });

  if (step === "suspend")
    return (
      <Suspend
        handle={handle}
        onCancel={() => setStep("")}
        onSuspend={(reason, days) => {
          hold({
            about: handle,
            looks: { suspended: lock(reason, days ? inDays(days) : undefined) },
            said: `${handle} is suspended.`,
            send: () => sendSuspension(handle, reason, days),
          });
          setStep("");
        }}
      />
    );
  if (step === "close")
    return (
      <Close
        handle={handle}
        onCancel={() => setStep("")}
        onClose={(reason, noCopy) => {
          hold({
            about: handle,
            looks: { closed: lock(reason, inDays(30)), closing: false },
            said: `${handle}’s account is closed.`,
            send: () => sendClosing(handle, reason, noCopy),
          });
          setStep("");
        }}
      />
    );
  if (step === "restrict")
    return (
      <Reason
        action={`Restrict ${handle}`}
        hint="Hides their name, picture, biography and links. Their works stay up."
        label={`What ${handle} will read`}
        onCancel={() => setStep("")}
        onReason={(reason) => {
          hold({
            about: handle,
            looks: {
              restricted: {
                reason,
                restrictedAt: new Date().toISOString(),
                restrictedBy: account?.handle,
              },
            },
            said: `${handle}’s profile is restricted.`,
            send: () => sendRestriction(handle, reason),
          });
          setStep("");
        }}
        stop
      />
    );
  if (step === "two-step")
    return (
      <Reason
        action="Turn off two-step"
        hint={`Only when they lost their phone and their codes. Illarin emails ${handle} that it’s off.`}
        label="How you checked it’s really them"
        onCancel={() => setStep("")}
        onReason={(reason) => {
          hold({
            about: handle,
            looks: { twoStep: false },
            said: `Two-step sign-in is off for ${handle}.`,
            send: () => sendTwoStepOff(handle, reason),
          });
          setStep("");
        }}
      />
    );
  if (person.closed)
    return (
      <Deeds>
        <Deed
          icon={RotateCcw}
          onClick={() =>
            hold({
              about: handle,
              looks: { closed: undefined },
              said: `${handle}’s account is open again.`,
              send: () => sendReopened(handle),
            })
          }
        >
          Reopen account
        </Deed>
      </Deeds>
    );
  return (
    <Deeds>
      {person.suspended ? (
        <Deed
          icon={RotateCcw}
          onClick={() =>
            hold({
              about: handle,
              looks: { suspended: undefined },
              said: `${handle} can use their account again.`,
              send: () => sendSuspensionEnded(handle),
            })
          }
        >
          End suspension
        </Deed>
      ) : person.role === "user" ? (
        <Deed icon={Ban} onClick={() => setStep("suspend")}>
          Suspend
        </Deed>
      ) : null}
      {person.restricted ? (
        <Deed
          icon={RotateCcw}
          onClick={() =>
            hold({
              about: handle,
              looks: { restricted: undefined },
              said: `${handle}’s profile is back.`,
              send: () => sendRestored(handle),
            })
          }
        >
          Restore profile
        </Deed>
      ) : (
        <Deed icon={EyeOff} onClick={() => setStep("restrict")}>
          Restrict profile
        </Deed>
      )}
      {person.role === "user" ? (
        <Deed icon={LockKeyhole} onClick={() => setStep("close")}>
          Close account
        </Deed>
      ) : null}
      {person.twoStep ? (
        <Deed icon={KeyRound} onClick={() => setStep("two-step")}>
          Turn off two-step
        </Deed>
      ) : null}
    </Deeds>
  );
}
