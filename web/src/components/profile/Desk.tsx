"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Lock, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BareCover } from "@/components/browse/BareCover";
import { changeSetup } from "@/components/setup/setup-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { WorkOwnerMenu } from "@/components/work/WorkOwnerMenu";
import { Heading } from "@/components/work-page/Section";
import { restoreWork, workKeys } from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { remainingDeletionWindow } from "@/lib/deletion-window";
import { setupName } from "@/lib/setups";
import { workDisplayName } from "@/lib/work-name";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { useProfile } from "./profile-context";

// what only the owner sees: unfinished works, and deleted ones that can still come back
export function Desk() {
  const { all, deleted, deletedSetups } = useProfile();
  const gone = deleted.length + deletedSetups.length;
  const [looking, setLooking] = useState(false);
  const drafts = all?.items.filter((one) => one.ownerState === "draft") ?? [];
  if (!drafts.length && !gone) return null;
  return (
    <section aria-label="Only you can see this" className="section">
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Heading>{drafts.length ? "Drafts" : "Recently deleted"}</Heading>
        <span className="flex items-center gap-1.5 text-meta text-mute">
          <Lock aria-hidden="true" className="size-3.5" /> Only you can see this
        </span>
        {drafts.length && gone ? (
          <Button
            className="ml-auto"
            onClick={() => setLooking(true)}
            size="compact"
            variant="ghost"
          >
            Recently deleted ({gone})
          </Button>
        ) : null}
      </header>
      {drafts.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {drafts.map((work) => (
            <li className="relative" key={work.id}>
              <Link
                className={cn(
                  "flex items-center gap-4 rounded-(--corner) bg-plane p-3 pr-17 hover:bg-fill",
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
                    <BareCover type={work.type} />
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
              <span className="absolute top-3 right-3">
                <WorkOwnerMenu work={work} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <Deleted />
      )}
      <Dialog onOpenChange={setLooking} open={looking}>
        <DialogContent className="max-w-[36rem]">
          <div className="grid gap-4 overflow-y-auto p-6 sm:p-8">
            <DialogTitle className="pr-10 text-title font-semibold">
              Recently deleted
            </DialogTitle>
            <DialogDescription className="text-ui text-mute">
              A deleted work or setup can be restored for 30 days.
            </DialogDescription>
            <Deleted />
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

type Gone = {
  id: string;
  kind: string;
  name: string;
  recoverableUntil: string;
  restore: () => Promise<void>;
};

function Deleted() {
  const { deleted, deletedSetups } = useProfile();
  const router = useRouter();
  const query = useQueryClient();
  const [pending, setPending] = useState<string>();
  const [trouble, setTrouble] = useState("");

  const gone: Gone[] = [
    ...deleted.map((work) => ({
      ...work,
      kind: TYPE_LABELS[work.type],
      name: workDisplayName(work.name),
      restore: () => restoreWork(work.id),
    })),
    ...deletedSetups.map((setup) => ({
      ...setup,
      kind: "Setup",
      name: setupName(setup.name),
      restore: async () => {
        const { error } = await changeSetup(setup.id, { act: "restore" });
        if (error) throw new Error(error);
      },
    })),
  ].sort((one, other) =>
    other.recoverableUntil.localeCompare(one.recoverableUntil),
  );

  async function restore(one: Gone) {
    setPending(one.id);
    setTrouble("");
    try {
      await one.restore();
      await query.invalidateQueries({ queryKey: workKeys.all });
      router.refresh();
    } catch {
      setTrouble(`${one.name} wasn't restored. Try again.`);
    } finally {
      setPending(undefined);
    }
  }

  return (
    <>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
        {gone.map((one) => (
          <li
            className="flex items-center justify-between gap-4 rounded-(--corner,12px) bg-plane py-3 pr-3 pl-4"
            key={one.id}
          >
            <span className="min-w-0">
              <span className="block truncate text-ui font-semibold text-ink">
                {one.name}
              </span>
              <span
                className="block text-meta text-mute"
                suppressHydrationWarning
              >
                {one.kind}, {remainingDeletionWindow(one.recoverableUntil)}
              </span>
            </span>
            <Button
              disabled={Boolean(pending)}
              loading={pending === one.id}
              onClick={() => void restore(one)}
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
