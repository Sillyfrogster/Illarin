"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Lock, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { NameCover } from "@/components/browse/BrowseCard";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Heading } from "@/components/work-page/Section";
import { type DeletedWork, restoreWork, workKeys } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { remainingDeletionWindow } from "@/lib/deletion-window";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { useProfile } from "./profile-context";

// what only the owner sees: unfinished works, and deleted ones that can still come back
export function Desk() {
  const { all, deleted } = useProfile();
  const [looking, setLooking] = useState(false);
  const drafts = all?.items.filter((one) => one.ownerState === "draft") ?? [];
  if (!drafts.length && !deleted.length) return null;
  return (
    <section aria-label="Only you can see this" className="section">
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Heading>{drafts.length ? "Drafts" : "Recently deleted"}</Heading>
        <span className="flex items-center gap-1.5 text-meta text-mute">
          <Lock aria-hidden="true" className="size-3.5" /> Only you can see this
        </span>
        {drafts.length && deleted.length ? (
          <Button
            className="ml-auto"
            onClick={() => setLooking(true)}
            size="compact"
            variant="ghost"
          >
            Recently deleted ({deleted.length})
          </Button>
        ) : null}
      </header>
      {drafts.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {drafts.map((work) => (
            <li key={work.id}>
              <Link
                className={cn(
                  "flex items-center gap-4 rounded-(--corner) bg-plane p-3 hover:bg-fill",
                  focusRing,
                )}
                href={workHref(work.id, work.name)}
              >
                <span className="relative block h-20 w-15 shrink-0 overflow-hidden rounded-chip bg-inset">
                  {work.cover ? (
                    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
                    <img
                      alt=""
                      className="size-full object-cover object-top"
                      src={work.cover.url}
                    />
                  ) : (
                    <NameCover id={work.id} name="" type="" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-article leading-snug font-semibold text-ink">
                    {workDisplayName(work.name)}
                  </span>
                  <span className="mt-1 block text-meta text-mute">
                    {TYPE_LABELS[work.type]}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Deleted />
      )}
      <Dialog onOpenChange={setLooking} open={looking}>
        <DialogContent className="max-w-[36rem]">
          <DialogTitle>Recently deleted</DialogTitle>
          <DialogDescription>
            A deleted work can be restored for 30 days.
          </DialogDescription>
          <Deleted />
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Deleted() {
  const { deleted } = useProfile();
  const router = useRouter();
  const query = useQueryClient();
  const [pending, setPending] = useState<string>();
  const [trouble, setTrouble] = useState("");

  async function restore(work: DeletedWork) {
    setPending(work.id);
    setTrouble("");
    try {
      await restoreWork(work.id);
      await query.invalidateQueries({ queryKey: workKeys.all });
      router.refresh();
    } catch {
      setTrouble(
        `${workDisplayName(work.name)} could not be restored. Try again.`,
      );
    } finally {
      setPending(undefined);
    }
  }

  return (
    <>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
        {deleted.map((work) => (
          <li
            className="flex items-center justify-between gap-4 rounded-(--corner,12px) bg-plane py-3 pr-3 pl-4"
            key={work.id}
          >
            <span className="min-w-0">
              <span className="block truncate text-ui font-semibold text-ink">
                {workDisplayName(work.name)}
              </span>
              <span
                className="block text-meta text-mute"
                suppressHydrationWarning
              >
                {TYPE_LABELS[work.type]},{" "}
                {remainingDeletionWindow(work.recoverableUntil)}
              </span>
            </span>
            <Button
              disabled={Boolean(pending)}
              loading={pending === work.id}
              onClick={() => void restore(work)}
              size="compact"
            >
              <RotateCcw aria-hidden="true" /> Restore
            </Button>
          </li>
        ))}
      </ul>
      {trouble ? (
        <p className="mt-3 text-meta text-stop" role="alert">
          {trouble}
        </p>
      ) : null}
    </>
  );
}
