"use client";

import { ChevronDown, Download, RotateCw, Send } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useCarry } from "@/components/brand/carry";
import { Wings } from "@/components/brand/Wings";
import { LinkPanel } from "@/components/connect/LinkPanel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Roll } from "@/components/ui/roll";
import { Spinner } from "@/components/ui/spinner";
import { EVERY_APP } from "@/lib/apps";
import { cn, focusRing } from "@/lib/cn";
import { type SetupGet, type ShownItem, setupHref } from "@/lib/setups";
import {
  appCalled,
  downloadAddress,
  orderedFormats,
  readerAppFormat,
} from "@/lib/work-send";
import { TYPE_PLURALS } from "@/lib/work-types";
import { useSetup } from "./setup-context";
import type { Standing } from "./use-setup-sending";

const TURN_ON = "turn-on";

const APART_MS = 170;

function useLaunch() {
  const { send, setup } = useSetup();
  const next = useRef(0);
  const carry = useCarry();
  return (works: SetupGet[]) =>
    void send.send(works, (work) => {
      const now = performance.now();
      next.current = Math.max(now, next.current + APART_MS);
      setTimeout(() => {
        const from = document
          .querySelector(`[data-sends="${work.id}"]`)
          ?.getBoundingClientRect();
        if (!from || from.bottom < 0 || from.top > innerHeight) return;
        const { shown } = setup.items.find((one) => one.work === work.id) ?? {};
        carry({ from, picture: shown?.cover?.url });
      }, next.current - now);
    });
}

export function SendAll() {
  const { link, send } = useSetup();
  const launch = useLaunch();
  const { app, apps, busy, called, going, off, unable } = send;
  if (!send.works.length) return null;
  if (off && !app)
    return (
      <Button
        className="font-semibold"
        loading={busy}
        onClick={() => void send.turnOn()}
        variant="primary"
      >
        Turn on Deliveries
      </Button>
    );
  if (!app)
    return (
      <Button
        className="flex-1 font-semibold"
        onClick={() => link(true)}
        variant="primary"
      >
        <Send aria-hidden="true" />{" "}
        {unable
          ? "Link another app"
          : `Send all ${send.works.length} to your app`}
      </Button>
    );
  const all = send.works.map(send.standing);
  const label = busy
    ? `Sending to ${called}`
    : going.length
      ? `Send ${going.length} to ${called}`
      : all.includes("waiting")
        ? "On the way"
        : `${all.includes("unopened") ? "In" : "All in"} ${called}`;
  const split = apps.length > 1;
  return (
    <div className="flex flex-1">
      <Button
        aria-disabled={busy || !going.length || undefined}
        className={cn("flex-1 font-semibold", split && "rounded-r-none")}
        onClick={() => {
          if (!busy && going.length) launch(going);
        }}
        variant={going.length || busy ? "primary" : "secondary"}
      >
        <Roll id={busy ? "busy" : going.length ? "send" : "sent"}>
          {busy ? (
            <Spinner />
          ) : going.length ? (
            <Send aria-hidden="true" />
          ) : (
            <Wings className="size-5!" motion="open" />
          )}
          {label}
        </Roll>
      </Button>
      {split ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                aria-label="Choose another app"
                className="ml-px rounded-l-none"
                size="icon"
                variant={going.length || busy ? "primary" : "secondary"}
              />
            }
          >
            <ChevronDown aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup
              onValueChange={send.choose}
              value={app.connectedAppId}
            >
              {apps.map((one) => (
                <DropdownMenuRadioItem
                  key={one.connectedAppId}
                  value={one.connectedAppId}
                >
                  {appCalled(one, apps)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

export function SendAllLine() {
  const { send } = useSetup();
  const { app, called, off, standing, trouble, unable, works } = send;
  if (trouble)
    return (
      <p className="text-ui text-stop" role="alert">
        {trouble}
      </p>
    );
  if (!works.length) return null;
  if (off && !app) return <Line>{off.appName} isn’t taking deliveries.</Line>;
  if (unable) return <Line>{unable.appName} can’t open anything here.</Line>;
  if (!app)
    return (
      <Line>Link your app once, and one press sends the whole setup.</Line>
    );
  const all = works.map(standing);
  const count = (...these: Standing[]) =>
    all.filter((one) => one && these.includes(one)).length;
  const waiting = count("waiting");
  if (waiting)
    return (
      <Line>
        Open {called} and {waiting === 1 ? "it" : "they"} will arrive.
      </Line>
    );
  const failed = works.filter((_, at) => all[at] === "failed");
  if (failed.length)
    return (
      <Line>
        {failed.length === 1 ? failed[0].name : `${failed.length} of them`}{" "}
        didn’t reach {called}.
      </Line>
    );
  const there = count("has", "arrived");
  if (count("arrived"))
    return (
      <Line>
        {there === works.length
          ? there === 1
            ? "It’s"
            : "They’re"
          : `${there} of ${works.length} ${there === 1 ? "is" : "are"}`}{" "}
        in {called}.{" "}
        <a
          className={cn(
            "rounded-chip font-semibold text-accent hover:underline",
            focusRing,
          )}
          href={`#${TURN_ON}`}
        >
          Now turn {there === 1 ? "it" : "them"} on
        </a>
      </Line>
    );
  const closed = works.filter((_, at) => all[at] === "unopened");
  const parts = [
    there
      ? `${called} already has ${there === works.length ? "them all" : there}.`
      : "",
    closed.length
      ? `${called} can’t open ${closed.length === 1 ? closed[0].name : `${closed.length} of them`}.`
      : "",
  ].filter(Boolean);
  return parts.length ? <Line>{parts.join(" ")}</Line> : null;
}

function Line({ children }: { children: ReactNode }) {
  return (
    <p aria-live="polite" className="text-ui text-mute">
      {children}
    </p>
  );
}

const TOLD: Record<Standing, (called: string) => string> = {
  arrived: (called) => `In ${called}`,
  failed: (called) => `It didn’t reach ${called}`,
  has: (called) => `In ${called}`,
  missing: (called) => `Not in ${called} yet`,
  older: (called) => `${called} has an older version`,
  unopened: (called) => `${called} can’t open this`,
  waiting: () => "On its way",
};

const ASKS: Partial<Record<Standing, string>> = {
  failed: "Send again",
  missing: "Send",
  older: "Update",
};

export function GetOne({ item }: { item: ShownItem }) {
  const { link, send } = useSetup();
  const launch = useLaunch();
  const { get } = item;
  if (!get) return null;
  const now = send.standing(get);
  const there = now === "has" || now === "arrived" || now === "waiting";
  const ask = now ? ASKS[now] : "Send";
  return (
    <div data-sends={get.id}>
      <div className="flex min-h-control-compact flex-wrap items-center gap-1.5">
        {there ? (
          <p className="flex items-center gap-2 text-ui font-medium text-ink/85">
            {now === "waiting" ? (
              <Spinner className="size-4" />
            ) : (
              <Wings className="size-5 text-accent" motion="open" />
            )}
            {TOLD[now](send.called)}
          </p>
        ) : null}
        {ask ? (
          <Button
            disabled={send.busy}
            onClick={() => (now ? launch([get]) : link(true))}
            size="compact"
          >
            <Send aria-hidden="true" /> {ask}
            <span className="sr-only">
              {" "}
              {get.name} {now ? "" : "to your app"}
            </span>
          </Button>
        ) : null}
        {now === "has" ? (
          <Button
            aria-label={`Send ${get.name} again`}
            disabled={send.busy}
            onClick={() => launch([get])}
            size="icon-compact"
            title="Send again"
            variant="ghost"
          >
            <RotateCw aria-hidden="true" />
          </Button>
        ) : null}
        {there ? null : (
          <DownloadOne
            alone={!ask}
            picture={item.shown?.cover?.url}
            work={get}
          />
        )}
      </div>
      {now === "older" || now === "failed" || now === "unopened" ? (
        <p
          className={cn(
            "mt-1.5 text-meta",
            now === "failed" ? "text-stop" : "text-mute",
          )}
        >
          {TOLD[now](send.called)}
        </p>
      ) : null}
    </div>
  );
}

function DownloadOne({
  alone,
  picture,
  work,
}: {
  alone: boolean;
  picture?: string;
  work: SetupGet;
}) {
  const carry = useCarry();
  const [format] = orderedFormats(
    work.downloads,
    readerAppFormat(work.appFormats, work.readerApp ?? null)?.format ?? null,
  );
  if (!format || work.hasPrivatePrompts) return null;
  return (
    <Button
      render={
        <a
          aria-label={`Download ${work.name}`}
          href={downloadAddress({ format: format.format, workId: work.id })}
          onClick={(event) =>
            carry({
              from: event.currentTarget.getBoundingClientRect(),
              picture,
            })
          }
          title="Download"
        />
      }
      size={alone ? "compact" : "icon-compact"}
      variant={alone ? "secondary" : "ghost"}
    >
      <Download aria-hidden="true" />
      {alone ? "Download" : null}
    </Button>
  );
}

export function LinkDialog() {
  const { link: onOpenChange, linking: open, send, setup } = useSetup();
  const [linked, setLinked] = useState("");
  return (
    <Dialog
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setLinked("");
      }}
      open={open}
    >
      <DialogContent className="max-w-[440px]">
        <div className="overflow-y-auto p-6 sm:p-7">
          {linked ? (
            <div className="grid justify-items-center text-center">
              <Wings className="mb-4 h-12 w-auto text-accent" motion="open" />
              <DialogTitle className="text-name-s font-semibold text-ink">
                {linked} is linked
              </DialogTitle>
              <DialogDescription className="sr-only">
                You can send this setup now.
              </DialogDescription>
              <Button
                className="mt-6 w-full"
                onClick={() => onOpenChange(false)}
                variant="primary"
              >
                Back to the setup
              </Button>
            </div>
          ) : (
            <LinkPanel
              apps={EVERY_APP}
              frame={({ children, line, title, waiting }) => (
                <>
                  <DialogTitle className="pr-8 text-name-s font-semibold tracking-[-0.02em] text-balance text-ink">
                    {title}
                  </DialogTitle>
                  <DialogDescription
                    className={line ? "mt-1.5 text-ui text-mute" : "sr-only"}
                  >
                    {line ?? "Link an app to send this setup to it."}
                  </DialogDescription>
                  <div className="mt-5">
                    {waiting ? (
                      <output className="grid place-items-center py-4 text-accent">
                        <Spinner className="size-7" />
                        <span className="sr-only">Loading</span>
                      </output>
                    ) : (
                      children
                    )}
                  </div>
                </>
              )}
              onLinked={(app) => {
                setLinked(app.appName);
                void send.read();
              }}
              returnTo={setupHref(setup.id, setup.name)}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const both = new Intl.ListFormat("en-US", { type: "conjunction" });
const either = new Intl.ListFormat("en-US", { type: "disjunction" });
const NAMED = 3;

const STEPS: {
  list: Intl.ListFormat;
  type: SetupGet["type"];
  words: (names: string) => string;
}[] = [
  {
    type: "preset",
    list: either,
    words: (names) => `Choose ${names} as your preset.`,
  },
  {
    type: "character",
    list: either,
    words: (names) => `Start a chat with ${names}.`,
  },
  {
    type: "lorebook",
    list: both,
    words: (names) => `Turn on ${names} for that chat.`,
  },
  {
    type: "pack",
    list: both,
    words: (names) => `Pick what you want to use from ${names}.`,
  },
  {
    type: "extension",
    list: both,
    words: (names) => `Turn on ${names} and allow what it asks for.`,
  },
  {
    type: "theme",
    list: either,
    words: (names) => `Choose ${names} as your theme.`,
  },
];

// Illarin delivers works but can't switch them on, so this says what is left to do
export function TurnOn() {
  const { send } = useSetup();
  const steps = STEPS.flatMap(({ list, type, words }) => {
    const names = send.works
      .filter((one) => one.type === type && send.standing(one) !== "unopened")
      .map((one) => one.name);
    if (!names.length) return [];
    const said =
      names.length <= NAMED
        ? list.format(names)
        : list === either
          ? `one of the ${names.length} ${TYPE_PLURALS[type].toLowerCase()}`
          : `the ${TYPE_PLURALS[type].toLowerCase()} you want`;
    return [{ type, words: words(said) }];
  });
  if (!steps.length) return null;
  return (
    <section
      className="mt-16 scroll-mt-[calc(var(--header-height)+2rem)]"
      id={TURN_ON}
    >
      <h2 className="text-title font-semibold tracking-[-0.015em] text-ink">
        Then, in {send.called || "your app"}
      </h2>
      <ul className="mt-4 grid list-none gap-2 p-0 text-article text-ink/85">
        {steps.map(({ type, words }) => (
          <li key={type}>{words}</li>
        ))}
      </ul>
    </section>
  );
}
