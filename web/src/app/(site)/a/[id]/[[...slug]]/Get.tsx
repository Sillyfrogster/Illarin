"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  CircleAlert,
  Columns3,
  Download,
  Link2,
  Send,
} from "lucide-react";
import Link from "next/link";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Wings } from "@/components/brand/Wings";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import type { WorkConnectedApp } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import {
  downloadAddress,
  isWaiting,
  sendActionLabel,
  sendFailureLine,
} from "@/lib/work-send";
import { workHref } from "@/lib/work-url";
import { CompareFormats } from "./CompareFormats";
import { leftOut } from "./card/FileContents";
import { flyInto } from "./card/fly";
import { useCardStage } from "./card/stage";
import { versionName } from "./card/WorkCard";
import { FollowOffer } from "./follow/FollowOffer";
import { OlderButton, SendSetupBox, useOlderDownload } from "./GetWork";
import { useGetWork, type Work } from "./use-get-work";

const DONE_MS = 2800;
const names = new Intl.ListFormat("en-US", { type: "conjunction" });
const ROW =
  "flex w-full min-h-control items-center gap-3 rounded-control px-3 py-2 text-left";

type Shared = ReturnType<typeof useGetWork> & {
  done: boolean;
  got: () => void;
  taken: boolean;
  typeLabel: string;
  work: Work;
};

const GetContext = createContext<Shared | null>(null);

function useGet(): Shared {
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
  const [done, setDone] = useState(false);
  const [taken, setTaken] = useState(false);
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(false), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);
  const got = () => {
    setDone(true);
    setTaken(true);
  };
  return (
    <GetContext.Provider value={{ ...get, done, got, taken, typeLabel, work }}>
      {children}
    </GetContext.Provider>
  );
}

function takeOff(target: HTMLElement | null, work: Work) {
  const art = [...document.querySelectorAll<HTMLElement>("[data-card-art]")]
    .filter((one) => one.checkVisibility({ opacityProperty: true }))
    .find((one) => one.getBoundingClientRect().bottom > 0);
  const cover = work.media.find((one) => one.isCover)?.thumbUrl;
  if (art) flyInto(art, target, cover);
}

function Roll({ children, id }: { children: ReactNode; id: string }) {
  return (
    <span className="grid overflow-clip [clip-path:inset(-2px)]">
      <AnimatePresence initial={false}>
        <motion.span
          animate={{ y: 0, opacity: 1 }}
          className="col-start-1 row-start-1 inline-flex items-center justify-center gap-2"
          exit={{ y: "-110%", opacity: 0 }}
          initial={{ y: "110%", opacity: 0 }}
          key={id}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function MainButton({ small = false }: { small?: boolean }) {
  const { busy, done, got, main, send, work } = useGet();
  const button = useRef<HTMLButtonElement>(null);
  const joined = "rounded-r-none font-semibold";
  const size = small ? "compact" : "default";
  if (main?.kind === "send") {
    const { app } = main;
    const pending = isWaiting(app.send);
    const short = app.updateAvailable
      ? "Update"
      : app.installedVersion === null
        ? "Send"
        : "Send again";
    return (
      <Button
        aria-disabled={pending || busy || undefined}
        className={joined}
        onClick={async () => {
          if (pending || busy) return;
          takeOff(button.current, work);
          if (await send(app)) got();
        }}
        ref={button}
        size={size}
        variant="primary"
      >
        <Roll id={pending ? "sent" : "send"}>
          {pending ? <Spinner /> : <Send aria-hidden="true" />}
          {small
            ? pending
              ? "Sending"
              : short
            : pending
              ? `Sending to ${app.name}`
              : sendActionLabel(app)}
        </Roll>
      </Button>
    );
  }
  if (main?.kind !== "download") return null;
  return (
    <Button
      asChild
      className={joined}
      ref={button}
      size={size}
      variant="primary"
    >
      <a
        href={downloadAddress({ workId: work.id, format: main.format.format })}
        onClick={() => {
          takeOff(button.current, work);
          got();
        }}
      >
        <Roll id={done ? "done" : "get"}>
          {done ? (
            <Wings className="size-5!" motion="open" />
          ) : (
            <Download aria-hidden="true" />
          )}
          {done
            ? "Downloaded"
            : main.label && !small
              ? `Download for ${main.label}`
              : "Download"}
        </Roll>
      </a>
    </Button>
  );
}

function standing(app: WorkConnectedApp): string {
  if (isWaiting(app.send)) return "Waiting for the app to collect it";
  if (app.send?.state === "failed") return sendFailureLine(app.send.reason);
  if (!app.formatSupported || !app.installSupported)
    return "Can’t open this file";
  if (!app.receivePermission) return "Receiving is off";
  if (app.updateAvailable) return "Has an older version";
  if (app.installedVersion !== null) return "Installed";
  return "";
}

function AppRow({ app }: { app: WorkConnectedApp }) {
  const { busy, dismiss, enableReceive, enablingApp, got, send, work } =
    useGet();
  const button = useRef<HTMLButtonElement>(null);
  const waiting = isWaiting(app.send);
  const fits = app.formatSupported && app.installSupported;
  const line = [app.appName, standing(app)].filter(Boolean).join(" · ");
  return (
    <li className={cn(ROW, "pr-1.5")}>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-ink">
          {app.name}
        </span>
        <span
          className={cn(
            "block text-meta",
            app.send?.state === "failed" ? "text-stop" : "text-mute",
          )}
        >
          {line}
        </span>
      </span>
      {waiting ? (
        <Button
          disabled={busy}
          onClick={() => void dismiss(app)}
          size="compact"
          variant="ghost"
        >
          Cancel
        </Button>
      ) : app.canReceive ? (
        <Button
          disabled={busy}
          onClick={async () => {
            takeOff(button.current, work);
            if (await send(app)) got();
          }}
          ref={button}
          size="compact"
        >
          <Send aria-hidden="true" />
          {app.updateAvailable
            ? "Update"
            : app.installedVersion === null
              ? "Send"
              : "Send again"}
        </Button>
      ) : fits && !app.receivePermission ? (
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
  const { account, connectedApps, downloads, failure, got, typeLabel, work } =
    useGet();
  const [comparing, setComparing] = useState(false);
  const back = encodeURIComponent(workHref(work.id, work.name));
  const heading = "px-3 pb-1 text-meta font-semibold text-mute";
  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            aria-label="Apps and files"
            className="rounded-l-none border-l border-on-accent/30 px-0! opened:bg-action-hover [&[data-state=open]_svg]:rotate-180"
            size={small ? "icon-compact" : "icon"}
            variant="primary"
          >
            <ChevronDown
              aria-hidden="true"
              className="transition-transform duration-200 ease-(--ease-wipe)"
            />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align={small ? "end" : "start"}
          aria-label="Apps and files"
          className="w-[min(25rem,calc(100vw-2rem))] p-2"
        >
          <section className="pt-2">
            <h2 className={heading}>Your apps</h2>
            <ul className="m-0 grid list-none grid-cols-1 p-0">
              {connectedApps.map((app) => (
                <AppRow app={app} key={app.connectedAppId} />
              ))}
              <li>
                <Link
                  className={cn(ROW, "text-ink hover:bg-fill", focusRing)}
                  href={
                    account
                      ? `/connect?returnTo=${back}`
                      : `/sign-in?returnTo=${back}`
                  }
                >
                  <Link2 aria-hidden="true" className="size-4 text-mute" />
                  {account
                    ? connectedApps.length
                      ? "Link another app"
                      : `Link an app to send this ${typeLabel} straight to it`
                    : `Sign in to send this ${typeLabel} to your app`}
                </Link>
              </li>
            </ul>
            {failure ? (
              <p className="px-3 py-2 text-meta text-stop" role="alert">
                {failure}
              </p>
            ) : null}
          </section>
          {downloads.length ? (
            <section className="mt-2 border-t border-rule pt-3.5">
              <h2 className={heading}>Files</h2>
              <ul className="m-0 grid list-none grid-cols-1 p-0">
                {downloads.map((format) => {
                  const readers = work.appFormats
                    .filter((app) => app.format === format.format)
                    .map((app) => app.label);
                  return (
                    <li key={format.format}>
                      <a
                        className={cn(ROW, "hover:bg-fill", focusRing)}
                        href={downloadAddress({
                          workId: work.id,
                          format: format.format,
                        })}
                        onClick={got}
                      >
                        <Download
                          aria-hidden="true"
                          className="size-4 shrink-0 text-mute"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-ink">
                            {format.label}
                          </span>
                          <span className="block text-meta text-mute">
                            {readers.length
                              ? `${names.format(readers)} · `
                              : ""}
                            {leftOut(format)}
                          </span>
                        </span>
                      </a>
                    </li>
                  );
                })}
                <li>
                  <button
                    className={cn(
                      ROW,
                      "cursor-pointer text-ink hover:bg-fill",
                      focusRing,
                    )}
                    onClick={() => setComparing(true)}
                    type="button"
                  >
                    <Columns3 aria-hidden="true" className="size-4 text-mute" />
                    Compare files
                  </button>
                </li>
              </ul>
            </section>
          ) : null}
        </PopoverContent>
      </Popover>
      <CompareFormats
        onOpenChange={setComparing}
        open={comparing}
        type={work.type}
        typeLabel={typeLabel}
      />
    </>
  );
}

export function Get({ aside }: { aside?: ReactNode }) {
  const get = useGet();
  const { dismiss, failure, main, setup, taken, typeLabel, work } = get;
  const { viewing } = useCardStage();
  const older = useOlderDownload(work.id, viewing?.number ?? null);
  const button = useRef<HTMLElement>(null);
  if (!main) {
    if (!setup || setup.kind === "loading") return aside;
    return (
      <SendSetupBox
        aside={aside}
        cardUrl={workHref(work.id, work.name)}
        enablingApp={get.enablingApp}
        failure={failure}
        hasPrivatePrompts={work.hasPrivatePrompts}
        onEnableReceive={(app) => void get.enableReceive(app)}
        setup={setup}
        typeLabel={typeLabel}
      />
    );
  }
  const app = main.kind === "send" ? main.app : null;
  const waiting = isWaiting(app?.send);
  const failed = app?.send?.state === "failed";
  const readers =
    main.kind === "download"
      ? work.appFormats
          .filter((one) => one.format === main.format.format)
          .map((one) => one.label)
      : [];
  const line = viewing
    ? "An older version."
    : app
      ? waiting
        ? `Keep ${app.appName} open and it arrives on its own.`
        : [app.appName, standing(app)].filter(Boolean).join(" · ")
      : main.kind === "download"
        ? [
            main.format.label,
            readers.length ? `works in ${names.format(readers)}` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : "";
  return (
    <div data-get="">
      <div className="flex flex-wrap items-center gap-2">
        {viewing && !work.hasPrivatePrompts ? (
          <OlderButton
            button={button}
            older={older}
            onDownload={get.got}
            version={versionName(viewing)}
            workId={work.id}
          />
        ) : (
          <div className="flex max-w-full">
            <MainButton />
            <Ways />
          </div>
        )}
        {aside}
      </div>
      <div
        aria-live="polite"
        className={cn(
          "mt-2.5 flex min-h-6 flex-wrap items-center gap-x-2 text-meta",
          failed || failure ? "text-stop" : "text-mute",
        )}
      >
        {failed || failure ? (
          <CircleAlert aria-hidden="true" className="size-3.5" />
        ) : null}
        {failure || line}
        {app && (waiting || failed) ? (
          <button
            className={cn(
              "cursor-pointer rounded-chip font-semibold text-ink hover:underline",
              focusRing,
            )}
            onClick={() => void dismiss(app)}
            type="button"
          >
            {waiting ? "Cancel" : "Dismiss"}
          </button>
        ) : null}
      </div>
      {taken ? <FollowOffer /> : null}
    </div>
  );
}

export function GetInBar() {
  const { main } = useGet();
  if (!main) return null;
  return (
    <div className="flex">
      <MainButton small />
      <Ways small />
    </div>
  );
}
