"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  CircleSlash,
  ExternalLink,
  Gavel,
  MailQuestion,
  ShieldOff,
  UserX,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { PlaceRow } from "@/components/takedown/Places";
import { When } from "@/components/takedown/when";
import { Button } from "@/components/ui/button";
import { Checkbox, CheckboxRow } from "@/components/ui/checkbox";
import { readSharedFiles } from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { sendStaffChange } from "@/lib/takedown-send";
import {
  CLAIMS_ALLOWED,
  dueAt,
  type Place,
  placeName,
  resultOf,
  type StaffRequest,
  withoutScheme,
} from "@/lib/takedowns";
import { TYPE_LABELS } from "@/lib/work-types";
import { whereShared } from "./Erase";
import { FileParts } from "./FileParts";
import { useHeld } from "./held";
import { Block, Facts, Filters, Inspector, onDate, Tag, Thumb } from "./parts";
import { Deed, Deeds, Reason } from "./Reason";
import { isCourt, lookOfRequest, timeLeft } from "./requests";
import { useOpen } from "./use-open";

const REFUSALS = {
  copyright: [
    "The link you sent doesn’t show that the work is yours.",
    "What’s on Illarin isn’t a copy of the work you described.",
  ],
  picture: [
    "We couldn’t find the picture at the link you sent.",
    "The picture isn’t nude or sexual.",
  ],
};
const MISSING = {
  copyright: [
    "Tell us what your work is, or send a link to it.",
    "Tell us which part of the page is a copy of yours.",
  ],
  picture: ["Tell us which picture on the page it is."],
};

export function Request({
  one,
  onClose,
  onDone,
}: {
  one: StaffRequest;
  onClose: () => void;
  onDone: () => void;
}) {
  const [side, setSide] = useState<"request" | "file">("request");
  const [chosen, setChosen] = useState(() =>
    one.places.map((place) => place.link),
  );
  const [first] = one.places;
  const picture = one.about === "picture";
  const work = one.places.length === 1 ? first?.work : undefined;
  const open = Boolean(one.completeAt) && !one.settled && !one.withdrawnAt;
  const toggle = (link: string, on: boolean) =>
    setChosen((now) =>
      on ? [...now, link] : now.filter((other) => other !== link),
    );
  const look = lookOfRequest(one);
  const result = resultOf(one);
  const byStaff = result === "Taken down" || result === "Refused";
  return (
    <Inspector
      foot={
        open ? (
          <Decide chosen={chosen} one={one} onDone={onDone} />
        ) : isCourt(one) ? (
          <Court one={one} onDone={onDone} />
        ) : (
          <p className="text-ui text-mute">
            <span className="font-medium text-ink">{result}</span>
            {one.settled
              ? `${byStaff ? "" : ". Taken down"} by ${one.settled.by} on ${onDate(one.settled.at)}`
              : null}
          </p>
        )
      }
      label={`Takedown request ${one.number}`}
      onClose={onClose}
      picture={
        first?.work ? (
          <Thumb
            className="h-16 w-12"
            cover={picture ? undefined : first.work.cover}
            type={first.work.type}
          />
        ) : null
      }
      sub={
        <>
          {work ? `${TYPE_LABELS[work.type]} by ${work.creator}. ` : null}
          Request {one.number}, sent {onDate(one.sentAt)}
        </>
      }
      title={titleOf(one)}
    >
      <Clock one={one} />
      {work ? (
        <div className="mb-4">
          <Filters
            label="What to look at"
            onChoose={setSide}
            options={[
              { label: "Request", value: "request" },
              { label: "File", value: "file" },
            ]}
            value={side}
          />
        </div>
      ) : null}
      {side === "file" && work ? (
        <FileParts id={work.id} />
      ) : (
        <>
          <Tag icon={look.icon} tone={look.tone}>
            {look.label}
          </Tag>
          {one.asked && !one.completeAt ? (
            <Said title={`${one.asked.by} asked for more`}>
              {one.asked.note}
            </Said>
          ) : null}
          {one.passed ? (
            <Said title={`${one.passed.by} passed this to the admins`}>
              {one.passed.note}
            </Said>
          ) : null}
          <Said
            title={
              picture
                ? one.forWhom
                  ? `${one.sender.name} asks for ${one.forWhom}`
                  : `${one.sender.name} says it’s them`
                : `${one.sender.name} says this is their work`
            }
          >
            {one.what || (picture ? "They didn’t say which picture." : "")}
            {one.whatLink ? (
              <Button
                render={
                  <a
                    href={one.whatLink}
                    rel="noopener noreferrer nofollow"
                    target="_blank"
                  />
                }
                className="mt-3 w-full justify-start bg-plane"
              >
                <ExternalLink aria-hidden="true" />
                <span className="truncate">{withoutScheme(one.whatLink)}</span>
              </Button>
            ) : null}
          </Said>
          {one.added ? <Said title="They added">{one.added}</Said> : null}
          {one.settled?.note ? (
            <Said title={`${one.settled.by} wrote back`}>
              {one.settled.note}
            </Said>
          ) : null}

          {one.places.length > 1 ? (
            <Block title={open ? "What should come down" : "Where it is"}>
              <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
                {one.places.map((place) => (
                  <li key={place.link}>
                    <Where
                      bare={picture}
                      chosen={chosen.includes(place.link)}
                      onChoose={
                        open ? (on) => toggle(place.link, on) : undefined
                      }
                      place={place}
                    />
                  </li>
                ))}
              </ul>
            </Block>
          ) : null}
          {picture && open ? (
            <Copies chosen={chosen} onChoose={toggle} places={one.places} />
          ) : null}
          {picture ? null : <Counts one={one} open={open} />}
          <Block title="Who sent it">
            <Facts
              rows={(
                [
                  ["Name", one.sender.name],
                  ["Email", one.sender.email],
                  ["Address", one.sender.address.replace(/\n/g, ", ")],
                  ["Phone number", one.sender.phone],
                ] as [string, string][]
              ).filter(([, value]) => value)}
            />
            <Others one={one} />
          </Block>
        </>
      )}
    </Inspector>
  );
}

function titleOf({ places }: StaffRequest) {
  const [first] = places;
  const more = places.length - 1;
  if (!first) return "Nothing to open";
  if (!more)
    return (
      <Link
        className="group inline-flex items-center gap-1.5 text-ink hover:text-accent"
        href={first.link}
        target="_blank"
      >
        {placeName(first)}
        <ArrowUpRight
          aria-hidden="true"
          className="size-4 text-mute group-hover:text-accent"
        />
        <span className="sr-only">, opens in a new tab</span>
      </Link>
    );
  return (
    <>
      {placeName(first)}{" "}
      <span className="text-mute">
        and {more} {more === 1 ? "other" : "others"}
      </span>
    </>
  );
}

function Clock({ one }: { one: StaffRequest }) {
  const left = one.settled || one.withdrawnAt ? undefined : timeLeft(one);
  const due = dueAt(one);
  if (!left || !due) return null;
  return (
    <div className="mb-4 rounded-control p-3" data-tone={left.tone}>
      <p className="flex justify-between gap-3 text-ui font-medium text-ink">
        <span>
          Decide by <When at={due.toISOString()} />
        </span>
        <span className="shrink-0">{left.label}</span>
      </p>
      <span className="mt-2 block h-1 overflow-hidden rounded-full bg-ink/15">
        <span
          className="block h-full rounded-full bg-current"
          style={{ width: `${left.share * 100}%` }}
        />
      </span>
    </div>
  );
}

const Said = ({ children, title }: { children: ReactNode; title: string }) => (
  <div className="mt-3 rounded-control bg-fill p-3 text-ui">
    <p className="text-meta text-mute">{title}</p>
    <div className="mt-1 leading-relaxed whitespace-pre-line wrap-anywhere text-ink">
      {children}
    </div>
  </div>
);

function Where({
  bare,
  chosen,
  onChoose,
  place,
}: {
  bare: boolean;
  chosen: boolean;
  onChoose?: (on: boolean) => void;
  place: Place;
}) {
  return (
    <div className="flex items-center gap-2.5">
      {onChoose ? (
        <Checkbox
          aria-label={`Take down ${placeName(place)}`}
          checked={chosen}
          onCheckedChange={onChoose}
        />
      ) : null}
      <div className="min-w-0 flex-1">
        <PlaceRow
          action={
            <Button
              render={
                <Link
                  aria-label={`Open ${placeName(place)} in a new tab`}
                  href={place.link}
                  target="_blank"
                />
              }
              size="icon"
              variant="ghost"
            >
              <ArrowUpRight aria-hidden="true" />
            </Button>
          }
          bare={bare}
          place={place}
        />
      </div>
    </div>
  );
}

// the law wants known copies gone too, and a file is stored once however many works use it
function Copies({
  chosen,
  onChoose,
  places,
}: {
  chosen: string[];
  onChoose: (link: string, on: boolean) => void;
  places: Place[];
}) {
  const works = places.flatMap(({ work }) => (work ? [work.id] : []));
  const { data } = useQuery({
    queryFn: async ({ signal }) => {
      const found = await Promise.all(
        works.map((id) => readSharedFiles(id, signal)),
      );
      return [
        ...new Map(found.flat().map((one) => [one.id, one])).values(),
      ].filter((one) => !works.includes(one.id));
    },
    queryKey: ["staff", "copies", ...works],
  });
  if (!data?.length) return null;
  return (
    <Block title="Has the same files">
      <ul className="m-0 grid list-none p-0">
        {data.map((one) => {
          const link = `${window.location.origin}/a/${one.id}`;
          return (
            <li
              className="flex min-h-control items-center gap-2.5 text-ui text-ink"
              key={one.id}
            >
              {one.kind === "work" ? (
                <Checkbox
                  aria-label={`Take down ${one.name}`}
                  checked={chosen.includes(link)}
                  onCheckedChange={(on) => onChoose(link, on)}
                />
              ) : null}
              <span className="min-w-0 flex-1 truncate">
                {whereShared(one)}
              </span>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

function Counts({ one, open }: { one: StaffRequest; open: boolean }) {
  const known = Object.entries(one.claims).filter(
    ([, claims]) => claims || open,
  );
  if (!known.length) return null;
  return (
    <Block title="Upheld claims">
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
        {known.map(([creator, claims]) => {
          const last = claims >= CLAIMS_ALLOWED - (open ? 1 : 0);
          return (
            <li className="text-ui text-ink" key={creator}>
              <span className="flex items-center justify-between gap-3">
                <Link
                  className="truncate underline-offset-4 hover:underline"
                  href={`/staff/people?open=${creator}`}
                >
                  {creator}
                </Link>
                <span className="flex items-center gap-1.5 text-mute">
                  {claims} of {CLAIMS_ALLOWED}
                  {Array.from({ length: CLAIMS_ALLOWED }, (_, at) => (
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full bg-off data-[on=true]:bg-(--rose)"
                      data-on={at < claims}
                      // biome-ignore lint/suspicious/noArrayIndexKey: The dots never move.
                      key={at}
                    />
                  ))}
                </span>
              </span>
              {last ? (
                <span
                  className="mt-1.5 block rounded-control p-2.5 text-meta text-ink"
                  data-tone="amber"
                >
                  {open
                    ? "This would be the third, which closes the account."
                    : "That’s three, so an admin closes the account."}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Block>
  );
}

function Others({ one }: { one: StaffRequest }) {
  const { setOpen } = useOpen();
  if (!one.others.length) return null;
  return (
    <ul className="m-0 mt-3 grid list-none rounded-control bg-fill p-1">
      {one.others.map((other) => (
        <li key={other.number}>
          <Button
            className="w-full justify-between bg-transparent px-2.5"
            onClick={() => setOpen(`T-${other.number}`)}
            size="compact"
          >
            Request {other.number}
            <span className="font-normal text-mute">{other.result}</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Openers({
  lines,
  onChoose,
}: {
  lines: string[];
  onChoose: (line: string) => void;
}) {
  return (
    <div className="grid justify-items-start gap-1.5">
      {lines.map((line) => (
        <Button
          className="h-auto min-h-control-compact py-1 text-left whitespace-normal"
          key={line}
          onClick={() => onChoose(line)}
          size="compact"
        >
          {line}
        </Button>
      ))}
    </div>
  );
}

function Decide({
  chosen,
  one,
  onDone,
}: {
  chosen: string[];
  one: StaffRequest;
  onDone: () => void;
}) {
  const { hold } = useHeld();
  const isAdmin = useAuth().account?.role === "admin";
  const [step, setStep] = useState<"" | "ask" | "pass" | "refuse">("");
  const [opener, setOpener] = useState("");
  const [everyone, setEveryone] = useState(false);
  const alsoOpen = one.others.filter((other) => other.open).length;
  const cancel = () => {
    setStep("");
    setOpener("");
  };
  const finish = (
    said: string,
    change: Parameters<typeof sendStaffChange>[1],
  ) => {
    hold({
      about: one.id,
      closes: true,
      said,
      send: () => sendStaffChange(one.number, change),
    });
    onDone();
  };

  if (step === "ask")
    return (
      <Reason
        action="Ask for it"
        hint="The 48 hours start again when they answer."
        key={opener}
        label={`What ${one.sender.name} will read`}
        onCancel={cancel}
        onReason={(note) =>
          finish(`${one.sender.name} was asked for more.`, { act: "ask", note })
        }
        start={opener}
      >
        <Openers lines={MISSING[one.about]} onChoose={setOpener} />
      </Reason>
    );
  if (step === "refuse")
    return (
      <Reason
        action={everyone ? `Refuse all ${alsoOpen + 1}` : "Refuse"}
        hint="It stays on Illarin."
        key={opener}
        label={`What ${one.sender.name} will read`}
        onCancel={cancel}
        onReason={(note) =>
          finish(
            everyone
              ? `${alsoOpen + 1} requests from ${one.sender.name} were refused.`
              : `Request ${one.number} was refused.`,
            { act: "refuse", note, others: everyone },
          )
        }
        start={opener}
      >
        <Openers lines={REFUSALS[one.about]} onChoose={setOpener} />
        {alsoOpen ? (
          <CheckboxRow
            checked={everyone}
            label={
              alsoOpen === 1
                ? "Refuse their other open request too"
                : `Refuse their ${alsoOpen} other open requests too`
            }
            onCheckedChange={setEveryone}
          />
        ) : null}
      </Reason>
    );
  if (step === "pass")
    return (
      <Reason
        action="Pass to the admins"
        label="What the admins should know"
        onCancel={cancel}
        onReason={(note) =>
          finish(`Request ${one.number} was passed to the admins.`, {
            act: "pass",
            note,
          })
        }
      />
    );

  const loose = one.places.filter(
    (place) => !place.work && chosen.includes(place.link),
  );
  const many = chosen.length > 1;
  return (
    <div className="grid gap-3">
      {loose.length ? (
        <p className="text-meta text-mute">
          {loose[0].profile
            ? "An admin has to restrict this profile first."
            : loose[0].link.includes("/s/")
              ? "Report this setup and take it down first."
              : "Take it off that page yourself first."}
        </p>
      ) : null}
      <Deeds>
        {loose.length ? (
          <Deed
            icon={Check}
            onClick={() =>
              finish(`Request ${one.number} is done.`, {
                act: "down",
                links: chosen,
              })
            }
          >
            It’s gone
          </Deed>
        ) : (
          <Button
            className="justify-start"
            disabled={!chosen.length}
            onClick={() =>
              finish(
                many
                  ? `${chosen.length} works were taken down.`
                  : `${placeName(
                      one.places.find((place) => place.link === chosen[0]) ??
                        one.places[0],
                    )} was taken down.`,
                { act: "down", links: chosen },
              )
            }
            variant="primary"
          >
            <ShieldOff aria-hidden="true" />
            {many ? `Take down ${chosen.length}` : "Take down"}
          </Button>
        )}
        <Deed icon={CircleSlash} onClick={() => setStep("refuse")}>
          Refuse
        </Deed>
        <Deed icon={MailQuestion} onClick={() => setStep("ask")}>
          Ask for more
        </Deed>
        {isAdmin ? null : (
          <Deed icon={ArrowUpRight} onClick={() => setStep("pass")}>
            Pass to an admin
          </Deed>
        )}
      </Deeds>
    </div>
  );
}

function Court({ one, onDone }: { one: StaffRequest; onDone: () => void }) {
  const { hold } = useHeld();
  const place = one.places.find((each) => each.state === "court");
  if (!place?.court || !place.dispute) return null;
  const decide = (said: string, act: "keep" | "again") => {
    hold({
      about: one.id,
      closes: true,
      said,
      send: () => sendStaffChange(one.number, { act, link: place.link }),
    });
    onDone();
  };
  return (
    <div className="grid gap-4">
      <Facts
        rows={[
          ["Court", place.court.name],
          ["Case number", place.court.number],
          ["Disputed by", place.dispute.name],
          ["Back on", <When at={place.dispute.until} day key="until" />],
        ]}
      />
      <Deeds>
        <Deed
          icon={Gavel}
          onClick={() =>
            decide(`${placeName(place)} stays down for the court.`, "keep")
          }
          variant="primary"
        >
          Keep it down
        </Deed>
        <Deed
          icon={UserX}
          onClick={() =>
            decide(`${placeName(place)} still comes back on time.`, "again")
          }
        >
          No such case
        </Deed>
      </Deeds>
    </div>
  );
}
