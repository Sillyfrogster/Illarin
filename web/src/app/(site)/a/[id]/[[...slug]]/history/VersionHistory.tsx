"use client";

import { ArrowLeft, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { type ReactElement, type ReactNode, useEffect, useState } from "react";
import { DefaultCover } from "@/components/media/DefaultCover";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkDetail } from "@/lib/api/query";
import { isFrozen } from "@/lib/takedown";
import { PHONE_WIDTH, useMediaQuery } from "@/lib/use-media-query";
import { workHref } from "@/lib/work-url";
import { isWithdrawn } from "@/lib/work-versions";
import { type HistoryOwner, VersionDetail } from "./VersionDetail";
import { VersionDownload } from "./VersionDownload";
import { VersionList } from "./VersionList";
import { useVersions, type Versions } from "./versions";

const HISTORY_QUERY = "history";

function versionInAddress(): number | null {
  const found = /^#version-(\d+)$/.exec(window.location.hash);
  return found ? Number(found[1]) : null;
}

/** VersionHistory opens the full version history from its trigger, starting at the version the reader is on. */
export function VersionHistory({
  children,
  focus,
  work,
  download,
  typeName,
  typeLabel,
}: {
  children: ReactElement;
  focus: number | null;
  work: WorkDetail;
  download: ReactNode;
  typeName: string;
  typeLabel: string;
}) {
  const router = useRouter();
  const phone = useMediaQuery(PHONE_WIDTH);
  const { versions, readVersions: read } = useVersions();
  const latest = work.latestVersion;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);

  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has(HISTORY_QUERY)) return;
    setChosen(versionInAddress());
    setOpen(true);
  }, []);

  function change(next: boolean) {
    setOpen(next);
    if (next) {
      setChosen(focus);
      return;
    }
    setChosen(null);
    if (new URLSearchParams(window.location.search).has(HISTORY_QUERY)) {
      router.replace(workHref(work.id, work.name), { scroll: false });
    }
  }

  if (!latest) return null;

  const listed = versions.state === "read" ? versions.versions : [];
  const shown =
    chosen === null && !phone
      ? listed[0]
      : listed.find((v) => v.number === chosen);
  const owner: HistoryOwner = {
    workName: work.name,
    canManage: Boolean(work.isOwner && !isFrozen(work)),
    isOwner: work.isOwner,
    draftedChangesVersion: work.draftedChangesVersion ?? 0,
  };
  const published = work.lifecycle !== "draft";

  return (
    <Dialog onOpenChange={change} open={open}>
      <DialogTrigger render={children} />

      <Panel phone={phone}>
        <header className="flex items-center gap-4 border-b border-rule px-4 py-3 sm:px-6">
          <span className="relative size-11 shrink-0 overflow-hidden rounded-control bg-deep">
            {work.media.find((image) => image.isCover) ? (
              <Image
                alt=""
                className="size-full object-cover"
                height={88}
                src={work.media.find((image) => image.isCover)?.thumbUrl ?? ""}
                width={88}
              />
            ) : (
              <DefaultCover compact type={work.type} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-section font-medium text-ink">
              Version history
            </DialogTitle>
            <p className="truncate text-meta text-mute">
              {work.name} · {typeLabel} by {work.creator}
            </p>
          </div>
          <DialogClose
            render={
              <Button
                aria-label="Close the version history"
                size="icon"
                variant="ghost"
              />
            }
          >
            <X aria-hidden="true" />
          </DialogClose>
        </header>

        <div className="grid min-h-0 flex-1 md:grid-cols-[18rem_minmax(0,1fr)]">
          <nav
            aria-label="Versions"
            className={
              phone && shown
                ? "hidden"
                : "min-h-0 overflow-y-auto border-rule bg-inset px-3 py-5 sm:px-4 md:border-r"
            }
          >
            <HistoryVersions
              typeName={typeName}
              onRetry={read}
              versions={versions}
            >
              <VersionList
                chosen={shown?.number ?? null}
                onChoose={setChosen}
                versions={listed}
              />
            </HistoryVersions>
          </nav>
          <section
            className={
              phone && !shown
                ? "hidden"
                : "min-h-0 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8"
            }
          >
            {phone && shown ? (
              <Button
                className="-ml-3 mb-4"
                onClick={() => setChosen(null)}
                size="compact"
                variant="ghost"
              >
                <ArrowLeft aria-hidden="true" />
                All versions
              </Button>
            ) : null}
            {shown ? (
              <VersionDetail
                workId={work.id}
                current={shown.number === listed[0]?.number}
                download={
                  shown.number === listed[0]?.number ? (
                    published ? (
                      download
                    ) : null
                  ) : published &&
                    (work.isOwner ||
                      !(work.hasPrivatePrompts || isWithdrawn(shown))) ? (
                    <VersionDownload workId={work.id} version={shown} />
                  ) : null
                }
                key={shown.number}
                typeName={typeName}
                onChanged={() => void read()}
                owner={owner}
                version={shown}
                versions={listed}
              />
            ) : null}
            {shown && work.hasPrivatePrompts && published ? (
              <PrivateNote
                current={shown.number === listed[0]?.number}
                isOwner={work.isOwner}
                typeName={typeName}
              />
            ) : null}
          </section>
        </div>
      </Panel>
    </Dialog>
  );
}

function PrivateNote({
  current,
  isOwner,
  typeName,
}: {
  current: boolean;
  isOwner: boolean;
  typeName: string;
}) {
  const note = current
    ? `This ${typeName} has private prompts, so it can’t be downloaded.`
    : isOwner
      ? `Visitors can’t download older versions while this ${typeName} has private prompts.`
      : `Older versions can’t be downloaded while this ${typeName} has private prompts.`;
  return <p className="mt-4 max-w-[60ch] text-meta text-mute">{note}</p>;
}

/** Panel is the history's open surface: a wide dialog on a desktop, a sheet from the bottom on a phone. */
function Panel({ children, phone }: { children: ReactNode; phone: boolean }) {
  if (phone) {
    return <SheetContent className="h-[92dvh]">{children}</SheetContent>;
  }
  return (
    <DialogContent
      className="h-[min(88dvh,54rem)] w-[min(100%-3rem,64rem)] max-w-none"
      showCloseButton={false}
    >
      {children}
    </DialogContent>
  );
}

function HistoryVersions({
  children,
  typeName,
  onRetry,
  versions,
}: {
  children: ReactNode;
  typeName: string;
  onRetry: () => void;
  versions: Versions;
}) {
  if (versions.state === "read") return children;
  if (versions.state === "refused") {
    return (
      <div className="grid justify-items-start gap-3 px-3 py-2">
        <p className="text-meta text-mute" role="alert">
          Illarin could not load the versions of this {typeName}.
        </p>
        <Button onClick={onRetry} size="compact">
          Try again
        </Button>
      </div>
    );
  }
  return (
    <output aria-label="Loading versions" className="grid gap-4 px-3 py-2">
      {[0, 1, 2].map((slot) => (
        <span className="grid gap-2" key={slot}>
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-3 w-40" />
        </span>
      ))}
    </output>
  );
}
