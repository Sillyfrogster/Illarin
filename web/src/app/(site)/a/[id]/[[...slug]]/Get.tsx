"use client";

import { ChevronDown, CircleAlert, Download, Link2, Send } from "lucide-react";
import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { coverPicture, useCarry } from "@/components/brand/carry";
import { Wings } from "@/components/brand/Wings";
import { useLookChoice } from "@/components/character/look-choice";
import { LinkPanel } from "@/components/connect/LinkPanel";
import { useMaybeOwner } from "@/components/owner/owner-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Roll } from "@/components/ui/roll";
import { Spinner } from "@/components/ui/spinner";
import type { WorkConnectedApp } from "@/lib/api/query";
import type { ManagedConnectedApp } from "@/lib/api/shapes/connect";
import { linkableFor, linkableLabel, wakeLine } from "@/lib/apps";
import { cn, focusRing } from "@/lib/cn";
import { ring } from "@/lib/ring";
import {
  appCalled,
  downloadAddress,
  hasLatest,
  holdsEveryLook,
  isWaiting,
  leftOut,
  looksInside,
  oneLookFormat,
  sendActionLabel,
  sendFailureLine,
  unshown,
} from "@/lib/work-send";
import { workHref } from "@/lib/work-url";
import { versionName } from "@/lib/work-versions";
import { useWorkFollowing } from "./follow/state";
import { OlderButton, useOlderDownload } from "./history/older-download";
import { useVersions } from "./history/versions";
import { useGetWork, type Work } from "./use-get-work";

const THIS_LOOK = "Download this look";
const DONE_MS = 2800;
const LATE_MS = 6000;
const OPEN_MS = 90_000;
// signing in on the way to linking comes back to the page with this in the address
const LINKING = "link";
const names = new Intl.ListFormat("en-US", { type: "conjunction" });
const DAY = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const ROW =
  "flex w-full min-h-control items-center gap-3 rounded-control px-3 py-2 text-left";
const PRESS = cn(ROW, "cursor-pointer hover:bg-fill", focusRing);

type Shared = ReturnType<typeof useGetWork> & {
  arrived: string;
  done: boolean;
  got: () => void;
  late: boolean;
  link: () => void;
  linkable: ReturnType<typeof linkableFor>;
  takeOff: (button: HTMLElement | null) => void;
  taken: boolean;
  target: WorkConnectedApp | null;
  typeLabel: string;
  work: Work;
};

const GetContext = createContext<Shared | null>(null);

export function useGet(): Shared {
  const get = useContext(GetContext);
  if (!get) throw new Error("useGet needs a GetProvider above it");
  return get;
}

export function GetProvider({
  children,
  connectedApps,
  sendable,
  typeLabel,
  work,
}: {
  children: ReactNode;
  connectedApps: WorkConnectedApp[];
  sendable: boolean;
  typeLabel: string;
  work: Work;
}) {
  const get = useGetWork({ connectedApps, sendable, work });
  const owner = useMaybeOwner();
  const [done, setDone] = useState(false);
  const [taken, setTaken] = useState(false);
  const [linking, setLinking] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);
  useEffect(() => {
    const here = new URL(window.location.href);
    if (!sendable || !here.searchParams.has(LINKING)) return;
    here.searchParams.delete(LINKING);
    window.history.replaceState(window.history.state, "", here);
    setLinking(true);
  }, [sendable]);
  const got = useCallback(() => {
    setDone(true);
    setTaken(true);
  }, []);
  const carry = useCarry();
  const takeOff = (button: HTMLElement | null) => {
    const icon = button?.querySelector("svg") ?? button;
    if (icon)
      carry({ from: icon.getBoundingClientRect(), picture: coverPicture() });
  };
  const linkable = sendable ? linkableFor(work) : [];
  const receiving = get.receiving;
  const target =
    receiving.find((one) => one.appName.toLowerCase() === work.readerApp) ??
    receiving[0] ??
    null;
  const arrived = useArrival(get.connectedApps);
  const late = useLate(target);
  return (
    <GetContext.Provider
      value={{
        ...get,
        arrived,
        done,
        got,
        late,
        link: () => setLinking(true),
        linkable,
        send: async (app) => {
          if (owner && !(await owner.settle())) return false;
          return get.send(app);
        },
        takeOff,
        taken,
        target,
        typeLabel,
        work,
      }}
    >
      {children}
      {linkable.length ? (
        <LinkDialog onOpenChange={setLinking} open={linking} />
      ) : null}
    </GetContext.Provider>
  );
}

function useArrival(apps: WorkConnectedApp[]) {
  const before = useRef(new Set<string>());
  const [arrived, setArrived] = useState("");
  useEffect(() => {
    const landed = apps.find(
      (app) =>
        app.send?.state === "delivered" && before.current.has(app.send.id),
    );
    before.current = new Set(
      apps.flatMap((app) =>
        isWaiting(app.send) && app.send ? app.send.id : [],
      ),
    );
    if (landed) setArrived(landed.connectedAppId);
  }, [apps]);
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setArrived(""), DONE_MS);
    return () => clearTimeout(timer);
  }, [arrived]);
  return arrived;
}

const isOpen = (app: WorkConnectedApp) =>
  Boolean(app.lastSeenAt) &&
  Date.now() - new Date(app.lastSeenAt ?? 0).getTime() < OPEN_MS;

function useLate(app: WorkConnectedApp | null) {
  const queued = app && isWaiting(app.send) ? app.send?.queuedAt : undefined;
  const open = Boolean(app && isOpen(app));
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!queued) return;
    const waited = Date.now() - new Date(queued).getTime();
    const timer = setTimeout(
      () => setLate(true),
      Math.max(0, (open ? LATE_MS : LATE_MS / 3) - waited),
    );
    return () => clearTimeout(timer);
  }, [open, queued]);
  return late;
}

function LinkDialog({
  onOpenChange,
  open,
}: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const { connectedApps, linkable, read, work } = useGet();
  const [linked, setLinked] = useState<ManagedConnectedApp>();
  const app = connectedApps.find((one) => one.connectedAppId === linked?.id);
  const change = (next: boolean) => {
    onOpenChange(next);
    if (!next) setLinked(undefined);
  };
  return (
    <Dialog onOpenChange={change} open={open}>
      <DialogContent className="max-w-[440px]">
        <div className="overflow-y-auto p-6 sm:p-7">
          {linked ? (
            <Linked app={app} linked={linked} onClose={() => change(false)} />
          ) : (
            <LinkPanel
              apps={linkable}
              first={linkable.find((one) => one === work.readerApp)}
              frame={({ children, line, title, waiting }) => (
                <>
                  <DialogTitle className="pr-8 text-name-s font-semibold tracking-[-0.02em] text-balance text-ink">
                    {title}
                  </DialogTitle>
                  <DialogDescription
                    className={line ? "mt-1.5 text-ui text-mute" : "sr-only"}
                  >
                    {line ?? `Link an app to send ${work.name} to it.`}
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
              onLinked={(now) => {
                setLinked(now);
                void read().catch(() => {});
              }}
              returnTo={`${workHref(work.id, work.name)}?${LINKING}`}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Linked({
  app,
  linked,
  onClose,
}: {
  app?: WorkConnectedApp;
  linked: ManagedConnectedApp;
  onClose: () => void;
}) {
  const { busy, enableReceive, enablingApp, got, send, takeOff, work } =
    useGet();
  const button = useRef<HTMLButtonElement>(null);
  const opens = app?.formatSupported && app.installSupported;
  return (
    <div className="grid justify-items-center text-center">
      <Wings className="mb-4 h-12 w-auto text-accent" motion="open" />
      <DialogTitle className="text-name-s font-semibold tracking-[-0.02em] text-ink">
        {linked.appName} is linked
      </DialogTitle>
      <DialogDescription className="mt-1.5 text-ui text-balance text-mute">
        {!app
          ? " "
          : !opens
            ? `It can't open ${work.name}.`
            : app.canReceive
              ? "Works you send from Illarin arrive there."
              : `Turn on Deliveries to send ${work.name} there.`}
      </DialogDescription>
      <div className="mt-6 grid w-full gap-2">
        {app?.canReceive ? (
          <Button
            className="h-11"
            loading={busy}
            onClick={async () => {
              const from = button.current;
              if (!(await send(app))) return;
              takeOff(from);
              got();
              onClose();
            }}
            ref={button}
            variant="primary"
          >
            {busy ? null : <Send aria-hidden="true" />}
            <span className="truncate">Send {work.name}</span>
          </Button>
        ) : app && opens ? (
          <Button
            className="h-11"
            loading={Boolean(enablingApp)}
            onClick={() => void enableReceive(app)}
            variant="primary"
          >
            Turn on Deliveries
          </Button>
        ) : null}
        <Button onClick={onClose} variant="ghost">
          {app?.canReceive ? "Not now" : "Close"}
        </Button>
      </div>
    </div>
  );
}

const SPLIT = "rounded-r-none font-semibold";

export function SendButton({
  app,
  className,
  size = "default",
  variant,
}: {
  app: WorkConnectedApp;
  className?: string;
  size?: "compact" | "default";
  variant?: "primary" | "secondary";
}) {
  const { arrived, busy, connectedApps, got, send, takeOff } = useGet();
  const button = useRef<HTMLButtonElement>(null);
  const small = size === "compact";
  const called = appCalled(app, connectedApps);
  const pending = isWaiting(app.send);
  const landed = arrived === app.connectedAppId;
  const words = sendActionLabel(app, called);
  const label = small ? words.replace(` to ${called}`, "") : words;
  return (
    <Button
      aria-disabled={pending || busy || undefined}
      className={className}
      onClick={async () => {
        if (pending || busy) return;
        takeOff(button.current);
        if (await send(app)) got();
      }}
      ref={button}
      size={size}
      variant={variant ?? quiet(app)}
    >
      <Roll
        id={landed ? "landed" : pending ? "sent" : "send"}
        widest={
          <>
            <Send />
            {small ? "Send update" : `Sending to ${called}`}
          </>
        }
      >
        {landed ? (
          <Wings className="size-5!" motion="open" />
        ) : pending ? (
          <Spinner />
        ) : (
          <Send aria-hidden="true" />
        )}
        {landed ? "Sent" : label}
      </Roll>
    </Button>
  );
}

const quiet = (app: WorkConnectedApp) =>
  hasLatest(app) && !isWaiting(app.send) ? "secondary" : "primary";

function MainButton({ small = false }: { small?: boolean }) {
  const {
    done,
    enableReceive,
    enablingApp,
    got,
    link,
    linkable,
    main,
    takeOff,
    work,
  } = useGet();
  const { look, looks } = useLookChoice();
  const off = useSwitchedOff();
  const button = useRef<HTMLButtonElement>(null);
  const size = small ? "compact" : "default";
  if (main?.kind === "send")
    return <SendButton app={main.app} className={SPLIT} size={size} />;
  if (main?.kind !== "download")
    return off ? (
      <Button
        className="font-semibold"
        loading={enablingApp === off.connectedAppId}
        onClick={() => void enableReceive(off)}
        size={size}
        variant="primary"
      >
        Turn on Deliveries
      </Button>
    ) : linkable.length ? (
      <Button
        className="font-semibold"
        onClick={link}
        size={size}
        variant="primary"
      >
        <Link2 aria-hidden="true" />
        {linkable.length === 1
          ? `Link ${linkableLabel(linkable[0])}`
          : "Link an app"}
      </Button>
    ) : null;
  const usual = main.label ? `Download for ${main.label}` : "Download";
  const words = look && !holdsEveryLook(main.format) ? THIS_LOOK : usual;
  return (
    <Button
      render={
        <a
          href={downloadAddress({
            workId: work.id,
            format: main.format.format,
            look: look?.id,
          })}
          onClick={() => {
            takeOff(button.current);
            got();
          }}
        />
      }
      className={SPLIT}
      ref={button}
      size={size}
      variant="primary"
    >
      <Roll
        id={done ? "done" : "get"}
        widest={
          <>
            <span className="size-5" />
            {small ? "Downloaded" : looks.length ? THIS_LOOK : words}
          </>
        }
      >
        {done ? (
          <Wings className="size-5!" motion="open" />
        ) : (
          <Download aria-hidden="true" />
        )}
        {done ? "Downloaded" : small ? "Download" : words}
      </Roll>
    </Button>
  );
}

function useSwitchedOff() {
  const { connectedApps, target } = useGet();
  if (target) return null;
  return (
    connectedApps.find(
      (app) =>
        app.formatSupported && app.installSupported && !app.receivePermission,
    ) ?? null
  );
}

function useSendLine(app: WorkConnectedApp): string {
  const { arrived, connectedApps, late, target, turnedOn, work } = useGet();
  const edited = Boolean(useMaybeOwner()?.waiting);
  const called = appCalled(app, connectedApps);
  if (isWaiting(app.send))
    return late || app !== target
      ? (turnedOn === app.connectedAppId && wakeLine(app.appName)) ||
          `Open ${called} and it will arrive.`
      : "";
  if (arrived === app.connectedAppId) return `${work.name} is in ${called}.`;
  if (app.send?.state === "failed")
    return sendFailureLine(app.send, work.name, called);
  if (app.updateAvailable) return `${called} has an older version.`;
  if (app.installedVersion !== null && !edited)
    return `${called} has the latest version.`;
  if (app.send?.state === "delivered" && app.send.settledAt)
    return `Sent on ${DAY.format(new Date(app.send.settledAt))}.`;
  return "";
}

function AppRow({
  app,
  onDone,
}: {
  app: WorkConnectedApp;
  onDone: () => void;
}) {
  const {
    busy,
    connectedApps,
    dismiss,
    enableReceive,
    enablingApp,
    got,
    send,
    takeOff,
  } = useGet();
  const row = useRef<HTMLButtonElement>(null);
  const said = useSendLine(app);
  const waiting = isWaiting(app.send);
  const opens = app.formatSupported && app.installSupported;
  const line = !opens
    ? "Can't open this"
    : app.receivePermission
      ? said
      : "Deliveries are off";
  const words = (
    <span className="min-w-0 flex-1">
      <span className="block truncate font-semibold text-ink">
        {appCalled(app, connectedApps)}
      </span>
      {line ? (
        <span
          className={cn(
            "block text-meta",
            app.send?.state === "failed" ? "text-stop" : "text-mute",
          )}
        >
          {line}
        </span>
      ) : null}
    </span>
  );
  if (!waiting && app.canReceive)
    return (
      <li>
        <button
          className={PRESS}
          disabled={busy}
          onClick={async () => {
            takeOff(row.current);
            onDone();
            if (await send(app)) got();
          }}
          ref={row}
          type="button"
        >
          <Send aria-hidden="true" className="size-4 shrink-0 text-mute" />
          {words}
          <span className="text-meta font-semibold text-accent">
            {app.updateAvailable
              ? "Send update"
              : hasLatest(app)
                ? "Send again"
                : "Send"}
          </span>
        </button>
      </li>
    );
  return (
    <li className={cn(ROW, "pr-1.5")}>
      {waiting ? (
        <Spinner className="size-4 shrink-0 text-accent" />
      ) : (
        <Send aria-hidden="true" className="size-4 shrink-0 text-mute/60" />
      )}
      {words}
      {waiting ? (
        <Button
          disabled={busy}
          onClick={() => void dismiss(app)}
          size="compact"
          variant="ghost"
        >
          Cancel
        </Button>
      ) : opens ? (
        <Button
          disabled={Boolean(enablingApp)}
          loading={enablingApp === app.connectedAppId}
          onClick={() => void enableReceive(app)}
          size="compact"
        >
          Turn on
        </Button>
      ) : null}
    </li>
  );
}

function Ways({ small = false }: { small?: boolean }) {
  const { connectedApps, downloads, got, link, linkable, main, takeOff, work } =
    useGet();
  const { look, looks } = useLookChoice();
  const [open, setOpen] = useState(false);
  const heading = "px-3 pb-1 text-meta font-semibold text-mute";
  const variant = main?.kind === "send" ? quiet(main.app) : "primary";
  const sends = connectedApps.length > 0 || linkable.length > 0;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-label="More ways to get it"
            className={cn(
              "rounded-l-none border-l px-0! aria-expanded:[&_svg]:rotate-180",
              variant === "primary"
                ? "border-on-accent/30 opened:bg-action-hover"
                : "border-rule",
            )}
            size={small ? "icon-compact" : "icon"}
            variant={variant}
          />
        }
      >
        <ChevronDown
          aria-hidden="true"
          className="transition-transform duration-200 ease-(--ease-wipe)"
        />
      </PopoverTrigger>
      <PopoverContent
        align={small ? "end" : "start"}
        aria-label="More ways to get it"
        className="w-[min(25rem,calc(100vw-2rem))] p-2"
      >
        {sends ? (
          <section className="pt-2">
            <h2 className={heading}>Send to your app</h2>
            <ul className="m-0 grid list-none grid-cols-1 p-0">
              {connectedApps.map((app) => (
                <AppRow
                  app={app}
                  key={app.connectedAppId}
                  onDone={() => setOpen(false)}
                />
              ))}
              {linkable.length ? (
                <li>
                  <button
                    className={cn(PRESS, "text-ink")}
                    onClick={() => {
                      setOpen(false);
                      link();
                    }}
                    type="button"
                  >
                    <Link2
                      aria-hidden="true"
                      className="size-4 shrink-0 text-mute"
                    />
                    {connectedApps.length
                      ? "Link another app"
                      : linkable.length === 1
                        ? `Link ${linkableLabel(linkable[0])}`
                        : `Link ${names.format(linkable.map(linkableLabel)).replace(" and ", " or ")}`}
                  </button>
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}
        {downloads.length ? (
          <section
            className={cn(sends ? "mt-2 border-t border-rule pt-3.5" : "pt-2")}
          >
            <h2 className={heading}>Download</h2>
            <ul className="m-0 grid list-none grid-cols-1 p-0">
              {downloads.map((format) => {
                const apps = work.appFormats.filter(
                  (app) => app.format === format.format,
                );
                const readers = apps.map((app) => app.label);
                const lines = [
                  readers.length ? `For ${names.format(readers)}` : "",
                  looksInside(format, looks.length + 1, look?.name),
                  leftOut(format),
                  unshown(format),
                  ...apps.flatMap((app) => app.note ?? []),
                ].filter(Boolean);
                return (
                  <li key={format.format}>
                    <a
                      className={PRESS}
                      href={downloadAddress({
                        workId: work.id,
                        format: format.format,
                        look: look?.id,
                      })}
                      onClick={(event) => {
                        takeOff(event.currentTarget);
                        setOpen(false);
                        got();
                      }}
                    >
                      <Download
                        aria-hidden="true"
                        className="size-4 shrink-0 text-mute"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-ink">
                          {format.label}
                        </span>
                        {lines.map((line) => (
                          <span
                            className="block text-meta text-mute"
                            key={line}
                          >
                            {line}
                          </span>
                        ))}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

const TEXT_BUTTON = cn(
  "cursor-pointer rounded-chip font-semibold text-accent hover:underline",
  focusRing,
);

export function Line({
  children,
  roomy = false,
  trouble = false,
}: {
  children: ReactNode;
  roomy?: boolean;
  trouble?: boolean;
}) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "mt-2.5 flex min-h-6 flex-wrap items-center gap-x-2 text-meta",
        roomy && "max-sm:min-h-10 max-sm:content-start",
        trouble ? "text-stop" : "text-mute",
      )}
    >
      {trouble ? <CircleAlert aria-hidden="true" className="size-3.5" /> : null}
      {children}
    </div>
  );
}

export function SendLine({
  app,
  otherwise,
}: {
  app: WorkConnectedApp;
  otherwise?: ReactNode;
}) {
  const { busy, dismiss, failure, late } = useGet();
  const said = useSendLine(app);
  const failed = app.send?.state === "failed";
  const stoppable = failed || (isWaiting(app.send) && late);
  return (
    <Line trouble={failed || Boolean(failure)}>
      {failure || said || otherwise}
      {stoppable && !failure ? (
        <button
          className={cn(TEXT_BUTTON, "text-ink")}
          disabled={busy}
          onClick={() => void dismiss(app)}
          type="button"
        >
          {failed ? "Dismiss" : "Cancel"}
        </button>
      ) : null}
    </Line>
  );
}

export function Get({ aside }: { aside?: ReactNode }) {
  const get = useGet();
  const { failure, link, linkable, main, taken, target, typeLabel, work } = get;
  const { viewing } = useVersions();
  const { look, looks } = useLookChoice();
  const older = useOlderDownload(work.id, viewing?.number ?? null);
  const button = useRef<HTMLElement>(null);
  const off = useSwitchedOff();
  const unpublished = useMaybeOwner()?.waiting === "work";
  const unasked = useWorkFollowing()?.follow.state === "none";
  useEffect(() => {
    if (taken && unasked)
      ring(document.querySelector("[data-follow] svg"), 900);
  }, [taken, unasked]);
  const every = look && get.downloads.find(holdsEveryLook);
  const alone =
    main?.kind === "download" &&
    every === main.format &&
    oneLookFormat(get.downloads);
  const locked = work.hasPrivatePrompts
    ? `This ${typeLabel} has private prompts, so it can only be sent to a linked app.`
    : "";
  if (!main && !off && !linkable.length && !locked) return aside;
  const readers =
    main?.kind === "download"
      ? work.appFormats.filter((one) => one.format === main.format.format)
      : [];
  const works = [
    `Works in ${names.format(readers.map((one) => one.label))}`,
    ...readers.flatMap((one) => one.note ?? []),
  ]
    .map((line) => `${line}.`)
    .join(" ");
  return (
    <div data-get="">
      <div className="flex flex-wrap items-center gap-2">
        {viewing && !work.hasPrivatePrompts ? (
          <OlderButton
            button={button as RefObject<HTMLElement | null>}
            older={older}
            onDownload={() => {
              get.takeOff(button.current);
              get.got();
            }}
            version={versionName(viewing)}
            workId={work.id}
          />
        ) : (
          <div className="flex max-w-full">
            <MainButton />
            {main ? <Ways /> : null}
          </div>
        )}
        {aside}
      </div>
      {viewing ? (
        <Line>
          {look && older.state === "ready" && !holdsEveryLook(older.format)
            ? "An older version, with its main look."
            : "An older version."}
        </Line>
      ) : main?.kind === "send" ? (
        <SendLine
          app={main.app}
          otherwise={
            unpublished
              ? "Your app gets your unpublished changes too."
              : every
                ? `${looksInside(every, looks.length + 1)}.`
                : locked
          }
        />
      ) : every && alone && !failure ? (
        <Line roomy>
          {looksInside(every, looks.length + 1)}.
          <a
            className={TEXT_BUTTON}
            href={downloadAddress({
              workId: work.id,
              format: alone.format,
              look: look.id,
            })}
            onClick={get.got}
          >
            Download only this look
          </a>
        </Line>
      ) : (
        <Line roomy={looks.length > 0} trouble={Boolean(failure)}>
          {failure ||
            (taken && unasked
              ? `Follow to hear when this ${typeLabel} updates.`
              : locked || (readers.length ? works : ""))}
          {main && !failure && !taken && !target && linkable.length ? (
            <button
              className={TEXT_BUTTON}
              onClick={() => (off ? void get.enableReceive(off) : link())}
              type="button"
            >
              {off
                ? `Turn on Deliveries for ${off.appName}`
                : "Send it straight to your app"}
            </button>
          ) : null}
        </Line>
      )}
    </div>
  );
}

export function GetInBar() {
  const { main } = useGet();
  return (
    <div className="flex">
      <MainButton small />
      {main ? <Ways small /> : null}
    </div>
  );
}
